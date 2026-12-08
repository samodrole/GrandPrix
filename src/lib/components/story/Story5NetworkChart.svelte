<script>
  import { onMount } from 'svelte'
  import { whenNear } from '../../whenNear.js'
  import * as d3 from 'd3'
  import {
    getConstructorsForYearRangeWithHistoricalStats,
    getNetworkForYearRangeWithLinkYearsAndHistoricalStats,
    getFactoryConstructorsForSeason,
  } from '../../../data/index.js'
  import { showTooltip, hideTooltip } from '../../stores/ui.js'

  // Random season from fixed set; show all factory constructors in that year
  const STORY5_SEASONS = [1957, 1966, 1989, 2002, 2019, 2026]
  const season = STORY5_SEASONS[Math.floor(Math.random() * STORY5_SEASONS.length)]
  const factoryIds = new Set(getFactoryConstructorsForSeason(season).map((c) => c.id))

  const fullNetwork = getNetworkForYearRangeWithLinkYearsAndHistoricalStats(season, season)
  const allConstructors = getConstructorsForYearRangeWithHistoricalStats(season, season)
  const constructorList = allConstructors.filter((c) => factoryIds.has(c.id))
  const linksForConstructor = fullNetwork.links.filter((l) => {
    const tid = typeof l.target === 'object' ? l.target.id : l.target
    return factoryIds.has(tid)
  })
  const riderIdsInChart = new Set(linksForConstructor.map((l) => (typeof l.source === 'object' ? l.source.id : l.source)))
  const riders = fullNetwork.riders.filter((r) => riderIdsInChart.has(r.id))
  const constructors = constructorList
  const effectiveLinks = linksForConstructor

  let { chartAriaLabelledby, selectedSeason = $bindable() } = $props()
  $effect(() => {
    selectedSeason = season
  })

  let containerEl
  let chartAreaEl
  let canvasEl
  let simulation
  let zoomBehavior
  let zoomTransform = d3.zoomIdentity
  let ctx
  let W = 900
  let H = 600
  let drawScheduled = false
  /** The layout runs, and the chart draws, once the chart comes near the screen (see onMount). */
  let started = false
  let draggingNode = null
  let hoveredNodeId = null
  let hoveredConstructor = null
  let hoveredConstructorTimeout = null
  /** Set in onMount; resets zoom/pan and unpins nodes. */
  const resetViewRef = { run: () => {} }

  const CONSTRUCTOR_SCALE = 12
  const CHIP_ZOOM_ANCHOR = 1.5
  const CHIP_ZOOM_SCALE_BELOW = 0.2
  const LABEL_ZOOM_ANCHOR = 1.1
  const DRAW_PALETTE = { pink: '#ff018f', gold: '#ffcc00', purple: '#2a0c62', dark: '#11012e' }
  const DRAW_WHITE = 'rgba(255,255,255,0.95)'
  const DRAW_LINK_OPACITY = 'rgba(255,255,255,0.4)'

  function darken25x(hex) {
    const m = (hex || '').match(/^#?([0-9a-fA-F]{6})$/)
    if (!m) return DRAW_PALETTE.dark
    const r = Math.floor(parseInt(m[1].slice(0, 2), 16) / 2.5)
    const g = Math.floor(parseInt(m[1].slice(2, 4), 16) / 2.5)
    const b = Math.floor(parseInt(m[1].slice(4, 6), 16) / 2.5)
    return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`
  }
  function isColorLight(hex) {
    const m = (hex || '').match(/^#?([0-9a-fA-F]{6})$/)
    if (!m) return false
    const r = parseInt(m[1].slice(0, 2), 16) / 255
    const g = parseInt(m[1].slice(2, 4), 16) / 255
    const b = parseInt(m[1].slice(4, 6), 16) / 255
    const luminance = 0.299 * r + 0.587 * g + 0.114 * b
    return luminance >= 0.45
  }
  function getNodeRadius(d) {
    return d.type === 'constructor' ? Math.sqrt(d.wins) * CONSTRUCTOR_SCALE + 5 : Math.sqrt((d.champs || 0) + 1) * 4 + 4
  }
  function getRacesRadius(d) {
    return d.type === 'constructor' ? Math.sqrt(d.races || 0) * CONSTRUCTOR_SCALE + 5 : 0
  }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.moveTo(x + r, y)
    ctx.lineTo(x + w - r, y)
    ctx.arcTo(x + w, y, x + w, y + r, r)
    ctx.lineTo(x + w, y + h - r)
    ctx.arcTo(x + w, y + h, x + w - r, y + h, r)
    ctx.lineTo(x + r, y + h)
    ctx.arcTo(x, y + h, x, y + h - r, r)
    ctx.lineTo(x, y + r)
    ctx.arcTo(x, y, x + r, y, r)
  }
  function drawHexagon(ctx, x, y, r) {
    ctx.beginPath()
    for (let i = 0; i <= 6; i++) {
      const a = -Math.PI / 2 + (i * Math.PI / 3)
      const px = x + r * Math.cos(a)
      const py = y + r * Math.sin(a)
      if (i === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    }
    ctx.closePath()
  }
  function drawRoundedHexagon(ctx, x, y, r, cornerRadius) {
    const cr = Math.min(cornerRadius, r * 0.4)
    const verts = []
    for (let i = 0; i < 6; i++) {
      const a = -Math.PI / 2 + (i * Math.PI / 3)
      verts.push([x + r * Math.cos(a), y + r * Math.sin(a)])
    }
    ctx.beginPath()
    for (let i = 0; i < 6; i++) {
      const prev = verts[(i + 5) % 6]
      const curr = verts[i]
      const next = verts[(i + 1) % 6]
      const dxPrev = curr[0] - prev[0]
      const dyPrev = curr[1] - prev[1]
      const lenPrev = Math.hypot(dxPrev, dyPrev) || 1
      const dxNext = next[0] - curr[0]
      const dyNext = next[1] - curr[1]
      const lenNext = Math.hypot(dxNext, dyNext) || 1
      const startX = curr[0] - (dxPrev / lenPrev) * cr
      const startY = curr[1] - (dyPrev / lenPrev) * cr
      const endX = curr[0] + (dxNext / lenNext) * cr
      const endY = curr[1] + (dyNext / lenNext) * cr
      if (i === 0) ctx.moveTo(startX, startY)
      ctx.arcTo(curr[0], curr[1], endX, endY, cr)
    }
    ctx.closePath()
  }

  function scheduleDraw() {
    if (!canvasEl || !ctx || drawScheduled || !started) return
    drawScheduled = true
    requestAnimationFrame(() => {
      drawScheduled = false
      draw()
    })
  }

  function getLinkWidth(winsForLink, conId) {
    if (winsForLink > 0) return 2.5
    return 1.2
  }

  function getTooltipContent(node) {
    const constructorsById = new Map(constructors.map((c) => [c.id, c]))
    const conName = (cid) => constructorsById.get(cid)?.name ?? cid
    const conColor = (cid) => constructorsById.get(cid)?.color ?? 'rgba(255,255,255,0.75)'
    const fmtManu = (cid) => `<span class="tt-manu" style="color:${conColor(cid)}">${conName(cid)}</span>`
    const limitRows = (rows, max = 9) => (rows.length <= max ? rows : [...rows.slice(0, max), ['__more__', rows.length - max]])
    const timeRangeHeader = `<div class="tt-range">${season}</div>`

    if (node.type === 'constructor') {
      const wins = node.wins ?? 0
      const races = node.races ?? 0
      const champs = node.champs ?? 0
      const champChip = champs > 0 ? `<div class="tt-sub"><span class="gold">${champs}× Champion</span></div>` : ''
      const html =
        timeRangeHeader +
        `<div class="tt-name">${node.label ?? node.name}</div>` +
        champChip +
        `<div class="tt-section tt-section-totals">` +
          `<div class="tt-section-title">Totals</div>` +
          `<div class="tt-kv">` +
            `<div class="tt-k">Championships</div><div class="tt-v">${champs}</div>` +
            `<div class="tt-k">Wins</div><div class="tt-v">${wins}</div>` +
            `<div class="tt-k">Races</div><div class="tt-v">${races}</div>` +
          `</div>` +
        `</div>`
      return { html, kind: 'constructor', accent: node.color || 'var(--accent)' }
    }

    const wins = node.wins ?? 0
    const total = node.totalRaces ?? 0
    const champs = node.champs ?? 0
    const winsByConInRange = node.winsByConstructorInRange || node.winsByConstructor || {}
    const racesByConInRange = node.racesByConstructorInRange || node.racesByConstructor || {}
    const champsByConInRange = node.champsByConstructorInRange || node.champsByConstructor || {}
    const winsEntries = Object.entries(winsByConInRange).filter(([, w]) => Number(w) > 0).sort((a, b) => b[1] - a[1])
    const racesEntries = Object.entries(racesByConInRange).filter(([, n]) => Number(n) > 0).sort((a, b) => b[1] - a[1])
    const titlesEntries = Object.entries(champsByConInRange).filter(([, n]) => Number(n) > 0).sort((a, b) => b[1] - a[1])
    const showWins = winsEntries.reduce((s, [, w]) => s + Number(w), 0)
    const showTotal = racesEntries.reduce((s, [, n]) => s + Number(n), 0)
    const showChamps = titlesEntries.reduce((s, [, n]) => s + Number(n), 0)
    const champChip = showChamps > 0 ? `<div class="tt-sub"><span class="gold">${showChamps}× Champion</span></div>` : ''
    const rowClass = () => ''
    const winsRows = limitRows(winsEntries).map(([cid, w]) =>
      cid === '__more__' ? `<div class="tt-row"><span class="tt-k">+${w} more</span><span class="tt-v"></span></div>` : `<div class="tt-row ${rowClass(cid)}"><span>${fmtManu(cid)}</span><span class="tt-v">${w}</span></div>`
    ).join('')
    const racesRows = limitRows(racesEntries).map(([cid, n]) =>
      cid === '__more__' ? `<div class="tt-row"><span class="tt-k">+${n} more</span><span class="tt-v"></span></div>` : `<div class="tt-row ${rowClass(cid)}"><span>${fmtManu(cid)}</span><span class="tt-v">${n}</span></div>`
    ).join('')
    const titlesRows = limitRows(titlesEntries, 7).map(([cid, n]) =>
      cid === '__more__' ? `<div class="tt-row"><span class="tt-k">+${n} more</span><span class="tt-v"></span></div>` : `<div class="tt-row ${rowClass(cid)}"><span>${fmtManu(cid)}</span><span class="tt-v">${n}</span></div>`
    ).join('')
    const rodeForChampionConstructorIds = Object.entries(node.rodeForChampionConstructorByConstructor || {}).filter(([, v]) => v === true).map(([cid]) => cid)
    const rodeChampRows = limitRows(rodeForChampionConstructorIds.map((cid) => [cid, 1]), 7).map(([cid]) =>
      `<div class="tt-row ${rowClass(cid)}"><span>${fmtManu(cid)}</span><span class="tt-v"></span></div>`
    ).join('')
    const maxSegments = 8
    const buildStackedBar = (entries, totalVal) => {
      if (!totalVal || !entries.length) return `<div class="tt-stacked-bar tt-stacked-bar-empty"></div>`
      const shown = entries.length <= maxSegments ? entries : [...entries.slice(0, maxSegments - 1), ['__other__', entries.slice(maxSegments - 1).reduce((s, [, v]) => s + v, 0)]]
      let remainder = 100
      const segments = shown.map(([cid, v], i) => {
        const isLast = i === shown.length - 1
        const pct = isLast ? remainder : (totalVal > 0 ? Math.round((v / totalVal) * 1000) / 10 : 0)
        if (!isLast) remainder -= pct
        const color = cid === '__other__' ? 'rgba(255,255,255,0.2)' : conColor(cid)
        const title = cid === '__other__' ? `Other: ${v}` : `${conName(cid)}: ${v}`
        return `<span class="tt-stacked-segment" style="width:${pct}%;background:${color}" title="${title.replace(/"/g, '&quot;')}"></span>`
      }).join('')
      return `<div class="tt-stacked-bar">${segments}</div>`
    }
    const champBar = buildStackedBar(titlesEntries, showChamps)
    const winsBar = buildStackedBar(winsEntries, showWins)
    const racesBar = buildStackedBar(racesEntries, showTotal)
    let html =
      timeRangeHeader +
      `<div class="tt-rider-section">` +
      `<div class="tt-name">${node.label ?? node.name}</div>` + champChip + `</div>` +
      `<div class="tt-section tt-section-totals">` +
        `<div class="tt-section-title">Totals</div><div class="tt-totals-rows">` +
          `<div class="tt-total-row"><div class="tt-total-kv"><span class="tt-k">Championships</span><span class="tt-v">${showChamps}</span></div>` + champBar + `</div>` +
          `<div class="tt-total-row"><div class="tt-total-kv"><span class="tt-k">Wins</span><span class="tt-v">${showWins}</span></div>` + winsBar + `</div>` +
          `<div class="tt-total-row"><div class="tt-total-kv"><span class="tt-k">Races</span><span class="tt-v">${showTotal}</span></div>` + racesBar + `</div>` +
        `</div></div>`
    if (winsEntries.length) html += `<div class="tt-section"><div class="tt-section-title">Wins by constructor</div><div class="tt-list">${winsRows}</div></div>`
    if (racesEntries.length > 1) html += `<div class="tt-section"><div class="tt-section-title">Races by constructor</div><div class="tt-list">${racesRows}</div></div>`
    if (titlesEntries.length) html += `<div class="tt-section"><div class="tt-section-title">Titles by constructor</div><div class="tt-list">${titlesRows}</div></div>`
    if (rodeForChampionConstructorIds.length) html += `<div class="tt-section"><div class="tt-section-title">Rode for champion constructor</div><div class="tt-list">${rodeChampRows}</div></div>`
    return { html, kind: 'rider', accent: showChamps > 0 ? 'var(--gold)' : 'var(--accent)' }
  }

  function draw() {
    if (!canvasEl || !ctx || !simulation) return
    const nodes = simulation.nodes()
    const edgeData = simulation.force('link').links()
    const k = zoomTransform.k
    const labelScale = k >= 1 ? LABEL_ZOOM_ANCHOR : (k >= CHIP_ZOOM_SCALE_BELOW ? LABEL_ZOOM_ANCHOR / k : LABEL_ZOOM_ANCHOR / CHIP_ZOOM_SCALE_BELOW)
    const panel2 = typeof document !== 'undefined' ? getComputedStyle(document.documentElement).getPropertyValue('--panel2').trim() : ''
    const strokeColorFallback = panel2 || DRAW_PALETTE.dark

    ctx.clearRect(0, 0, W, H)
    ctx.save()
    ctx.setTransform(k, 0, 0, k, zoomTransform.x, zoomTransform.y)

    const visibleLinks = edgeData.map((d) => ({ d, op: 1, highlight: hoveredNodeId && (d.source?.id === hoveredNodeId || d.target?.id === hoveredNodeId) }))
    const hoveredIsRider = hoveredNodeId && nodes.some((n) => n.type === 'rider' && n.id === hoveredNodeId)
    const topRiderId = hoveredIsRider ? hoveredNodeId : null
    const isLinkIncidentToRider = (linkDatum, riderId) => {
      if (!riderId) return false
      const src = linkDatum.source
      const tgt = linkDatum.target
      const riderEnd = src.type === 'rider' ? src : tgt
      return riderEnd?.id === riderId
    }

    const drawLinks = (list) => {
      for (const { d, op, highlight } of list) {
        const src = d.source
        const tgt = d.target
        const riderNode = src.type === 'rider' ? src : tgt
        const constructorNode = src.type === 'constructor' ? src : tgt
        const conId = constructorNode.id
        const winsForLink = (riderNode.winsByConstructor || {})[conId] ?? 0
        const lineStyle = d.lineStyle
        const isDashedOrDotted = lineStyle === 'dotted' || lineStyle === 'dashed'
        ctx.lineWidth = (highlight && isDashedOrDotted) ? 2 / k : getLinkWidth(winsForLink, conId) / k
        const x1 = src.x ?? 0
        const y1 = src.y ?? 0
        const x2 = tgt.x ?? 0
        const y2 = tgt.y ?? 0
        if (isDashedOrDotted) ctx.setLineDash([4, 4])
        else ctx.setLineDash([])
        ctx.strokeStyle = highlight ? (constructorNode.color || DRAW_PALETTE.pink) : DRAW_LINK_OPACITY
        ctx.globalAlpha = op
        ctx.beginPath()
        if (lineStyle === 'wavy') {
          const dx = x2 - x1
          const dy = y2 - y1
          const len = Math.hypot(dx, dy) || 1
          const nx = -dy / len
          const ny = dx / len
          const waveAmplitude = 2
          const WAVY_LINK_WAVE_COUNT = 6
          const step = Math.min(0.02, 0.08 / Math.max(0.3, k))
          ctx.moveTo(x1, y1)
          for (let t = step; t < 1; t += step) {
            const phase = t * WAVY_LINK_WAVE_COUNT * 2 * Math.PI
            const x = x1 + t * dx + Math.sin(phase) * waveAmplitude * nx
            const y = y1 + t * dy + Math.sin(phase) * waveAmplitude * ny
            ctx.lineTo(x, y)
          }
          ctx.lineTo(x2, y2)
        } else {
          ctx.moveTo(x1, y1)
          ctx.lineTo(x2, y2)
        }
        ctx.stroke()
      }
      ctx.setLineDash([])
      ctx.globalAlpha = 1
    }
    const baseLinks = topRiderId ? visibleLinks.filter(({ d }) => !isLinkIncidentToRider(d, topRiderId)) : visibleLinks
    const topLinks = topRiderId ? visibleLinks.filter(({ d }) => isLinkIncidentToRider(d, topRiderId)) : []
    drawLinks(baseLinks)
    if (topLinks.length) drawLinks(topLinks)

    const nodeStyles = nodes.map((d) => ({
      d,
      op: 1,
      strokeWidth: d.id === hoveredNodeId ? 1.8 : (d.type === 'constructor' ? 2 : 1.2),
    }))
    const topNodeStyle = topRiderId ? nodeStyles.find((s) => s.d.id === topRiderId) : null
    const baseNodeStyles = topNodeStyle ? nodeStyles.filter((s) => s.d.id !== topRiderId) : nodeStyles

    const drawNode = ({ d, op, strokeWidth: lw }) => {
      ctx.globalAlpha = op
      const x = d.x ?? 0
      const y = d.y ?? 0
      const r = getNodeRadius(d)
      if (d.type === 'constructor') {
        const rRaces = getRacesRadius(d)
        const fillColor = d.color || DRAW_PALETTE.pink
        ctx.globalAlpha = op * 0.6
        ctx.fillStyle = fillColor
        drawRoundedHexagon(ctx, x, y, rRaces, 4)
        ctx.fill()
        ctx.strokeStyle = strokeColorFallback
        ctx.lineWidth = 2
        ctx.globalAlpha = op
        drawRoundedHexagon(ctx, x, y, rRaces, 4)
        ctx.stroke()
        if ((d.wins || 0) > 0) {
          ctx.globalAlpha = op
          ctx.fillStyle = fillColor
          ctx.lineWidth = 0
          drawRoundedHexagon(ctx, x, y, r, 4)
          ctx.fill()
          ctx.strokeStyle = darken25x(fillColor)
          ctx.lineWidth = 1
          ctx.globalAlpha = op * 0.8
          drawRoundedHexagon(ctx, x, y, r, 4)
          ctx.stroke()
        }
        const conChamps = d.champs ?? 0
        if (conChamps > 0) {
          ctx.globalAlpha = op
          ctx.fillStyle = isColorLight(fillColor) ? '#000000' : '#ffffff'
          ctx.font = `600 ${9 * labelScale}px 'Space Mono', monospace`
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          ctx.fillText(String(conChamps), x, y)
        }
      } else {
        const isRiderHovered = d.id === hoveredNodeId
        const fillOp = op * (isRiderHovered ? 0.9 : 0.8)
        const strokeOp = op * (isRiderHovered ? 0.9 : 0.6)
        ctx.fillStyle = `rgba(10,10,10,${fillOp})`
        ctx.strokeStyle = `rgba(255,255,255,${strokeOp})`
        ctx.lineWidth = lw
        ctx.beginPath()
        ctx.arc(x, y, r, 0, Math.PI * 2)
        ctx.fill()
        ctx.stroke()
        const champs = d.champs || 0
        if (champs > 0) {
          const ringRadius = r + 3
          ctx.strokeStyle = `rgba(255,204,0,${op * 0.95})`
          ctx.lineWidth = 2
          ctx.lineCap = 'round'
          if (champs === 1) {
            ctx.beginPath()
            ctx.arc(x, y, ringRadius, 0, Math.PI * 2)
            ctx.stroke()
          } else {
            const segmentRatio = 0.82
            const segmentSpan = (2 * Math.PI / champs) * segmentRatio
            const gapStart = (2 * Math.PI / champs) * (1 - segmentRatio) / 2
            for (let i = 0; i < champs; i++) {
              const startAngle = (i * 2 * Math.PI / champs) + gapStart
              const endAngle = startAngle + segmentSpan
              ctx.beginPath()
              ctx.arc(x, y, ringRadius, startAngle, endAngle)
              ctx.stroke()
            }
          }
        }
        const riderChamps = d.champs ?? 0
        if (riderChamps > 0) {
          ctx.globalAlpha = op
          ctx.fillStyle = 'rgba(255,255,255,0.95)'
          ctx.font = `${9 * labelScale}px 'Space Mono', monospace`
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          ctx.fillText(String(riderChamps), x, y)
        }
      }
    }
    for (const s of baseNodeStyles) drawNode(s)
    if (topNodeStyle) drawNode(topNodeStyle)
    ctx.globalAlpha = 1

    const RIDER_LABEL_OPACITY = 0.4
    const RIDER_LABEL_OPACITY_HOVER = 0.9
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const drawLabel = ({ d, op }) => {
      const x = d.x ?? 0
      const y = d.y ?? 0
      const dy = d.type === 'constructor'
        ? -(Math.sqrt(d.wins) * CONSTRUCTOR_SCALE + 9 * labelScale)
        : -(Math.sqrt((d.champs || 0) + 1) * 4 + 8)
      const isHovered = d.id === hoveredNodeId
      const labelAlpha = d.type === 'rider' ? (isHovered ? op * RIDER_LABEL_OPACITY_HOVER : op * RIDER_LABEL_OPACITY) : op
      ctx.globalAlpha = labelAlpha
      ctx.fillStyle = d.type === 'constructor' ? '#ffffff' : DRAW_WHITE
      ctx.font = d.type === 'constructor' ? `${10 * labelScale}px 'Space Mono', monospace` : "8px 'Space Mono', monospace"
      ctx.fillText(d.label ?? '', x, y + dy)
    }
    const topLabelStyle = topRiderId ? nodeStyles.find((s) => s.d.id === topRiderId) : null
    const baseLabelStyles = topLabelStyle ? nodeStyles.filter((s) => s.d.id !== topRiderId) : nodeStyles
    for (const s of baseLabelStyles) drawLabel(s)
    if (topLabelStyle) drawLabel(topLabelStyle)
    ctx.globalAlpha = 1

    const riderHighlightId = hoveredIsRider ? hoveredNodeId : null
    if (riderHighlightId) {
      const riderNode = nodes.find((n) => n.type === 'rider' && n.id === riderHighlightId)
      if (riderNode) {
        const chipScale = k >= CHIP_ZOOM_SCALE_BELOW ? CHIP_ZOOM_ANCHOR / k : CHIP_ZOOM_ANCHOR / CHIP_ZOOM_SCALE_BELOW
        const padding = 10 * chipScale
        const chipH = 10 * chipScale + 2
        const gapFromNode = 16 * chipScale
        const fontPx = 9 * chipScale
        ctx.font = `${fontPx}px 'Space Mono', monospace`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        for (const { d } of visibleLinks) {
          const src = d.source
          const tgt = d.target
          const riderEnd = src.type === 'rider' ? src : tgt
          const constructorEnd = src.type === 'constructor' ? src : tgt
          if (riderEnd.id !== riderHighlightId) continue
          const conId = constructorEnd.id
          const winsByCon = riderEnd.winsByConstructorInRange || riderEnd.winsByConstructor || {}
          const champsByCon = riderEnd.champsByConstructorInRange || riderEnd.champsByConstructor || {}
          const winsForThisLink = winsByCon[conId] ?? 0
          const champsForThisLink = champsByCon[conId] ?? 0
          const x1 = src.x ?? 0
          const y1 = src.y ?? 0
          const x2 = tgt.x ?? 0
          const y2 = tgt.y ?? 0
          const dx = x2 - x1
          const dy = y2 - y1
          const len = Math.hypot(dx, dy) || 1
          const chipText = champsForThisLink > 0
            ? `${winsForThisLink} win${winsForThisLink !== 1 ? 's' : ''} | ${champsForThisLink} Rider champ${champsForThisLink !== 1 ? 's' : ''}.`
            : `${winsForThisLink} win${winsForThisLink !== 1 ? 's' : ''}`
          const chipW = ctx.measureText(chipText).width + padding
          const riderR = getNodeRadius(riderEnd)
          const distFromRider = riderR + gapFromNode + chipW / 2
          const t = Math.min(1, distFromRider / len)
          const cx = x1 + t * dx
          const cy = y1 + t * dy
          let angle = Math.atan2(dy, dx)
          if (angle > Math.PI / 2) angle -= Math.PI
          else if (angle < -Math.PI / 2) angle += Math.PI
          const boxLeft = cx - chipW / 2
          const boxTop = cy - chipH / 2
          ctx.fillStyle = 'rgba(20,20,28,0.92)'
          ctx.strokeStyle = 'rgba(255,255,255,0.8)'
          ctx.lineWidth = 1 * chipScale
          ctx.save()
          ctx.translate(cx, cy)
          ctx.rotate(angle)
          ctx.translate(-cx, -cy)
          ctx.beginPath()
          roundRect(ctx, boxLeft, boxTop, chipW, chipH, 4 * chipScale)
          ctx.fill()
          ctx.stroke()
          ctx.fillStyle = 'rgba(255,255,255,0.95)'
          ctx.fillText(chipText, cx, cy)
          ctx.restore()
        }
      }
    }

    ctx.restore()
  }

  function getCanvasPoint(event) {
    if (!canvasEl) return null
    const rect = canvasEl.getBoundingClientRect()
    const x = (event.clientX - rect.left) * (canvasEl.width / rect.width)
    const y = (event.clientY - rect.top) * (canvasEl.height / rect.height)
    return zoomTransform.invert([x, y])
  }

  function getNodeAt(graphX, graphY) {
    if (!simulation) return null
    const nodes = simulation.nodes()
    let best = null
    let bestDist = Infinity
    for (const d of nodes) {
      const x = d.x ?? 0
      const y = d.y ?? 0
      const r = d.type === 'constructor' ? Math.max(getNodeRadius(d), getRacesRadius(d)) : getNodeRadius(d)
      const dist = Math.hypot(graphX - x, graphY - y)
      if (dist <= r && dist < bestDist) {
        bestDist = dist
        best = d
      }
    }
    return best
  }

  function handleCanvasPointer(event) {
    if (draggingNode) return
    const pt = getCanvasPoint(event)
    if (!pt) return
    const [gx, gy] = pt
    const node = getNodeAt(gx, gy)
    if (node) {
      canvasEl.style.cursor = 'pointer'
      if (hoveredNodeId !== node.id) {
        hoveredNodeId = node.id
        hoveredConstructor = node.type === 'constructor' ? { id: node.id, label: node.label } : null
        if (hoveredConstructorTimeout) clearTimeout(hoveredConstructorTimeout)
        hoveredConstructorTimeout = null
        const tip = getTooltipContent(node)
        const rect = canvasEl?.getBoundingClientRect()
        let anchorX = event.clientX
        let anchorY = event.clientY
        let avoidSegments = null
        let avoidRects = null
        if (rect && node.x != null && node.y != null && canvasEl?.width && canvasEl?.height) {
          const sx = rect.width / canvasEl.width
          const sy = rect.height / canvasEl.height
          if (node.type === 'constructor') {
            const outerR = getRacesRadius(node)
            const [cx, cy] = zoomTransform.apply([node.x + outerR, node.y])
            anchorX = rect.left + cx * sx + 2
            anchorY = rect.top + cy * sy
          } else {
            const outerR = getNodeRadius(node)
            const [cx, cy] = zoomTransform.apply([node.x + outerR, node.y])
            anchorX = rect.left + cx * sx + 2
            anchorY = rect.top + cy * sy
          }
          const nodeR = node.type === 'constructor' ? Math.max(getNodeRadius(node), getRacesRadius(node)) : getNodeRadius(node)
          const halfW = nodeR * zoomTransform.k * sx
          const halfH = nodeR * zoomTransform.k * sy
          const pad = 6
          const [ncx, ncy] = zoomTransform.apply([node.x, node.y])
          avoidRects = [{
            left: rect.left + ncx * sx - halfW - pad,
            top: rect.top + ncy * sy - halfH - pad,
            right: rect.left + ncx * sx + halfW + pad,
            bottom: rect.top + ncy * sy + halfH + pad,
          }]
          const edgeData = simulation?.force('link')?.links?.() || []
          const segs = []
          for (const l of edgeData) {
            const s = l.source
            const t = l.target
            if (s?.id !== node.id && t?.id !== node.id) continue
            if (s?.x == null || s?.y == null || t?.x == null || t?.y == null) continue
            const [sxg, syg] = zoomTransform.apply([s.x, s.y])
            const [txg, tyg] = zoomTransform.apply([t.x, t.y])
            segs.push({
              x1: rect.left + sxg * sx,
              y1: rect.top + syg * sy,
              x2: rect.left + txg * sx,
              y2: rect.top + tyg * sy,
            })
            if (segs.length >= 40) break
          }
          avoidSegments = segs.length ? segs : null
        }
        showTooltip(tip.html, event, {
          kind: tip.kind,
          accent: tip.accent,
          anchorX,
          anchorY,
          bounds: rect ? { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom } : null,
          avoidSegments,
          avoidRects,
        })
        scheduleDraw()
      }
      return
    }
    canvasEl.style.cursor = 'default'
    hideTooltip()
    hoveredNodeId = null
    if (hoveredConstructorTimeout) clearTimeout(hoveredConstructorTimeout)
    hoveredConstructorTimeout = setTimeout(() => { hoveredConstructor = null }, 2000)
    scheduleDraw()
  }

  function handleCanvasLeave() {
    if (draggingNode) return
    hideTooltip()
    hoveredNodeId = null
    if (hoveredConstructorTimeout) clearTimeout(hoveredConstructorTimeout)
    hoveredConstructorTimeout = setTimeout(() => { hoveredConstructor = null }, 2000)
    if (canvasEl) canvasEl.style.cursor = 'default'
    scheduleDraw()
  }

  function handleCanvasMousedown(event) {
    if (event.button !== 0 || !canvasEl || !simulation) return
    const pt = getCanvasPoint(event)
    if (!pt) return
    const node = getNodeAt(pt[0], pt[1])
    if (!node) return
    event.preventDefault()
    event.stopPropagation()
    draggingNode = node
    node.fx = node.x
    node.fy = node.y
    simulation.alphaTarget(0.3).restart()
    window.addEventListener('mousemove', handleDragMove)
    window.addEventListener('mouseup', handleDragEnd)
  }

  function handleDragMove(event) {
    if (!draggingNode || !canvasEl) return
    const pt = getCanvasPoint(event)
    if (!pt) return
    draggingNode.fx = pt[0]
    draggingNode.fy = pt[1]
    scheduleDraw()
  }

  function handleDragEnd() {
    window.removeEventListener('mousemove', handleDragMove)
    window.removeEventListener('mouseup', handleDragEnd)
    if (draggingNode) {
      draggingNode.fx = null
      draggingNode.fy = null
      draggingNode = null
    }
    if (simulation) simulation.alphaTarget(0)
    scheduleDraw()
  }

  onMount(() => {
    function getSize() {
      const el = chartAreaEl || containerEl
      if (!el) return { W: 900, H: 600 }
      const rect = el.getBoundingClientRect()
      return { W: Math.max(300, Math.round(rect.width || el.clientWidth || 900)), H: Math.max(300, Math.round(rect.height || el.clientHeight || 600)) }
    }
    if (!canvasEl) return
    ctx = canvasEl.getContext('2d')
    const size = getSize()
    W = size.W
    H = size.H
    canvasEl.width = W
    canvasEl.height = H
    canvasEl.style.display = 'block'

    const constructorNodes = constructors.map((c) => ({
      id: c.id,
      label: c.name,
      wins: c.winsInRange ?? c.wins ?? 0,
      races: c.racesInRange ?? c.races ?? 0,
      champs: c.champsInRange ?? c.champs ?? 0,
      champion: c.champion,
      color: c.color,
      colorDark: c.colorDark,
      strokeColor: c.strokeColor,
      type: 'constructor',
    }))
    const riderNodes = riders.map((r) => ({ ...r, type: 'rider' }))
    const allNodes = [...constructorNodes, ...riderNodes]
    const edgeData = effectiveLinks.map((l) => ({ source: l.source, target: l.target, lineStyle: l.lineStyle }))

    zoomBehavior = d3.zoom().scaleExtent([0.2, 4]).filter((event) => {
      if (event.type === 'dblclick') return false
      if (event.type === 'mousedown' && event.button === 0) {
        const pt = getCanvasPoint(event)
        if (pt && getNodeAt(pt[0], pt[1])) return false
      }
      return true
    }).on('zoom', (e) => {
      zoomTransform = e.transform
      scheduleDraw()
    })
    d3.select(canvasEl).call(zoomBehavior)
    const initialScale = 0.5
    const initialTransform = d3.zoomIdentity.translate((1 - initialScale) * W / 2, (1 - initialScale) * H / 2).scale(initialScale)
    d3.select(canvasEl).call(zoomBehavior.transform, initialTransform)
    zoomTransform = initialTransform

    simulation = d3.forceSimulation(allNodes)
      .velocityDecay(0.62)
      .alphaDecay(0.045)
      .force('link', d3.forceLink(edgeData).id((d) => d.id).distance(125).strength(0.3))
      .force('charge', d3.forceManyBody().strength(-520))
      .force('center', d3.forceCenter(W / 2, H / 2))
      .force('collision', d3.forceCollide().radius((d) => (d.type === 'constructor' ? Math.sqrt(Math.max(d.wins || 0, d.races || 0)) * CONSTRUCTOR_SCALE + 28 : 24)))
      .on('tick', () => {
        if (simulation.alpha() < 0.02) {
          scheduleDraw()
          return
        }
        if (!drawScheduled) {
          drawScheduled = true
          requestAnimationFrame(() => {
            drawScheduled = false
            draw()
          })
        }
      })

    // The chart sits far down the story: running its layout (and drawing every frame of it) at
    // page load held up the page's first seconds on slower machines. Start it near the screen.
    simulation.stop()
    const stopWatching = whenNear(containerEl, () => {
      started = true
      simulation.restart()
      draw()
    }, '600px')

    canvasEl.addEventListener('mousedown', handleCanvasMousedown, true)
    canvasEl.addEventListener('mousemove', handleCanvasPointer)
    canvasEl.addEventListener('mouseleave', handleCanvasLeave)

    resetViewRef.run = () => {
      if (!canvasEl || !zoomBehavior) return
      const scale = initialScale
      const t = d3.zoomIdentity.translate((1 - scale) * W / 2, (1 - scale) * H / 2).scale(scale)
      d3.select(canvasEl).transition().duration(500).call(zoomBehavior.transform, t)
      if (simulation) {
        simulation.nodes().forEach((n) => { n.fx = null; n.fy = null })
        simulation.alpha(0.3).restart()
      }
      scheduleDraw()
    }

    let resizeTimeout = null
    function onResize() {
      const newSize = getSize()
      if (newSize.W === W && newSize.H === H) return
      W = newSize.W
      H = newSize.H
      canvasEl.width = W
      canvasEl.height = H
      simulation.force('center', d3.forceCenter(W / 2, H / 2))
      if (started) simulation.alpha(0.5).restart()
      scheduleDraw()
    }
    const ro = new ResizeObserver(() => {
      if (resizeTimeout) clearTimeout(resizeTimeout)
      resizeTimeout = setTimeout(() => {
        resizeTimeout = null
        onResize()
      }, 100)
    })
    ro.observe(chartAreaEl || containerEl)

    return () => {
      if (resizeTimeout) clearTimeout(resizeTimeout)
      ro.disconnect()
      stopWatching()
      canvasEl.removeEventListener('mousedown', handleCanvasMousedown, true)
      canvasEl.removeEventListener('mousemove', handleCanvasPointer)
      canvasEl.removeEventListener('mouseleave', handleCanvasLeave)
      simulation.stop()
    }
  })
</script>

<div class="story5-chart-wrap" bind:this={containerEl} role="img" aria-labelledby={chartAriaLabelledby}>
  <div class="story5-chart-area" bind:this={chartAreaEl}>
    <button type="button" class="story5-reset-btn" onclick={() => resetViewRef.run()} title="Reset zoom and pan" aria-label="Reset view">
      <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3.06 13a9 9 0 1 0 .49 -4.087"/><path d="M3 4.001v5h5"/><path d="M12 12m-1 0a1 1 0 1 0 2 0a1 1 0 1 0 -2 0"/></svg>
      <span class="story5-reset-btn-text">RESET VIEW</span>
    </button>
    <canvas bind:this={canvasEl} class="story5-canvas" title="Constructor–rider network, season {season}"></canvas>
  </div>
</div>

<style>
  .story5-chart-wrap {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    width: 100%;
    min-height: 320px;
  }
  .story5-chart-area {
    flex: 1;
    min-height: 280px;
    position: relative;
    border-radius: 8px;
    overflow: hidden;
  }
  .story5-reset-btn {
    position: absolute;
    top: 0.5rem;
    left: 0.5rem;
    z-index: 10;
    display: flex;
    align-items: center;
    gap: 0.35rem;
    height: 28px;
    box-sizing: border-box;
    padding: 0 0.5rem;
    background: var(--panel2);
    border: 1px solid rgba(255, 255, 255, 0.2);
    border-radius: 4px;
    color: var(--muted2);
    font-size: 0.65rem;
    font-family: var(--font-mono);
    letter-spacing: 0.05em;
    cursor: pointer;
    transition: all 0.2s;
  }
  .story5-reset-btn:hover {
    border-color: var(--muted);
    color: var(--text);
  }
  .story5-reset-btn:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .story5-reset-btn svg {
    flex-shrink: 0;
  }
  .story5-canvas {
    width: 100%;
    height: 100%;
    display: block;
  }
</style>

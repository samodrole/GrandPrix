<script>
  import * as d3 from 'd3'
  import textures from 'textures'
  import {
    interpolateWins,
    getConstructorChampionshipYears,
    getConstructorTypeForYear,
    getRiderChampionshipYearsWithConstructor,
    getRiderSeasonsWithConstructor,
    MIN_YEAR,
    CURRENT_YEAR,
  } from '../../data/index.js'
  import constructorDescriptionsData from '../../data/constructor_descriptions.json'

  let {
    open = false,
    constructor = null,
    profile = null,
    riders = [],
    sortTab = 'wins',
    onClose = () => {},
    onSortTabChange = () => {},
  } = $props()

  function handleClose(e) {
    onClose(e)
  }

  /** Stats for overlay tab grid (from profile) */
  const overlayStats = $derived.by(() => {
    if (!profile) return null
    const segs = profile.segments || []
    const firstEntry = segs.length ? Math.min(...segs.map(([s]) => s)) : null
    const lastSeason = segs.length ? Math.max(...segs.map(([, e]) => e)) : null
    const activeSeasons = segs.reduce((sum, [s, e]) => sum + (e - s + 1), 0)
    return {
      numberOfRaces: profile.races ?? 0,
      raceWins: profile.wins ?? 0,
      firstEntry,
      lastSeason,
      activeSeasons,
      country: profile.country ?? '—',
      championships: profile.champs ?? 0,
    }
  })

  /** Cumulative wins by year for overlay chart; championship years for markers */
  const overlayPoints = $derived.by(() => {
    const id = profile?.id
    if (!id) return []
    return interpolateWins(id)
  })
  const championshipYears = $derived.by(() => {
    const id = profile?.id
    if (!id) return []
    return getConstructorChampionshipYears(id)
  })

  const overlayChart = $derived.by(() => {
    const ptsAll = overlayPoints
    let pts = ptsAll
    const segs = profile?.segments ?? []
    if (segs.length > 0 && pts.length > 0) {
      /** Only years when constructor was in championship (same source as Gantt). */
      const inParticipation = (yr) => segs.some(([s, e]) => yr >= s && yr <= e)
      const clipped = pts.filter((p) => inParticipation(p.year))
      if (clipped.length > 0) pts = clipped
    }
    const w = chartWidth
    if (!pts.length || w <= 0) return null
    const minYear = MIN_YEAR
    const maxYear = CURRENT_YEAR
    const span = maxYear - minYear || 1
    const maxWins = Math.max(1, ...pts.map((p) => p.wins))
    const M = { left: CHART_MARGIN_LEFT, right: CHART_MARGIN_RIGHT, top: 14, bottom: 32 }
    const innerW = w - M.left - M.right
    const innerH = chartHeight - M.top - M.bottom
    const x = (yr) => M.left + (innerW * (yr - minYear)) / span
    const yScale = d3.scaleLinear().domain([0, maxWins]).nice()
    const y = (v) => M.top + innerH - (innerH * v) / (yScale.domain()[1] || maxWins)
    /** One subpath per participation segment so the line doesn’t span absence years. */
    const linePath = (() => {
      if (segs.length === 0) return 'M' + pts.map((p) => `${x(p.year)} ${y(p.wins)}`).join(' L')
      const parts = []
      for (const [s, e] of segs) {
        const sub = pts.filter((p) => p.year >= s && p.year <= e)
        if (sub.length === 0) continue
        parts.push('M' + sub.map((p) => `${x(p.year)} ${y(p.wins)}`).join(' L'))
      }
      return parts.length ? parts.join(' ') : 'M' + pts.map((p) => `${x(p.year)} ${y(p.wins)}`).join(' L')
    })()
    const areaPath = (() => {
      if (segs.length === 0) {
        return 'M' + x(minYear) + ' ' + y(0) + ' L' + pts.map((p) => `${x(p.year)} ${y(p.wins)}`).join(' L') + ' L' + x(maxYear) + ' ' + y(0) + ' Z'
      }
      const parts = []
      for (const [s, e] of segs) {
        const sub = pts.filter((p) => p.year >= s && p.year <= e)
        if (sub.length === 0) continue
        parts.push(
          'M' + x(s) + ' ' + y(0) + ' L' + sub.map((p) => `${x(p.year)} ${y(p.wins)}`).join(' L') + ' L' + x(e) + ' ' + y(0) + ' Z'
        )
      }
      return parts.join(' ')
    })()
    const xTicks = (() => {
      if (span <= 0) return [minYear]
      const step = span / 4
      return [...new Set([minYear, Math.round(minYear + step), Math.round(minYear + 2 * step), Math.round(minYear + 3 * step), maxYear])].sort((a, b) => a - b)
    })()
    const yTicks = yScale.ticks(5)
    const yMax = yScale.domain()[1] ?? maxWins
    return {
      minYear,
      maxYear,
      maxWins: yMax,
      points: pts,
      pointsAll: ptsAll,
      linePath,
      areaPath,
      xTicks,
      yTicks,
      x,
      y,
      innerW,
      innerH,
      M,
      W: w,
      H: chartHeight,
    }
  })

  /** Hover state for overlay chart: { point, champion } or null */
  let overlayHover = $state(null)

  /** Key rider hover → chart highlight: { part, riderName } or null */
  let keyRiderChartHighlight = $state(/** @type {{ part: 'championships' | 'seasons', riderName: string } | null} */ (null))
  /** When hovering the whole key rider row: show both champ years and seasons on chart */
  let keyRiderRowHover = $state(/** @type {string | null} */ (null))

  /** Years to highlight in chart: from row hover (both) or cell hover (championships only) */
  const highlightedChampYears = $derived.by(() => {
    if (!profile?.id) return []
    const riderName = keyRiderRowHover ?? (keyRiderChartHighlight?.part === 'championships' ? keyRiderChartHighlight.riderName : null)
    if (!riderName) return []
    return getRiderChampionshipYearsWithConstructor(riderName, profile.id)
  })
  /** Years to highlight in chart: from row hover (both) or cell hover (seasons only) */
  const highlightedSeasonsYears = $derived.by(() => {
    if (!profile?.id) return []
    const riderName = keyRiderRowHover ?? (keyRiderChartHighlight?.part === 'seasons' ? keyRiderChartHighlight.riderName : null)
    if (!riderName) return []
    return getRiderSeasonsWithConstructor(riderName, profile.id)
  })

  /** When hovering the chart on a championship year, the name of the key rider who won that year (for highlighting in Key riders list) */
  const hoveredChampionRiderName = $derived.by(() => {
    if (!overlayHover?.champion || !profile?.id) return null
    const year = overlayHover.point.year
    for (const rider of keyRidersSorted) {
      const name = typeof rider === 'string' ? rider : rider?.name
      if (!name) continue
      const years = getRiderChampionshipYearsWithConstructor(name, profile.id)
      if (years.includes(year)) return name
    }
    return null
  })

  /** SVG ref for overlay chart (to inject lines texture) */
  let overlaySvgEl = $state(null)

  /** Chart container width for responsive overlay and gantt (shared alignment). */
  let overlayChartWrap = $state(null)
  let ganttChartWrap = $state(null)
  let chartWidth = $state(360)
  const chartHeight = 280
  /** Shared margins so both charts’ left/right (y-axis) align. */
  const CHART_MARGIN_LEFT = 44
  const CHART_MARGIN_RIGHT = 12
  /** Same as NetworkGraph constructor node fill fallback: d.color || DRAW_PALETTE.pink */
  const CONSTRUCTOR_NODE_FILL_FALLBACK = '#ff018f'

  /** Hover year from Gantt chart (when not hovering overlay). Enables shared vertical line across both charts. */
  let ganttHoverYear = $state(/** @type {number | null} */ (null))
  const sharedChartsHoverYear = $derived(overlayHover?.point?.year ?? ganttHoverYear ?? null)

  /** Gantt chart: when this constructor was in the championship (all history). Uses same left/right margins as overlay for y-axis alignment. */
  const ganttChart = $derived.by(() => {
    const segs = profile?.segments ?? []
    const w = chartWidth
    if (!segs.length || w <= 0) return null
    const minYear = MIN_YEAR
    const maxYear = CURRENT_YEAR
    const span = maxYear - minYear || 1
    const M = { left: CHART_MARGIN_LEFT, right: CHART_MARGIN_RIGHT, top: 4, bottom: 20 }
    const innerW = w - M.left - M.right
    const barH = 20
    const x = (yr) => M.left + (innerW * (yr - minYear)) / span
    const xTicks = (() => {
      if (span <= 0) return [minYear]
      const step = span / 4
      return [...new Set([minYear, Math.round(minYear + step), Math.round(minYear + 2 * step), Math.round(minYear + 3 * step), maxYear])].sort((a, b) => a - b)
    })()
    const H = M.top + barH + M.bottom
    const rawColor = profile?.color
    const color =
      rawColor && String(rawColor).trim() !== '' ? String(rawColor).trim() : CONSTRUCTOR_NODE_FILL_FALLBACK
    return {
      minYear,
      maxYear,
      segments: segs,
      x,
      innerW,
      barH,
      M,
      W: w,
      H,
      xTicks,
      color,
    }
  })

  $effect(() => {
    const el = overlayChartWrap || ganttChartWrap
    if (!el) return
    const update = () => {
      const w = el.clientWidth
      if (typeof w === 'number' && w > 0) chartWidth = w
    }
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  })

  $effect(() => {
    if (!overlaySvgEl || !overlayChart) return
    if (overlaySvgEl.querySelector('#overlay-lines-bg')) return
    const linesTexture = textures
      .lines()
      .size(4)
      .strokeWidth(1.25)
      .stroke('rgba(255,255,255,0.28)')
      .id('overlay-lines-bg')
    d3.select(overlaySvgEl).call(linesTexture)
  })

  /** Gantt SVG ref for injecting lines texture into bar background */
  let ganttSvgEl = $state(null)
  $effect(() => {
    if (!ganttSvgEl || !ganttChart) return
    if (ganttSvgEl.querySelector('#gantt-lines-bg')) return
    const linesTexture = textures
      .lines()
      .size(4)
      .strokeWidth(1)
      .stroke('rgba(255,255,255,0.2)')
      .id('gantt-lines-bg')
    d3.select(ganttSvgEl).call(linesTexture)
  })

  function handleOverlayMouseMove(e, chart, champYears) {
    if (!chart || !e.currentTarget) {
      overlayHover = null
      return
    }
    const svg = e.currentTarget
    const svgRect = svg.getBoundingClientRect()
    const M = chart.M || { left: 44, right: 12, top: 14, bottom: 32 }
    const innerW = chart.innerW
    // Map entire SVG surface to year axis so hover works over margins/empty areas too
    const px = e.clientX - svgRect.left
    const xLeft = M.left
    const xRight = M.left + innerW
    const clampedPx = Math.max(xLeft, Math.min(xRight, px))
    const spanYear = chart.maxYear - chart.minYear || 1
    const year = chart.minYear + ((clampedPx - xLeft) / innerW) * spanYear
    if (!chart.points.length) {
      overlayHover = null
      return
    }
    const closest = chart.points.reduce((a, b) => (Math.abs(b.year - year) < Math.abs(a.year - year) ? b : a))
    overlayHover = {
      point: closest,
      champion: champYears && champYears.includes(closest.year),
    }
  }

  function handleOverlayMouseLeave() {
    overlayHover = null
  }

  function handleGanttMouseMove(e) {
    const g = ganttChart
    if (!g || !e.currentTarget) {
      ganttHoverYear = null
      return
    }
    const svg = e.currentTarget
    const rect = svg.getBoundingClientRect()
    const px = e.clientX - rect.left
    const year = g.minYear + ((px - g.M.left) / g.innerW) * (g.maxYear - g.minYear)
    if (year < g.minYear || year > g.maxYear) {
      ganttHoverYear = null
      return
    }
    ganttHoverYear = Math.round(year)
  }

  function handleGanttMouseLeave() {
    ganttHoverYear = null
  }

  /** Look up constructor description by label (e.g. "Honda", "MV Agusta") */
  const constructorDescription = $derived.by(() => {
    const label = constructor?.label
    if (!label) return null
    const constructors = constructorDescriptionsData?.constructors ?? {}
    return constructors[label] ?? null
  })

  /** Key riders: from constructor_descriptions.json when available, else riders who won at least one race, sorted by wins */
  const keyRidersSorted = $derived.by(() => {
    const desc = constructorDescription
    const jsonKeyRiders = desc?.key_riders
    if (jsonKeyRiders && Array.isArray(jsonKeyRiders) && jsonKeyRiders.length > 0) {
      return jsonKeyRiders.map((r) => ({
        name: r.name ?? '—',
        wins: r.wins ?? 0,
        seasons: r.seasons ?? 0,
        championships: r.championships ?? 0,
      }))
    }
    const list = riders ?? []
    const cid = profile?.id
    const withWins = list.filter((r) => (r.wins ?? 0) >= 1)
    const sorted = [...withWins].sort((a, b) => (b.wins ?? 0) - (a.wins ?? 0))
    if (!cid) return sorted
    return sorted.map((r) => ({
      name: r.name,
      wins: r.wins ?? 0,
      championships: getRiderChampionshipYearsWithConstructor(r.name, cid).length,
      seasons: getRiderSeasonsWithConstructor(r.name, cid).length,
    }))
  })

  /** Resizable panel width (px); columns share this equally */
  const PANEL_MIN = 380
  const PANEL_MAX_DEFAULT = 1140
  let panelWidth = $state(1140)

  function getMaxPanelWidth() {
    if (typeof document === 'undefined') return PANEL_MAX_DEFAULT
    return Math.floor(document.documentElement.clientWidth * 0.9)
  }

  function getDefaultPanelWidth() {
    if (typeof document === 'undefined') return PANEL_MAX_DEFAULT
    return Math.max(PANEL_MIN, Math.min(getMaxPanelWidth(), Math.floor(document.documentElement.clientWidth * 0.7)))
  }

  $effect(() => {
    if (open && typeof document !== 'undefined') {
      panelWidth = getDefaultPanelWidth()
    }
  })

  let resizeStartX = 0
  let resizeStartWidth = 0

  function onResizeStart(e) {
    e.preventDefault()
    resizeStartX = e.clientX
    resizeStartWidth = panelWidth
    const maxW = getMaxPanelWidth()
    function onMove(moveE) {
      const dx = resizeStartX - moveE.clientX
      panelWidth = Math.min(maxW, Math.max(PANEL_MIN, resizeStartWidth + dx))
    }
    function onUp() {
      document.removeEventListener('mousemove', onMove)
      document.removeEventListener('mouseup', onUp)
    }
    document.addEventListener('mousemove', onMove)
    document.addEventListener('mouseup', onUp)
  }
</script>

{#if open && constructor}
  <div
    class="net-panel-backdrop"
    role="button"
    tabindex="0"
    aria-label="Close panel"
    onclick={handleClose}
    onkeydown={(e) => e.key === 'Enter' && handleClose(e)}
  ></div>
  <div class="net-panel" role="dialog" aria-label="{constructor.label}" aria-modal="true" style="width: {Math.min(panelWidth, getMaxPanelWidth())}px; min-width: {PANEL_MIN}px;">
    <button
      type="button"
      class="net-panel-resize"
      aria-label="Resize panel"
      onmousedown={onResizeStart}
    ></button>
    <div class="net-panel-header">
      <h3 class="net-panel-title">{constructor.label}</h3>
      <button type="button" class="net-panel-close" onclick={onClose} aria-label="Close">
        <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M18 6L6 18"/><path d="M6 6l12 12"/>
        </svg>
      </button>
    </div>
    <div class="net-panel-columns">
      <!-- Column 1: About -->
      <section class="net-panel-col" aria-labelledby="net-panel-head-about">
        <h4 id="net-panel-head-about" class="net-panel-section-title">About</h4>
        <div class="net-panel-col-body net-panel-col-body-scroll">
          {#if constructorDescription}
            <div class="net-panel-description">
              {#if constructorDescription.story}
                <p class="net-panel-description-story">{constructorDescription.story}</p>
              {/if}
              {#if constructorDescription.titles && constructorDescription.titles.length > 0}
                <p class="net-panel-description-titles">
                  <span class="net-panel-description-label">Titles:</span>
                  {constructorDescription.titles.join('; ')}
                </p>
              {/if}
            </div>
          {:else}
            <p class="net-panel-overlay-empty">No description for this constructor.</p>
          {/if}
        </div>
      </section>
      <!-- Column 2: Stats (chart + grid) -->
      <section class="net-panel-col" aria-labelledby="net-panel-head-stats">
        <h4 id="net-panel-head-stats" class="net-panel-section-title">Stats</h4>
        <div class="net-panel-col-body net-panel-col-body-scroll">
          {#if overlayChart}
            {@const chart = overlayChart}
            {@const M = chart.M}
            {@const W = chart.W}
            {@const H = chart.H}
            <div class="net-panel-overlay-chart-wrap" bind:this={overlayChartWrap}>
              <div class="net-panel-chart-label net-panel-chart-label-first">
                <span class="net-panel-chart-label-title">Cumulative wins &amp; Champion years</span>
                <div class="net-panel-chart-label-hover-slot">
                  {#if overlayHover}
                    <span class="net-panel-chart-label-hover">
                      Year: <strong>{overlayHover.point.year}</strong> · {Math.round(overlayHover.point.wins)} wins
                      {#if overlayHover.champion}
                        <span class="net-panel-overlay-champ-accent">
                          <svg class="net-panel-legend-hex" viewBox="-1.1 -1.1 2.2 2.2" width="12" height="12" aria-hidden="true"><path d="M 0 -1 L 0.866 -0.5 L 0.866 0.5 L 0 1 L -0.866 0.5 L -0.866 -0.5 Z" fill="currentColor"/></svg>
                          Champion
                        </span>
                      {/if}
                    </span>
                  {:else if sharedChartsHoverYear != null}
                    <span class="net-panel-chart-label-hover">Year: <strong>{sharedChartsHoverYear}</strong></span>
                  {/if}
                </div>
              </div>
              <svg
                bind:this={overlaySvgEl}
                class="net-panel-overlay-svg"
                width={W}
                height={H}
                role="img"
                aria-label="Cumulative wins and champion years."
                onmousemove={(e) => handleOverlayMouseMove(e, overlayChart, championshipYears)}
                onmouseleave={handleOverlayMouseLeave}
              >
                <defs>
                  <linearGradient id="overlay-bg-fade-grad" x1="0" y1="0" x2="0" y2="1" gradientUnits="objectBoundingBox">
                    <stop offset="0" stop-color="white" />
                    <stop offset="1" stop-color="black" />
                  </linearGradient>
                  <mask id="overlay-bg-fade-mask">
                    <rect width="100%" height="100%" fill="url(#overlay-bg-fade-grad)" />
                  </mask>
                  <filter id="overlay-champ-glow" x="-50%" y="-50%" width="200%" height="200%">
                    <feGaussianBlur in="SourceGraphic" stdDeviation="2" result="blur" />
                    <feMerge>
                      <feMergeNode in="blur" />
                      <feMergeNode in="SourceGraphic" />
                    </feMerge>
                  </filter>
                </defs>
                <g class="net-panel-overlay-inner" transform="translate(0,0)">
                  <!-- Timeline highlight: years when this rider rode for the constructor -->
                  {#if highlightedSeasonsYears.length > 0}
                    {@const minYr = Math.max(chart.minYear, Math.min(...highlightedSeasonsYears))}
                    {@const maxYr = Math.min(chart.maxYear, Math.max(...highlightedSeasonsYears))}
                    {@const xStart = chart.x(minYr)}
                    {@const xEnd = chart.x(maxYr)}
                    {#if xEnd > xStart}
                      <rect
                        class="net-panel-overlay-timeline-highlight"
                        x={xStart}
                        y={M.top}
                        width={xEnd - xStart}
                        height={chart.innerH}
                      />
                    {/if}
                  {/if}
                  <!-- Timeline highlight: years when this rider won the championship -->
                  {#if highlightedChampYears.length > 0}
                    {@const minYr = Math.max(chart.minYear, Math.min(...highlightedChampYears))}
                    {@const maxYr = Math.min(chart.maxYear, Math.max(...highlightedChampYears))}
                    {@const xStart = chart.x(minYr)}
                    {@const xEnd = chart.x(maxYr)}
                    {#if xEnd > xStart}
                      <rect
                        class="net-panel-overlay-champ-years-highlight"
                        x={xStart}
                        y={M.top}
                        width={xEnd - xStart}
                        height={chart.innerH}
                      />
                    {/if}
                  {/if}
                  <line class="net-panel-overlay-axis" x1={M.left} y1={M.top} x2={M.left} y2={H - M.bottom} stroke="rgba(255,255,255,0.25)" stroke-width="1" />
                  {#each chart.yTicks as tick}
                    <line class="net-panel-overlay-tick" x1={M.left} y1={chart.y(tick)} x2={M.left - 4} y2={chart.y(tick)} stroke="rgba(255,255,255,0.25)" stroke-width="1" />
                    <text class="net-panel-overlay-axis-label" x={M.left - 6} y={chart.y(tick)} text-anchor="end" dominant-baseline="middle">{tick}</text>
                  {/each}
                  <line class="net-panel-overlay-axis" x1={M.left} y1={H - M.bottom} x2={W - M.right} y2={H - M.bottom} stroke="rgba(255,255,255,0.25)" stroke-width="1" />
                  {#each chart.xTicks as tick}
                    <line class="net-panel-overlay-tick" x1={chart.x(tick)} y1={H - M.bottom} x2={chart.x(tick)} y2={H - M.bottom + 4} stroke="rgba(255,255,255,0.25)" stroke-width="1" />
                    <text class="net-panel-overlay-axis-label net-panel-overlay-axis-x" x={chart.x(tick)} y={H - 4} text-anchor="middle">{tick}</text>
                  {/each}
                  <path class="net-panel-overlay-area" d={chart.areaPath} fill="url(#overlay-lines-bg)" fill-opacity="1" mask="url(#overlay-bg-fade-mask)" />
                  <path class="net-panel-overlay-line" d={chart.linePath} fill="none" stroke="rgba(255,255,255,0.4)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />
                  {#if sharedChartsHoverYear != null}
                    <line class="net-panel-charts-hover-v" x1={chart.x(sharedChartsHoverYear)} x2={chart.x(sharedChartsHoverYear)} y1={M.top} y2={H - M.bottom} />
                  {/if}
                  {#if overlayHover}
                    <line class="net-panel-overlay-hover-h" x1={M.left} x2={W - M.right} y1={chart.y(overlayHover.point.wins)} y2={chart.y(overlayHover.point.wins)} />
                    <path
                      class="net-panel-overlay-hover-dot"
                      d="M 0 -1 L 0.866 -0.5 L 0.866 0.5 L 0 1 L -0.866 0.5 L -0.866 -0.5 Z"
                      transform="translate({chart.x(overlayHover.point.year)},{chart.y(overlayHover.point.wins)}) scale(6)"
                    />
                  {/if}
                  {#each championshipYears as yr}
                    {@const pt = (chart.pointsAll ?? chart.points).find((p) => p.year === yr) ?? { year: yr, wins: 0 }}
                    {@const isRiderChampYear = highlightedChampYears.includes(yr)}
                    {@const r = isRiderChampYear ? 8 : 6}
                    {@const riderHighlightActive = keyRiderRowHover !== null || keyRiderChartHighlight?.part === 'championships'}
                    {@const isDimmed = (overlayHover && overlayHover.point.year !== yr) || (riderHighlightActive && !highlightedChampYears.includes(yr))}
                    <path
                      class="net-panel-overlay-champ-dot"
                      class:net-panel-overlay-champ-dot-dimmed={isDimmed}
                      d="M 0 -1 L 0.866 -0.5 L 0.866 0.5 L 0 1 L -0.866 0.5 L -0.866 -0.5 Z"
                      transform="translate({chart.x(yr)},{chart.y(pt.wins)}) scale({r})"
                      fill="#C8991A"
                      stroke="var(--panel)"
                      stroke-width="1"
                      filter={isRiderChampYear ? 'url(#overlay-champ-glow)' : undefined}
                    />
                  {/each}
                </g>
                <!-- Full-SVG hit layer on top so hover works over whole chart (not only filled area/line) -->
                <rect class="net-panel-overlay-hit" x="0" y="0" width={W} height={H} fill="transparent" />
              </svg>
              <p class="net-panel-overlay-caption">
                <span class="net-panel-overlay-champ-accent">
                  <svg class="net-panel-legend-hex" viewBox="-1.1 -1.1 2.2 2.2" width="10" height="10" aria-hidden="true"><path d="M 0 -1 L 0.866 -0.5 L 0.866 0.5 L 0 1 L -0.866 0.5 L -0.866 -0.5 Z" fill="currentColor"/></svg>
                </span>
                = championship year
              </p>
            </div>
          {:else}
            <p class="net-panel-overlay-empty">No win data.</p>
          {/if}
          {#if ganttChart}
            {@const g = ganttChart}
            {@const ganttHoverYr = sharedChartsHoverYear ?? ganttHoverYear}
            {@const typeAtHoverYear =
              profile?.id != null && ganttHoverYr != null
                ? getConstructorTypeForYear(profile.id, ganttHoverYr)
                : null}
            {@const typeAtHoverDisplay =
              typeAtHoverYear
                ? typeAtHoverYear.charAt(0).toUpperCase() + typeAtHoverYear.slice(1).toLowerCase()
                : null}
            <div class="net-panel-gantt-wrap" bind:this={ganttChartWrap}>
              <div class="net-panel-chart-label net-panel-chart-label-gantt">
                <div class="net-panel-chart-label-row">
                  <span class="net-panel-chart-label-title">When in championship</span>
                  {#if typeAtHoverDisplay}
                    <span class="net-panel-chart-label-type" aria-hidden="true">{typeAtHoverDisplay}</span>
                  {/if}
                </div>
              </div>
              <svg
                bind:this={ganttSvgEl}
                class="net-panel-gantt-svg"
                width={g.W}
                height={g.H}
                role="img"
                aria-label="Constructor participation timeline from {g.minYear} to {g.maxYear}."
                onmousemove={handleGanttMouseMove}
                onmouseleave={handleGanttMouseLeave}
              >
                <rect
                  class="net-panel-gantt-bar-bg"
                  x={g.M.left}
                  y={g.M.top}
                  width={g.innerW}
                  height={g.barH}
                  fill="url(#gantt-lines-bg)"
                  rx="2"
                />
                {#each g.segments as [start, end]}
                  {@const xStart = g.x(Math.max(start, g.minYear))}
                  {@const xEnd = g.x(Math.min(end, g.maxYear))}
                  {#if xEnd > xStart}
                    <rect
                      class="net-panel-gantt-bar"
                      x={xStart}
                      y={g.M.top}
                      width={xEnd - xStart}
                      height={g.barH}
                      fill={g.color}
                      fill-opacity="0.5"
                      stroke="var(--panel)"
                      stroke-width="1"
                      rx="2"
                    />
                  {/if}
                {/each}
                {#if sharedChartsHoverYear != null}
                  <line class="net-panel-charts-hover-v" x1={g.x(sharedChartsHoverYear)} x2={g.x(sharedChartsHoverYear)} y1={g.M.top} y2={g.H - g.M.bottom} />
                {/if}
                <line class="net-panel-gantt-axis" x1={g.M.left} y1={g.H - g.M.bottom} x2={g.W - g.M.right} y2={g.H - g.M.bottom} stroke="rgba(255,255,255,0.25)" stroke-width="1" />
                {#each g.xTicks as tick}
                  <line class="net-panel-gantt-tick" x1={g.x(tick)} y1={g.H - g.M.bottom} x2={g.x(tick)} y2={g.H - g.M.bottom + 4} stroke="rgba(255,255,255,0.25)" stroke-width="1" />
                  <text class="net-panel-gantt-axis-label" x={g.x(tick)} y={g.H - 2} text-anchor="middle">{tick}</text>
                {/each}
                <rect class="net-panel-gantt-hit" x={g.M.left} y={g.M.top} width={g.innerW} height={g.barH} fill="transparent" />
              </svg>
            </div>
          {/if}
          {#if overlayStats}
            <div class="net-panel-overlay-grid" role="grid" aria-label="Constructor stats">
              <div class="net-panel-overlay-grid-cell net-panel-overlay-grid-cell-champ">
                <span class="net-panel-overlay-grid-label">Championships</span>
                <span class="net-panel-overlay-grid-value">{overlayStats.championships}</span>
              </div>
              <div class="net-panel-overlay-grid-cell">
                <span class="net-panel-overlay-grid-label">Race Wins</span>
                <span class="net-panel-overlay-grid-value">{overlayStats.raceWins}</span>
              </div>
              <div class="net-panel-overlay-grid-cell">
                <span class="net-panel-overlay-grid-label">First Entry</span>
                <span class="net-panel-overlay-grid-value">{overlayStats.firstEntry ?? '—'}</span>
              </div>
              <div class="net-panel-overlay-grid-cell">
                <span class="net-panel-overlay-grid-label">Last Season</span>
                <span class="net-panel-overlay-grid-value">{overlayStats.lastSeason ?? '—'}</span>
              </div>
              <div class="net-panel-overlay-grid-cell">
                <span class="net-panel-overlay-grid-label">Active Seasons</span>
                <span class="net-panel-overlay-grid-value">{overlayStats.activeSeasons}</span>
              </div>
              <div class="net-panel-overlay-grid-cell">
                <span class="net-panel-overlay-grid-label">Country</span>
                <span class="net-panel-overlay-grid-value">{overlayStats.country}</span>
              </div>
              <div class="net-panel-overlay-grid-cell">
                <span class="net-panel-overlay-grid-label">Number of Races</span>
                <span class="net-panel-overlay-grid-value">{overlayStats.numberOfRaces}</span>
              </div>
              <div class="net-panel-overlay-grid-cell">
                <span class="net-panel-overlay-grid-label">Number of riders</span>
                <span class="net-panel-overlay-grid-value">{riders.length}</span>
              </div>
            </div>
          {/if}
        </div>
      </section>
      <!-- Column 3: Key riders -->
      <section class="net-panel-col" aria-labelledby="net-panel-head-key-riders">
        <h4 id="net-panel-head-key-riders" class="net-panel-section-title">Key riders</h4>
        <div class="net-panel-col-body net-panel-col-body-scroll">
          {#if keyRidersSorted.length > 0}
            <div class="net-panel-key-riders">
              {#each keyRidersSorted as rider}
                {@const name = typeof rider === 'string' ? rider : rider?.name ?? '—'}
                {@const stats = typeof rider === 'object' && rider && 'championships' in rider}
                {@const riderChamps = stats ? (rider.championships ?? 0) : 0}
                <div
                  class="net-panel-key-rider"
                  class:net-panel-key-rider-highlighted={((hoveredChampionRiderName !== null && name === hoveredChampionRiderName) || (keyRiderRowHover !== null && name === keyRiderRowHover)) && riderChamps > 0}
                  class:net-panel-key-rider-hover={(keyRiderRowHover !== null && name === keyRiderRowHover) && riderChamps === 0}
                  role="listitem"
                  onmouseenter={() => (keyRiderRowHover = name)}
                  onmouseleave={() => (keyRiderRowHover = null)}
                >
                  <div class="net-panel-key-rider-name">{name}</div>
                  {#if stats}
                    <div class="net-panel-key-rider-grid" role="grid" aria-label="Key rider stats">
                      <div
                        class="net-panel-key-rider-cell net-panel-overlay-grid-cell-champ"
                        class:net-panel-overlay-grid-cell-champ-zero={riderChamps === 0}
                        onmouseenter={() => (keyRiderChartHighlight = { part: 'championships', riderName: name })}
                        onmouseleave={() => (keyRiderChartHighlight = null)}
                        role="gridcell"
                        tabindex="0"
                        onfocus={() => (keyRiderChartHighlight = { part: 'championships', riderName: name })}
                        onblur={() => (keyRiderChartHighlight = null)}
                      >
                        <span class="net-panel-overlay-grid-label">Rider Champ.</span>
                        <span class="net-panel-overlay-grid-value">{rider.championships ?? 0}</span>
                      </div>
                      <div class="net-panel-key-rider-cell" role="gridcell">
                        <span class="net-panel-overlay-grid-label">Wins</span>
                        <span class="net-panel-overlay-grid-value">{rider.wins ?? 0}</span>
                      </div>
                      <div
                        class="net-panel-key-rider-cell"
                        onmouseenter={() => (keyRiderChartHighlight = { part: 'seasons', riderName: name })}
                        onmouseleave={() => (keyRiderChartHighlight = null)}
                        role="gridcell"
                        tabindex="0"
                        onfocus={() => (keyRiderChartHighlight = { part: 'seasons', riderName: name })}
                        onblur={() => (keyRiderChartHighlight = null)}
                      >
                        <span class="net-panel-overlay-grid-label">Seasons</span>
                        <span class="net-panel-overlay-grid-value">{rider.seasons ?? 0}</span>
                      </div>
                    </div>
                  {/if}
                </div>
              {/each}
            </div>
          {:else}
            <p class="net-panel-overlay-empty">No key riders for this constructor.</p>
          {/if}
        </div>
      </section>
    </div>
  </div>
{/if}

<style>
  .net-panel-backdrop {
    position: fixed;
    inset: 0;
    background: rgba(2, 10, 18, 0.75);
    z-index: 600;
    cursor: pointer;
  }
  .net-panel {
    position: fixed;
    top: 0;
    right: 0;
    height: 100vh;
    background: var(--panel);
    border-left: 1px solid var(--border);
    box-shadow: -8px 0 24px rgba(0, 0, 0, 0.4);
    z-index: 601;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }
  .net-panel-resize {
    position: absolute;
    left: 0;
    top: 0;
    bottom: 0;
    width: 6px;
    cursor: ew-resize;
    z-index: 2;
    padding: 0;
    border: none;
    background: transparent;
    appearance: none;
  }
  .net-panel-resize:hover {
    background: rgba(255, 255, 255, 0.06);
  }
  .net-panel-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 1rem 1.25rem;
    border-bottom: 1px solid var(--border);
    flex-shrink: 0;
  }
  .net-panel-title {
    font-family: var(--font-display);
    font-size: 1.2rem;
    color: white;
    letter-spacing: 0.05em;
  }
  .net-panel-columns {
    display: flex;
    flex: 1;
    min-height: 0;
    overflow: hidden;
  }
  .net-panel-col {
    display: flex;
    flex-direction: column;
    flex: 1 1 0;
    min-width: 0;
    border-right: 1px solid var(--border);
  }
  .net-panel-col:last-child {
    border-right: none;
  }
  .net-panel-section-title {
    font-family: var(--font-mono);
    font-size: 0.8125rem;
    letter-spacing: 0.08em;
    color: var(--muted2);
    margin: 0;
    padding: 0.75rem 1rem;
    border-bottom: 1px solid var(--border);
    flex-shrink: 0;
  }
  .net-panel-col-body {
    padding: 1rem;
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    min-height: 0;
  }
  .net-panel-col-body-scroll {
    overflow: auto;
    flex: 1;
  }
  .net-panel-close {
    background: transparent;
    border: 1px solid var(--border2);
    color: var(--muted2);
    padding: 0.35rem;
    cursor: pointer;
    border-radius: 2px;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .net-panel-close:hover {
    color: #C8991A;
    border-color: #C8991A;
  }

  .net-panel-overlay-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    grid-template-rows: auto auto auto;
    flex-shrink: 0;
  }
  .net-panel-overlay-grid-cell {
    padding: 0.75rem 0.9rem;
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    border-right: 1px solid rgba(255, 255, 255, 0.12);
    border-bottom: 1px solid rgba(255, 255, 255, 0.12);
  }
  .net-panel-overlay-grid-cell:nth-child(2n) {
    border-right: none;
  }
  .net-panel-overlay-grid-cell:nth-last-child(-n + 2) {
    border-bottom: none;
  }
  .net-panel-overlay-grid-cell-champ .net-panel-overlay-grid-label,
  .net-panel-overlay-grid-cell-champ .net-panel-overlay-grid-value {
    color: #C8991A;
  }
  .net-panel-overlay-grid-cell-champ-zero.net-panel-overlay-grid-cell-champ .net-panel-overlay-grid-label,
  .net-panel-overlay-grid-cell-champ-zero.net-panel-overlay-grid-cell-champ .net-panel-overlay-grid-value {
    color: var(--cyan);
  }
  .net-panel-overlay-grid-label {
    font-size: 0.75rem;
    letter-spacing: 0.06em;
    color: var(--muted2);
    text-transform: uppercase;
  }
  .net-panel-overlay-grid-value {
    font-family: var(--font-mono);
    font-size: 1.3rem;
    font-weight: 600;
    color: var(--text2);
  }
  .net-panel-chart-label {
    font-family: var(--font-mono);
    font-size: 0.8125rem;
    letter-spacing: 0.04em;
    color: var(--text2);
    min-height: 1.5rem;
    display: flex;
    align-items: center;
  }
  .net-panel-chart-label-first {
    flex-direction: column;
    align-items: flex-start;
    gap: 0.25rem;
    min-height: auto;
    width: 100%;
  }
  .net-panel-chart-label-row {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.5rem 1rem;
    width: 100%;
    min-width: 0;
  }
  .net-panel-chart-label-title {
    color: var(--text2);
    flex: 1 1 auto;
    min-width: 0;
  }
  .net-panel-chart-label-type {
    flex: 0 0 auto;
    margin-left: auto;
    text-align: right;
    font-size: 0.75rem;
    letter-spacing: 0.06em;
    color: var(--muted2);
    text-transform: capitalize;
    white-space: nowrap;
  }
  /* Fixed-height row so chart doesn’t jump when hover text appears */
  .net-panel-chart-label-hover-slot {
    min-height: 1.35rem;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    align-content: flex-start;
  }
  .net-panel-chart-label-hover {
    font-size: 0.8125rem;
    color: var(--muted2);
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem;
    line-height: 1.35;
  }
  .net-panel-overlay-chart-wrap {
    width: 100%;
    min-width: 0;
  }
  .net-panel-overlay-svg {
    flex-shrink: 0;
    display: block;
    position: relative;
  }
  .net-panel-overlay-area {
    vector-effect: non-scaling-stroke;
    opacity: 0.9;
    pointer-events: none;
  }
  .net-panel-overlay-line {
    vector-effect: non-scaling-stroke;
    pointer-events: none;
  }
  .net-panel-overlay-axis,
  .net-panel-overlay-tick {
    vector-effect: non-scaling-stroke;
    pointer-events: none;
  }
  .net-panel-overlay-axis-label {
    font-family: var(--font-mono);
    font-size: 0.75rem;
    fill: rgba(255, 255, 255, 0.8);
    letter-spacing: 0.03em;
    pointer-events: none;
  }
  .net-panel-overlay-axis-x {
    dominant-baseline: auto;
  }
  .net-panel-overlay-hit {
    cursor: crosshair;
    pointer-events: auto;
  }
  .net-panel-overlay-champ-dot {
    vector-effect: non-scaling-stroke;
    pointer-events: none;
  }
  .net-panel-overlay-champ-dot-dimmed {
    opacity: 0.35;
  }
  .net-panel-overlay-timeline-highlight {
    fill: rgba(200, 153, 26, 0.08);
    pointer-events: none;
  }
  .net-panel-overlay-champ-years-highlight {
    fill: rgba(200, 153, 26, 0.12);
    pointer-events: none;
  }
  .net-panel-charts-hover-v,
  .net-panel-overlay-hover-h {
    stroke: var(--cyan);
    stroke-width: 1;
    stroke-dasharray: 4, 4;
    vector-effect: non-scaling-stroke;
    pointer-events: none;
  }
  .net-panel-overlay-hover-dot {
    fill: var(--cyan);
    stroke: var(--panel);
    stroke-width: 2;
    vector-effect: non-scaling-stroke;
    filter: drop-shadow(0 0 6px rgba(0, 255, 255, 0.5));
    pointer-events: none;
  }
  .net-panel-overlay-caption {
    font-size: 0.75rem;
    color: var(--muted2);
    margin: 0;
  }
  .net-panel-legend-hex {
    display: inline-block;
    vertical-align: middle;
    margin: 0 0.15em;
  }
  .net-panel-overlay-champ-accent {
    color: #C8991A;
  }
  .net-panel-overlay-empty {
    font-size: 0.8125rem;
    color: var(--muted2);
    margin: 0;
  }

  .net-panel-gantt-wrap {
    margin-top: 1rem;
    width: 100%;
    min-width: 0;
  }
  .net-panel-gantt-wrap .net-panel-chart-label {
    margin-bottom: 0.35rem;
  }
  .net-panel-chart-label-gantt {
    width: 100%;
  }
  .net-panel-gantt-svg {
    display: block;
    max-width: 100%;
    height: auto;
  }
  .net-panel-gantt-bar {
    vector-effect: non-scaling-stroke;
  }
  .net-panel-gantt-axis,
  .net-panel-gantt-tick {
    vector-effect: non-scaling-stroke;
  }
  .net-panel-gantt-hit {
    cursor: crosshair;
    pointer-events: auto;
  }
  .net-panel-gantt-axis-label {
    font-size: 0.75rem;
    fill: var(--muted2);
  }

  .net-panel-description {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }
  .net-panel-description-story {
    font-size: 0.85rem;
    line-height: 1.5;
    color: var(--text2);
    margin: 0;
  }
  .net-panel-description-label {
    color: var(--muted2);
    font-weight: 500;
    margin-right: 0.35rem;
  }
  .net-panel-description-titles {
    font-size: 0.8125rem;
    color: var(--text2);
    margin: 0;
  }
  .net-panel-key-riders {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }
  .net-panel-key-rider {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    padding: 4px;
    border-bottom: 1px solid var(--border);
  }
  .net-panel-key-rider:last-child {
    border-bottom: none;
  }
  .net-panel-key-rider-highlighted {
    background: rgba(200, 153, 26, 0.3);
  }
  .net-panel-key-rider-hover {
    background: rgba(255, 255, 255, 0.08);
  }
  .net-panel-key-rider-name {
    font-size: 0.8125rem;
    font-weight: 600;
    color: var(--text2);
  }
  .net-panel-key-rider-grid {
    display: grid;
    grid-template-columns: 1fr 1fr 1fr;
    flex-shrink: 0;
    min-width: 0;
  }
  .net-panel-key-rider-grid .net-panel-overlay-grid-label {
    font-size: 0.75rem;
  }
  .net-panel-key-rider-grid .net-panel-overlay-grid-value {
    font-size: 1.1rem;
  }
  .net-panel-key-rider-cell {
    padding: 0.35rem 0.5rem;
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    border-right: 1px solid rgba(255, 255, 255, 0.12);
    min-width: 0;
  }
  .net-panel-key-rider-cell:last-child {
    border-right: none;
  }


  @media (max-width: 1200px) {
    .net-panel {
      left: 0;
      right: 0;
      width: 100% !important;
      min-width: 0 !important;
      max-width: 100vw;
      border-left: none;
      border-right: none;
      /* Allow inner columns area to scroll; avoids body scroll lock clipping content */
      overflow: hidden;
    }
  }

  @media (max-width: 768px) {
    .net-panel {
      left: 0;
      right: 0;
      width: 100% !important;
      min-width: 0 !important;
      max-width: 100vw;
      border-left: none;
      border-right: none;
      /* Allow inner columns area to scroll; avoids body scroll lock clipping content */
      overflow: hidden;
    }

    .net-panel-resize {
      display: none;
    }

    .net-panel-columns {
      flex-direction: column;
      flex: 1 1 0;
      min-height: 0;
      /* Single scroll container for all stacked sections */
      overflow-y: auto;
      overflow-x: hidden;
      -webkit-overflow-scrolling: touch;
      overscroll-behavior: contain;
    }

    .net-panel-col {
      flex: 0 0 auto;
      min-height: 0;
      border-right: none;
      border-bottom: 1px solid var(--border);
      /* Section height follows content so parent can scroll */
      overflow: visible;
    }

    .net-panel-col:last-child {
      border-bottom: none;
    }

    /* Optional: long lists still scroll inside section without double scroll */
    .net-panel-col-body-scroll {
      overflow: visible;
      flex: 0 0 auto;
      max-height: none;
    }
  }
</style>

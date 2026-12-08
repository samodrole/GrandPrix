<script>
  /**
   * The explorer's season timeline: the story's title ribbon with a brush over it. One cell per
   * season in two rows: the top row is the constructors' champion, the bottom row the bike the
   * riders' champion rode. Where the two differ the titles split, and a mark under the cell
   * says so. The brush snaps to whole seasons, so a single season can be selected; a click on
   * a cell selects that season alone. Under the seasons, the story's chapters are buttons that
   * select their seasons in one click (the build lays those out ahead, so they open settled).
   */
  import { onMount, onDestroy } from 'svelte'
  import * as d3 from 'd3'
  import { yearMin, yearMax, timelinePlay, timelineDragging, timeRangeResetTrigger, explorerFocus, explorerPreset, showTooltip, hideTooltip } from '../stores/ui.js'
  import { getRiderPath } from '../../data/riderPaths.js'
  import { MIN_YEAR, CURRENT_YEAR } from '../../data/index.js'
  import { CHAPTER_MARKERS, STORY_CHAPTERS } from '../../data/storyChapters.js'
  import { championSeasons, championSeasonByYear, splitSeasons } from '../../data/championSeasons.js'
  import { presetById } from '../../data/explorerPresets.js'
  import { OTHER_COLOR } from '../../data/constructorColors.js'

  const MIN_SPAN = 1
  const margin = { top: 6, right: 8, bottom: 4, left: 8 }
  const ROW_H = 9
  const ROW_GAP = 3
  const ROWS_H = ROW_H * 2 + ROW_GAP
  const MARK_Y = ROWS_H + 3
  const LABEL_Y = ROWS_H + 18
  const height = margin.top + LABEL_Y + margin.bottom
  /** Year labels on the axis: every decade. */
  const DECADES = d3.range(Math.ceil(MIN_YEAR / 10) * 10, CURRENT_YEAR + 1, 10)
  const SEASON_COUNT = CURRENT_YEAR - MIN_YEAR + 1

  let container
  let svg
  let brush
  let resizeObserver
  let rafId = null
  let isBrushing = false
  let syncingFromDomain = false
  let lastSyncedDomain = null
  /** Below this width the chapter markers show only their year, and the key shortens. */
  const MARKER_LABEL_MIN_WIDTH = 500
  let compactMarkers = $state(false)

  /** Left edge of a season's cell (the scale runs to the end of the last season). */
  const scaleFor = (innerWidth) => d3.scaleLinear().domain([MIN_YEAR, CURRENT_YEAR + 1]).range([0, innerWidth])

  /** Marker label position: same x as the brush scale, as CSS (the row spans the brush's width). */
  function markerLeft(m) {
    const frac = (m.edge - MIN_YEAR) / (CURRENT_YEAR + 1 - MIN_YEAR)
    return `calc(${margin.left}px + ${frac} * (100% - ${margin.left + margin.right}px))`
  }

  /** Left edge and width of a run of seasons, as CSS, on the brush's scale. */
  const spanLeft = (from) => markerLeft({ edge: from })
  const spanWidth = (from, to) => `calc(${(to - from + 1) / SEASON_COUNT} * (100% - ${margin.left + margin.right}px))`

  /** The story's chapters as one-click season ranges, each under its seasons (2px apart). */
  const ERAS = STORY_CHAPTERS.map((c) => ({
    ...c,
    years: `${c.from}–${String(c.to).slice(-2)}`,
    left: `calc(${spanLeft(c.from)} + 2px)`,
    width: `calc(${spanWidth(c.from, c.to)} - 4px)`,
  }))

  /**
   * What each chapter's label shows in the width it has: numeral, title and years; else numeral and
   * title; else numeral and years; else the numeral. The font is monospaced, so a measured run of
   * ten characters gives every label's width. The button's name always has all of it.
   */
  let eraWidths = $state([])
  let tenCharsPx = $state(0)
  const ERA_GAP_PX = 6
  const eraParts = $derived(
    ERAS.map((era, i) => {
      const room = eraWidths[i] ?? 0
      const ch = tenCharsPx / 10
      const fits = (...parts) => ch > 0 && parts.reduce((w, p) => w + p.length * ch, 0) + ERA_GAP_PX * (parts.length - 1) <= room
      if (fits(era.numeral, era.title, era.years)) return { title: true, years: true }
      if (fits(era.numeral, era.title)) return { title: true, years: false }
      return { title: false, years: fits(era.numeral, era.years) }
    })
  )

  const yMin = $derived($yearMin ?? MIN_YEAR)
  const yMax = $derived($yearMax ?? CURRENT_YEAR)

  /**
   * Dragging: the brush, its grips, the dimming and the year boxes follow the pointer every frame,
   * but the seasons reach the stores (and so the graph, which rebuilds its network for each range)
   * at most this often. Committing every frame made a wide range stutter: each season crossed
   * cost a rebuild. The release always commits the final range.
   */
  const COMMIT_EVERY_MS = 90
  let dragYears = $state(null)
  let lastCommitAt = 0
  let commitTimer = null
  let pendingYears = null
  function commitYears(years) {
    pendingYears = null
    if (commitTimer != null) clearTimeout(commitTimer)
    commitTimer = null
    lastCommitAt = performance.now()
    yearMin.set(years[0])
    yearMax.set(years[1])
  }
  function queueCommit(years) {
    pendingYears = years
    const wait = COMMIT_EVERY_MS - (performance.now() - lastCommitAt)
    if (wait <= 0) commitYears(years)
    else if (commitTimer == null) {
      commitTimer = setTimeout(() => {
        commitTimer = null
        if (pendingYears) commitYears(pendingYears)
      }, wait)
    }
  }
  function cancelCommit() {
    pendingYears = null
    if (commitTimer != null) clearTimeout(commitTimer)
    commitTimer = null
  }
  /** The year boxes show the range being dragged, ahead of the graph. */
  const shownMin = $derived(dragYears ? dragYears[0] : yMin)
  const shownMax = $derived(dragYears ? dragYears[1] : yMax)
  const currentDomain = $derived([yMin, yMax])
  const isFullRange = $derived(yMin === MIN_YEAR && yMax === CURRENT_YEAR)
  /** The champion's-bike question marks the split seasons more strongly. */
  const markSplits = $derived(!!($explorerPreset && presetById.get($explorerPreset)?.markSplits))

  // Playback: step through selected range year by year
  let isPlaying = $state(false)
  let playbackIntervalId = null
  /** Play steps one season at a time; a short range plays slower so it still reads (ms per season). */
  const PLAY_STEP_MIN_MS = 550
  const PLAY_STEP_MAX_MS = 1400
  const PLAY_TARGET_MS = 9000
  /** A selected rider's career plays as a story: slower, so each season can be read. */
  const PLAY_STORY_STEP_MS = 1600

  function getWidth() {
    return container?.clientWidth ?? 0
  }
  /**
   * Width the cells were last drawn at. The brush, grips and play head always use this, never a
   * fresh measurement, so a selection can't drift off its cells if the container's width moves
   * between redraws (a page scrollbar coming and going did exactly that: 2026 alone sat a third
   * of a cell to the left of its cell).
   */
  let drawnWidth = 0
  function innerW() {
    return Math.max(0, (drawnWidth || getWidth()) - margin.left - margin.right)
  }

  const clampYear = (y) => Math.max(MIN_YEAR, Math.min(CURRENT_YEAR, y))

  /** Pixel selection -> whole seasons [minYear, maxYear]; at least MIN_SPAN seasons. */
  function snapPixelsToYears(xScale, x0, x1) {
    let minY = clampYear(Math.round(xScale.invert(Math.min(x0, x1))))
    let maxY = clampYear(Math.round(xScale.invert(Math.max(x0, x1))) - 1)
    if (maxY - minY + 1 < MIN_SPAN) {
      if (minY + MIN_SPAN - 1 <= CURRENT_YEAR) maxY = minY + MIN_SPAN - 1
      else minY = maxY - MIN_SPAN + 1
    }
    return [minY, maxY]
  }

  /** Seasons -> pixel selection covering their cells. */
  const yearsToPixels = (xScale, [minY, maxY]) => [xScale(minY), xScale(maxY + 1)]

  function tooltipHtml(s) {
    const r = s.rider
    const rider = r ? `<br/>Riders' champion: ${r.name}, ${r.constructorName}` : ''
    const split = s.split ? "<br/>The champion's bike did not win the constructors' title" : ''
    return `<strong>${s.year}</strong><br/>Constructors' title: ${s.name}${rider}${split}`
  }

  /** Cells outside the selected seasons dim, as in the story's ribbon. */
  function dimOutside(minY, maxY) {
    if (!svg) return
    svg.selectAll('.season').classed('out', (d) => d.year < minY || d.year > maxY)
    // One season picked: it stays bright even where the split seasons are picked out.
    svg.classed('solo', minY === maxY)
  }

  function drawChart() {
    if (!container) return
    const width = getWidth()
    if (!width) return
    svg?.remove()
    drawnWidth = width
    const innerWidth = innerW()
    const xScale = scaleFor(innerWidth)
    const cellW = innerWidth / SEASON_COUNT
    const gap = cellW > 6 ? 1.5 : cellW > 3.5 ? 1 : 0.5

    const svgSel = d3
      .select(container)
      .append('svg')
      .attr('width', width)
      .attr('height', height)
      .attr('viewBox', [0, 0, width, height])
      .attr('class', 'brush-svg')
      .classed('mark-splits', markSplits)
      .attr('role', 'img')
      .attr(
        'aria-label',
        `Every season, ${MIN_YEAR}–${CURRENT_YEAR}: top row the constructors' champion, bottom row the riders' champion's bike. They split in ${splitSeasons.length} seasons.`
      )

    const g = svgSel.append('g').attr('transform', `translate(${margin.left},${margin.top})`)

    // Season cells: two rows, then the split marks under them.
    const seasons = g
      .append('g')
      .attr('class', 'seasons')
      .selectAll('g.season')
      .data(championSeasons, (d) => d.year)
      .join('g')
      .attr('class', 'season')
      .classed('split', (d) => d.split)
      .attr('transform', (d) => `translate(${xScale(d.year) + gap / 2},0)`)
    const w = Math.max(0.5, cellW - gap)
    seasons.append('rect').attr('class', 'cell cell-title').attr('y', 0).attr('width', w).attr('height', ROW_H).attr('rx', 1).attr('fill', (d) => d.color)
    seasons
      .append('rect')
      .attr('class', 'cell cell-rider')
      .attr('y', ROW_H + ROW_GAP)
      .attr('width', w)
      .attr('height', ROW_H)
      .attr('rx', 1)
      .attr('fill', (d) => d.rider?.color ?? OTHER_COLOR)
    seasons
      .filter((d) => d.split)
      .append('rect')
      .attr('class', 'split-mark')
      .attr('x', Math.max(0, w / 2 - 1.5))
      .attr('y', MARK_Y)
      .attr('width', Math.min(3, w))
      .attr('height', 3)
    // The champion's-bike question: a bar under the whole cell instead of the dot.
    seasons
      .filter((d) => d.split)
      .append('rect')
      .attr('class', 'split-bar')
      .attr('y', MARK_Y - 0.5)
      .attr('width', w)
      .attr('height', 3)
      .attr('rx', 1)

    // Decade labels under the cells, centred on their season.
    g.append('g')
      .attr('class', 'year-labels')
      .selectAll('text')
      .data(DECADES)
      .join('text')
      .attr('x', (y) => xScale(y + 0.5))
      .attr('y', LABEL_Y)
      .attr('text-anchor', 'middle')
      .text((y) => y)

    // Chapter turning points: a dashed line on the edge between two seasons.
    g.append('g')
      .attr('class', 'chapter-marker-lines')
      .attr('pointer-events', 'none')
      .selectAll('line')
      .data(CHAPTER_MARKERS, (d) => d.year)
      .join('line')
      .attr('x1', (d) => xScale(d.edge))
      .attr('x2', (d) => xScale(d.edge))
      .attr('y1', -4)
      .attr('y2', ROWS_H + 4)

    const brushG = g.append('g').attr('class', 'brush')
    const brushExtent = [[0, -4], [innerWidth, ROWS_H + 6]]
    /** Pointer x within the brush, for mouse and touch events alike (NaN if unknown). */
    const pointerX = (e) => {
      const p = e?.changedTouches?.[0] ?? e
      return p && Number.isFinite(p.clientX) ? d3.pointer(p, brushG.node())[0] : NaN
    }
    // Where a gesture started: a press and release in the same place (not on a handle) is a
    // click, which selects that season alone, inside the selection as well as outside it.
    let pressX = NaN
    let pressOnHandle = false

    /** Season the hover card shows; it is only rebuilt when the pointer reaches another season. */
    let tipYear = null
    brush = d3
      .brushX()
      .extent(brushExtent)
      .handleSize(14)
      .on('start', (event) => {
        if (event.sourceEvent) {
          isBrushing = true
          timelineDragging.set(true)
          hideTooltip()
          tipYear = null
          pressX = pointerX(event.sourceEvent)
          pressOnHandle = !!event.sourceEvent.target?.classList?.contains('handle')
        }
      })
      .on('brush', (event) => {
        if (syncingFromDomain || !event.sourceEvent) return
        const sel = event.selection
        if (rafId != null) cancelAnimationFrame(rafId)
        rafId = requestAnimationFrame(() => {
          rafId = null
          if (!sel) return
          const years = snapPixelsToYears(xScale, sel[0], sel[1])
          // Within the same seasons, nothing to redo.
          if (dragYears && dragYears[0] === years[0] && dragYears[1] === years[1]) return
          const [sx0, sx1] = yearsToPixels(xScale, years)
          updateHandleGrips(sx0, sx1)
          dimOutside(years[0], years[1])
          lastSyncedDomain = years
          dragYears = years
          queueCommit(years)
        })
      })
      .on('end', (event) => {
        // A gesture's end always clears the dragging flag, even one this handler then ignores.
        if (event.sourceEvent) timelineDragging.set(false)
        if (syncingFromDomain || !event.sourceEvent) return
        isBrushing = false
        if (rafId != null) cancelAnimationFrame(rafId)
        rafId = null
        cancelCommit()
        dragYears = null
        const releaseX = pointerX(event.sourceEvent)
        const isClick = !pressOnHandle && Number.isFinite(releaseX) && Number.isFinite(pressX) && Math.abs(releaseX - pressX) < 3
        let years
        if (isClick || !event.selection) {
          // A click selects the season under it (a d3 brush would clear, or not move at all).
          const x = Number.isFinite(releaseX) ? releaseX : pressX
          if (!Number.isFinite(x)) {
            lastSyncedDomain = null
            setBrushSelection(currentDomain)
            return
          }
          const y = clampYear(Math.floor(xScale.invert(x)))
          years = [y, y]
        } else {
          years = snapPixelsToYears(xScale, event.selection[0], event.selection[1])
        }
        lastSyncedDomain = null
        commitYears(years)
        setBrushSelection(years)
      })

    brushG.call(brush)

    // Handle grips: a short accent bar on each edge of the selection.
    const gripGroup = g.append('g').attr('class', 'handle-grips').attr('pointer-events', 'none')
    for (const cls of ['grip-w', 'grip-e']) {
      gripGroup.append('rect').attr('class', `grip ${cls}`).attr('y', -5).attr('width', 3).attr('height', ROWS_H + 10).attr('rx', 1)
    }

    // Play mode: the season in view gets an outline.
    g.append('rect')
      .attr('class', 'play-head')
      .attr('pointer-events', 'none')
      .attr('visibility', 'hidden')
      .attr('y', -3)
      .attr('height', ROWS_H + 6)
      .attr('width', cellW)

    // Hover: name both titles of the season under the pointer. The card sits centred on that
    // season, above the whole timeline panel: following the pointer put it beside the brush's
    // edges, over the handle being reached for and over the year boxes.
    svgSel
      .on('mousemove.tip', (event) => {
        if (isBrushing) return
        const [mx, my] = d3.pointer(event, g.node())
        const s = my >= -4 && my <= MARK_Y + 4 ? championSeasonByYear.get(Math.floor(xScale.invert(mx))) : null
        if (!s) {
          tipYear = null
          hideTooltip()
          return
        }
        if (s.year === tipYear) return
        tipYear = s.year
        const svgBox = svgSel.node().getBoundingClientRect()
        const panel = container.closest('.timeline-brush-wrap') ?? container
        showTooltip(tooltipHtml(s), event, {
          kind: 'season',
          badge: s.split ? 'Titles split' : '',
          anchorX: svgBox.left + margin.left + xScale(s.year + 0.5),
          anchorY: panel.getBoundingClientRect().top,
        })
      })
      .on('mouseleave.tip', () => {
        tipYear = null
        hideTooltip()
      })

    svg = svgSel
    compactMarkers = width < MARKER_LABEL_MIN_WIDTH
    lastSyncedDomain = null
    setBrushSelection(currentDomain)
    updatePlayHead()
  }

  function updatePlayHead() {
    if (!svg) return
    const xScale = scaleFor(innerW())
    const head = svg.select('.play-head')
    const p = $timelinePlay
    if (p?.active && p?.year != null) head.attr('x', xScale(p.year)).attr('visibility', 'visible')
    else head.attr('visibility', 'hidden')
  }

  const GRIP_W = 3
  function updateHandleGrips(x0, x1) {
    if (!svg) return
    const grips = svg.select('.handle-grips')
    if (x0 == null || x1 == null) {
      grips.attr('visibility', 'hidden')
      return
    }
    grips.attr('visibility', 'visible')
    grips.select('.grip-w').attr('x', Math.min(x0, x1) - GRIP_W / 2)
    grips.select('.grip-e').attr('x', Math.max(x0, x1) - GRIP_W / 2)
  }

  function setBrushSelection(domain) {
    if (!container || !svg || !brush) return
    const key = domain ? [domain[0], domain[1]] : null
    // When resetting to full range, always apply so Reset works from any view (e.g. Network)
    const isFullDomain = key && key[0] === MIN_YEAR && key[1] === CURRENT_YEAR
    if (isFullDomain) lastSyncedDomain = null
    if (lastSyncedDomain !== null && key !== null && lastSyncedDomain[0] === key[0] && lastSyncedDomain[1] === key[1]) return
    if (lastSyncedDomain === null && key === null) return
    lastSyncedDomain = key

    syncingFromDomain = true
    const xScale = scaleFor(innerW())
    const brushG = svg.select('.brush')
    if (key && key[0] != null && key[1] != null) {
      const years = [clampYear(Math.min(key[0], key[1])), clampYear(Math.max(key[0], key[1]))]
      const sel = yearsToPixels(xScale, years)
      brushG.call(brush.move, sel)
      updateHandleGrips(sel[0], sel[1])
      dimOutside(years[0], years[1])
    } else {
      brushG.call(brush.move, null)
      updateHandleGrips(null, null)
      dimOutside(MIN_YEAR, CURRENT_YEAR)
    }
    setTimeout(() => { syncingFromDomain = false }, 0)
  }

  // Read the domain first: container/svg are plain variables, unset on the first run, and an
  // early exit before reading it would leave the effect with no dependency to re-run on.
  $effect(() => {
    const domain = currentDomain
    if (!isBrushing && container && svg) {
      setBrushSelection(domain)
    }
  })

  $effect(() => {
    $timelinePlay?.active
    $timelinePlay?.year
    updatePlayHead()
  })

  $effect(() => {
    const mark = markSplits
    svg?.classed('mark-splits', mark)
  })

  function resize() {
    const w = getWidth()
    if (!w || Math.abs(w - drawnWidth) < 0.5) return
    drawChart()
  }

  onMount(() => {
    drawChart()
    resizeObserver = new ResizeObserver(() => resize())
    if (container) resizeObserver.observe(container)
  })

  onDestroy(() => {
    if (rafId != null) cancelAnimationFrame(rafId)
    cancelCommit()
    timelineDragging.set(false)
    if (playbackIntervalId != null) clearTimeout(playbackIntervalId)
    playbackIntervalId = null
    isPlaying = false
    hideTooltip()
    timelinePlay.set({ active: false, year: null, rangeStart: null, rangeEnd: null })
    resizeObserver?.disconnect()
    svg?.remove()
  })

  function setFullRange() {
    lastSyncedDomain = null
    yearMin.set(MIN_YEAR)
    yearMax.set(CURRENT_YEAR)
    setBrushSelection([MIN_YEAR, CURRENT_YEAR])
    timeRangeResetTrigger.update((n) => n + 1)
  }

  /** Show a chapter's seasons; the chapter already shown goes back to all seasons. */
  function selectEra(era) {
    lastSyncedDomain = null
    const showing = yMin === era.from && yMax === era.to
    yearMin.set(showing ? MIN_YEAR : era.from)
    yearMax.set(showing ? CURRENT_YEAR : era.to)
  }

  function setYearFromInput(which, e) {
    const v = parseInt(e.currentTarget?.value, 10)
    if (!Number.isFinite(v)) return
    if (which === 'min') yearMin.set(Math.max(MIN_YEAR, Math.min(v, yMax - MIN_SPAN + 1)))
    else yearMax.set(Math.min(CURRENT_YEAR, Math.max(v, yMin + MIN_SPAN - 1)))
  }

  function stopPlayback() {
    if (playbackIntervalId != null) clearTimeout(playbackIntervalId)
    playbackIntervalId = null
    isPlaying = false
    timelinePlay.set({ active: false, year: null, rangeStart: null, rangeEnd: null })
  }

  /** Play through the selected seasons, one at a time (cumulative), then rest on the last one. */
  function togglePlayback() {
    if (isPlaying) {
      stopPlayback()
      return
    }
    let start = yMin
    let end = yMax
    const steps = end - start + 1
    let stepMs = Math.round(Math.max(PLAY_STEP_MIN_MS, Math.min(PLAY_STEP_MAX_MS, PLAY_TARGET_MS / steps)))
    // With a rider selected, play their career (the part inside the selected seasons) as a story.
    const focus = $explorerFocus
    const rider = typeof focus === 'string' && focus.startsWith('r_') ? getRiderPath(focus) : null
    if (rider) {
      const a = Math.max(start, rider.from)
      const b = Math.min(end, rider.to)
      if (a <= b) {
        start = a
        end = b
      }
      stepMs = PLAY_STORY_STEP_MS
    }
    isPlaying = true
    timelinePlay.set({ active: true, year: start, rangeStart: start, rangeEnd: end, stepMs, brushStart: yMin, brushEnd: yMax })
    let current = start
    const step = () => {
      current += 1
      if (current > end) {
        stopPlayback()
        return
      }
      timelinePlay.update((p) => ({ ...p, year: current }))
      // Hold the last season a little longer before handing back to the normal view.
      playbackIntervalId = setTimeout(step, current === end ? stepMs * 2 : stepMs)
    }
    playbackIntervalId = setTimeout(step, stepMs)
  }

  // Changing the seasons while playing stops the playback.
  $effect(() => {
    const lo = yMin
    const hi = yMax
    const p = $timelinePlay
    if (isPlaying && p?.active && (lo !== (p.brushStart ?? p.rangeStart) || hi !== (p.brushEnd ?? p.rangeEnd))) stopPlayback()
  })
</script>

<div class="timeline-brush-wrap">
  <div class="brush-label">
    <span class="brush-title">Seasons</span>
    <label class="brush-input-wrap">
      <input
        type="number"
        min={MIN_YEAR}
        max={CURRENT_YEAR}
        value={shownMin}
        onchange={(e) => setYearFromInput('min', e)}
        class="brush-input"
        aria-label="From year"
      />
    </label>
    <label class="brush-input-wrap">
      <input
        type="number"
        min={MIN_YEAR}
        max={CURRENT_YEAR}
        value={shownMax}
        onchange={(e) => setYearFromInput('max', e)}
        class="brush-input"
        aria-label="To year"
      />
    </label>
    {#if !isFullRange}
      <button type="button" class="brush-reset" onclick={setFullRange}>Reset Time</button>
    {/if}
    <button
      type="button"
      class="brush-playback"
      class:playing={isPlaying}
      onclick={togglePlayback}
      title={isPlaying ? 'Stop playback' : 'Play through the selected seasons'}
      aria-label={isPlaying ? 'Stop' : 'Play'}
    >
      {#if isPlaying}
        <span class="playback-icon icon-player-pause" aria-hidden="true"></span> Stop
      {:else}
        <span class="playback-icon icon-player-play" aria-hidden="true"></span> Play
      {/if}
    </button>
    <p class="ribbon-key" class:marked={markSplits}>
      <span class="key-rows" aria-hidden="true"><i class="key-top"></i><i class="key-bottom"></i></span>
      {#if compactMarkers}
        <span>Top: title · Bottom: champion's bike</span>
      {:else}
        <span>Top: constructors' title · Bottom: riders' champion's bike</span>
      {/if}
      <span class="key-split"><i class="key-split-mark" aria-hidden="true"></i>{compactMarkers ? 'split' : 'titles split'}</span>
    </p>
  </div>
  <div
    class="brush-container"
    style:height="{height}px"
    bind:this={container}
    role="group"
    aria-label="Seasons: drag to select a range, or click a season to select it alone"
  ></div>
  <ul class="chapter-markers" aria-label="Story chapter markers">
    {#each CHAPTER_MARKERS as m (m.year)}
      <li class="chapter-marker" style="left: {markerLeft(m)}" title={m.title}>
        <span class="chapter-marker-year">{m.year}</span>{#if !compactMarkers}<span class="chapter-marker-label">{m.label}</span>{/if}
      </li>
    {/each}
  </ul>
  <div class="eras" role="group" aria-label="Story chapters: show one chapter's seasons">
    <span class="era-measure" aria-hidden="true" bind:clientWidth={tenCharsPx}>0000000000</span>
    {#each ERAS as era, i (era.id)}
      {@const active = yMin === era.from && yMax === era.to}
      <button
        type="button"
        class="era"
        class:active
        style:left={era.left}
        style:width={era.width}
        aria-pressed={active}
        aria-label="Chapter {era.numeral}, {era.title}: {era.from}–{era.to}"
        title={active ? 'Back to all seasons' : `Show ${era.from}–${era.to}: Chapter ${era.numeral}, ${era.title}`}
        onclick={() => selectEra(era)}
        bind:clientWidth={eraWidths[i]}
      >
        <span class="era-numeral">{era.numeral}</span>
        {#if eraParts[i].title}<span class="era-title">{era.title}</span>{/if}
        {#if eraParts[i].years}<span class="era-years">{era.years}</span>{/if}
      </button>
    {/each}
  </div>
</div>

<style>
  .timeline-brush-wrap {
    padding: 0.6rem 1rem;
    background: var(--panel);
    border-top: 1px solid var(--border);
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
  }

  .brush-label {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.75rem;
    font-family: var(--font-mono);
    font-size: 0.75rem;
    letter-spacing: 0.1em;
    color: var(--muted2);
  }

  .brush-title {
    text-transform: uppercase;
    color: var(--muted);
  }

  .brush-reset,
  .brush-playback {
    padding: 0.22rem 0.5rem;
    background: transparent;
    border: 1px solid var(--border);
    color: var(--muted2);
    font-family: inherit;
    font-size: 0.75rem;
    letter-spacing: 0.08em;
    cursor: pointer;
    transition: all 0.2s;
  }
  .brush-reset:hover,
  .brush-playback:hover {
    border-color: var(--accent);
    color: var(--accent);
  }
  .brush-playback.playing {
    border-color: var(--accent);
    color: var(--accent);
  }

  .playback-icon {
    display: inline-block;
    width: 0.65rem;
    height: 0.65rem;
    margin-right: 0.25rem;
    vertical-align: middle;
    background-color: currentColor;
    -webkit-mask-size: contain;
    mask-size: contain;
    -webkit-mask-repeat: no-repeat;
    mask-repeat: no-repeat;
    -webkit-mask-position: center;
    mask-position: center;
    flex-shrink: 0;
  }
  .playback-icon.icon-player-play {
    -webkit-mask-image: url("https://cdn.jsdelivr.net/npm/@tabler/icons@3.31.0/icons/outline/player-play.svg");
    mask-image: url("https://cdn.jsdelivr.net/npm/@tabler/icons@3.31.0/icons/outline/player-play.svg");
  }
  .playback-icon.icon-player-pause {
    -webkit-mask-image: url("https://cdn.jsdelivr.net/npm/@tabler/icons@3.31.0/icons/outline/player-pause.svg");
    mask-image: url("https://cdn.jsdelivr.net/npm/@tabler/icons@3.31.0/icons/outline/player-pause.svg");
  }

  .brush-input-wrap {
    display: flex;
    align-items: center;
    gap: 0.25rem;
  }
  .brush-input {
    width: 3.5rem;
    padding: 0.2rem 0.35rem;
    background: var(--bg2);
    border: 1px solid var(--border);
    color: var(--accent);
    font-family: var(--font-mono);
    font-size: 0.75rem;
    text-align: right;
  }
  .brush-input:focus {
    outline: none;
    border-color: var(--accent);
  }

  /* Key for the two rows, on the right of the controls. */
  .ribbon-key {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.4rem 0.75rem;
    margin: 0 0 0 auto;
    font-size: 0.7rem;
    letter-spacing: 0.04em;
    color: var(--muted);
  }
  .ribbon-key > span:not(.key-rows) {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
  }
  .key-rows {
    display: inline-flex;
    flex-direction: column;
    gap: 2px;
    margin-right: -0.35rem;
  }
  .key-rows i {
    display: block;
    width: 12px;
    height: 4px;
    border-radius: 1px;
    background: var(--muted2);
  }
  .key-rows .key-bottom {
    opacity: 0.3;
  }
  .key-split-mark {
    display: inline-block;
    width: 3px;
    height: 3px;
    background: var(--muted2);
  }
  .ribbon-key.marked .key-split {
    color: var(--accent);
  }
  .ribbon-key.marked .key-split-mark {
    width: 10px;
    height: 3px;
    border-radius: 1px;
    background: var(--accent);
  }

  /* Fixed height, and the drawing taken out of the flow: drawing or removing it never changes
     the page's layout (or its scrollbar), so the width it was drawn at stays the real one. */
  .brush-container {
    position: relative;
    width: 100%;
    overflow: visible;
  }

  .brush-container :global(.brush-svg) {
    position: absolute;
    left: 0;
    top: 0;
    display: block;
    overflow: visible;
  }

  .brush-container :global(.season .cell) {
    transition: opacity 0.15s ease;
  }
  /* The riders' champion's bike sits back behind the constructors' title above it, at the resting
     opacity of the story's title ribbon. fill-opacity multiplies with the dimming below, so every
     state keeps the same contrast between rows. */
  .brush-container :global(.season .cell-rider) {
    fill-opacity: 0.3;
  }
  /* The champion's-bike question is about this row: there the split seasons show it in full. */
  .brush-container :global(.brush-svg.mark-splits .season.split .cell-rider) {
    fill-opacity: 1;
  }
  .brush-container :global(.season.out .cell) {
    opacity: 0.22;
  }
  .brush-container :global(.split-mark) {
    fill: var(--muted2);
    opacity: 0.7;
  }
  .brush-container :global(.season.out .split-mark) {
    opacity: 0.3;
  }
  /* The champion's-bike question: the split seasons stand out, with a bar under each, and the
     other seasons step back (a single picked season stays bright). */
  .brush-container :global(.split-bar) {
    display: none;
    fill: var(--accent);
  }
  .brush-container :global(.brush-svg.mark-splits .split-bar) {
    display: inline;
  }
  .brush-container :global(.brush-svg.mark-splits .split-mark) {
    display: none;
  }
  .brush-container :global(.brush-svg.mark-splits .season:not(.split) .cell) {
    opacity: 0.28;
  }
  .brush-container :global(.brush-svg.mark-splits .season:not(.split).out .cell) {
    opacity: 0.14;
  }
  .brush-container :global(.brush-svg.mark-splits .season.split.out .cell) {
    opacity: 0.5;
  }
  .brush-container :global(.brush-svg.mark-splits .season.split.out .split-bar) {
    opacity: 0.6;
  }
  .brush-container :global(.brush-svg.mark-splits.solo .season:not(.out) .cell) {
    opacity: 1;
  }

  .brush-container :global(.year-labels text) {
    fill: var(--muted);
    font-size: 11px;
    font-family: var(--font-mono);
  }

  .brush-container :global(.brush .selection) {
    fill: rgba(255, 255, 255, 0.04);
    stroke: var(--muted2);
    stroke-width: 1;
    shape-rendering: crispEdges;
  }
  .brush-container :global(.brush .handle) {
    fill: transparent;
  }
  .brush-container :global(.handle-grips .grip) {
    fill: var(--accent);
  }

  .brush-container :global(.play-head) {
    fill: none;
    stroke: var(--accent);
    stroke-width: 1.5;
  }

  .brush-container :global(.chapter-marker-lines line) {
    stroke: var(--accent);
    stroke-width: 1;
    stroke-dasharray: 2 2;
    opacity: 0.6;
  }

  .chapter-markers {
    position: relative;
    list-style: none;
    margin: -0.2rem 0 0;
    padding: 0;
    height: 0.9rem;
  }

  .chapter-marker {
    position: absolute;
    top: 0;
    display: flex;
    gap: 0.3rem;
    padding-left: 0.25rem;
    border-left: 1px dashed var(--accent);
    font-family: var(--font-mono);
    font-size: 0.75rem;
    line-height: 0.9rem;
    letter-spacing: 0.04em;
    white-space: nowrap;
    color: var(--muted2);
    cursor: default;
  }

  .chapter-marker-year {
    color: var(--accent);
  }

  /* The story's chapters, each a button under its seasons (as in the story's title ribbon). */
  .eras {
    position: relative;
    /* 24px: the minimum touch target, even for the narrowest chapter on a phone. */
    height: 1.5rem;
    margin-top: -0.1rem;
  }
  .era,
  .era-measure {
    font-family: var(--font-mono);
    font-size: 0.65rem;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
  .era-measure {
    position: absolute;
    visibility: hidden;
    white-space: pre;
    pointer-events: none;
  }
  .era {
    position: absolute;
    top: 0;
    bottom: 0;
    display: flex;
    align-items: baseline;
    gap: 6px;
    min-width: 0;
    margin: 0;
    padding: 0.25rem 0 0;
    border: none;
    border-top: 1px solid var(--muted);
    background: none;
    color: var(--muted2);
    line-height: 1;
    text-align: left;
    cursor: pointer;
    transition: color 0.15s ease, border-color 0.15s ease;
  }
  .era:hover,
  .era:focus-visible {
    color: var(--text);
    border-top-color: var(--text);
    outline: none;
  }
  .era.active {
    color: var(--accent);
    border-top: 2px solid var(--accent);
  }
  .era-numeral {
    color: var(--text);
  }
  .era.active .era-numeral {
    color: var(--accent);
  }
  .era-title,
  .era-years {
    white-space: nowrap;
  }
  .era-years {
    margin-left: auto;
    color: var(--muted);
  }
  .era-numeral + .era-years {
    margin-left: 0;
  }
  .era.active .era-years {
    color: inherit;
  }

  @media (max-width: 768px) {
    .timeline-brush-wrap {
      padding: 0.5rem 0.75rem;
    }

    .brush-label {
      gap: 0.5rem;
    }

    .ribbon-key {
      margin-left: 0;
      width: 100%;
    }

    .brush-reset,
    .brush-playback {
      min-height: 44px;
      padding: 0.5rem 0.75rem;
      font-size: 0.75rem;
    }

    .brush-input-wrap {
      min-height: 44px;
    }

    .brush-input {
      min-height: 44px;
      padding: 0.4rem 0.5rem;
      font-size: 0.75rem;
    }
  }
</style>

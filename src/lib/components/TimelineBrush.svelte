<script>
  import { onMount, onDestroy } from 'svelte'
  import * as d3 from 'd3'
  import textures from 'textures'
  import { yearMin, yearMax, timelinePlay, timeRangeResetTrigger } from '../stores/ui.js'
  import { MIN_YEAR, CURRENT_YEAR } from '../../data/index.js'

  const MIN_SPAN = 2
  const margin = { top: 8, right: 8, bottom: 8, left: 8 }
  const height = 40

  let container
  let svg
  let brush
  let resizeObserver
  let rafId = null
  let isBrushing = false
  let syncingFromDomain = false
  let lastSyncedDomain = null

  const extentX = $derived([MIN_YEAR, CURRENT_YEAR])

  const yMin = $derived($yearMin ?? MIN_YEAR)
  const yMax = $derived($yearMax ?? CURRENT_YEAR)
  const currentDomain = $derived([yMin, yMax])
  const isFullRange = $derived(yMin === MIN_YEAR && yMax === CURRENT_YEAR)

  // Playback: step through selected range year by year
  let isPlaying = $state(false)
  let playbackIntervalId = null
  const playbackSpeedMs = 600

  function getWidth() {
    return container?.clientWidth ?? 0
  }

  /** Snap pixel selection to integer years; ensure min span. Returns [minYear, maxYear]. */
  function snapPixelsToYears(xScale, x0, x1) {
    const yr0 = Math.round(xScale.invert(Math.min(x0, x1)))
    const yr1 = Math.round(xScale.invert(Math.max(x0, x1)))
    let minY = Math.max(MIN_YEAR, Math.min(yr0, yr1))
    let maxY = Math.min(CURRENT_YEAR, Math.max(yr0, yr1))
    if (minY > maxY) [minY, maxY] = [maxY, minY]
    const span = maxY - minY + 1
    if (span < MIN_SPAN) {
      if (minY === MIN_YEAR) maxY = Math.min(CURRENT_YEAR, minY + MIN_SPAN - 1)
      else if (maxY === CURRENT_YEAR) minY = Math.max(MIN_YEAR, maxY - MIN_SPAN + 1)
      else maxY = minY + MIN_SPAN - 1
    }
    return [minY, maxY]
  }

  /** Snap pixel selection to year boundaries; returns [xMin, xMax] in pixel space. */
  function snapSelectionToYearPixels(xScale, x0, x1) {
    const [minY, maxY] = snapPixelsToYears(xScale, x0, x1)
    return [xScale(minY), xScale(maxY)]
  }

  function emitBrushUpdate(xScale, selection) {
    if (selection == null || typeof selection[0] !== 'number' || typeof selection[1] !== 'number') return
    const [x0, x1] = selection
    if (x0 === x1) return
    const [minY, maxY] = snapPixelsToYears(xScale, x0, x1)
    lastSyncedDomain = [minY, maxY]
    yearMin.set(minY)
    yearMax.set(maxY)
  }

  function initChart() {
    if (!container) return
    const width = getWidth()
    const innerWidth = Math.max(0, width - margin.left - margin.right)
    const innerHeight = Math.max(0, height - margin.top - margin.bottom)
    const midY = innerHeight / 2

    const xScale = d3.scaleLinear().domain(extentX).range([0, innerWidth])

    const svgSel = d3
      .select(container)
      .append('svg')
      .attr('width', width)
      .attr('height', height)
      .attr('viewBox', [0, 0, width, height])
      .attr('class', 'brush-svg')

    const g = svgSel.append('g').attr('transform', `translate(${margin.left},${margin.top})`)

    g.append('rect')
      .attr('class', 'overview-bg')
      .attr('width', innerWidth)
      .attr('height', innerHeight)
      .attr('x', 0)
      .attr('y', 0)

    const defs = svgSel.append('defs')
    defs
      .append('clipPath')
      .attr('id', 'brush-selection-clip')
      .append('rect')
      .attr('class', 'selection-clip-rect')
      .attr('x', 0)
      .attr('y', -10)
      .attr('width', 0)
      .attr('height', innerHeight + 20)
    const brushSelectionTexture = textures
      .lines()
      .size(4)
      .strokeWidth(1)
      .background('rgba(255,255,255,0.4)')
      .stroke('rgba(255,255,255,0.5)')
      .id('brush-selection-texture')
    defs.call(brushSelectionTexture)

    // X-axis in the middle of the chart
    const xAxisG = g.append('g')
      .attr('class', 'x-axis')
      .attr('transform', `translate(0,${midY})`)
    xAxisG.call(
      d3.axisBottom(xScale)
        .ticks(Math.min(10, CURRENT_YEAR - MIN_YEAR + 1))
        .tickSize(0)
        .tickSizeOuter(0)
        .tickFormat(d3.format('d'))
    )
    xAxisG.selectAll('.tick text').attr('y', -3)
    xAxisG.selectAll('.tick').each(function () {
      const text = d3.select(this).select('text')
      if (text.empty()) return
      const bbox = text.node().getBBox()
      d3.select(this).insert('rect', 'text')
        .attr('class', 'tick-text-bg')
        .attr('x', bbox.x - 1)
        .attr('y', bbox.y)
        .attr('width', bbox.width + 2)
        .attr('height', bbox.height)
    })

    const brushG = g.append('g').attr('class', 'brush')

    brush = d3
      .brushX()
      .extent([
        [0, 0],
        [innerWidth, innerHeight]
      ])
      .handleSize(14)
      .on('start', () => { isBrushing = true })
      .on('brush', (event) => {
        if (syncingFromDomain) return
        const sel = event.selection
        if (rafId != null) cancelAnimationFrame(rafId)
        rafId = requestAnimationFrame(() => {
          rafId = null
          const w = getWidth()
          const innerW = Math.max(0, w - margin.left - margin.right)
          const xScaleLocal = d3.scaleLinear().domain(extentX).range([0, innerW])
          if (sel != null && typeof sel[0] === 'number' && typeof sel[1] === 'number') {
            const snapped = snapSelectionToYearPixels(xScaleLocal, sel[0], sel[1])
            const snapX0 = snapped[0]
            const snapX1 = snapped[1]
            if (Math.abs(snapX0 - sel[0]) > 0.5 || Math.abs(snapX1 - sel[1]) > 0.5) {
              brushG.call(brush.move, [snapX0, snapX1])
            }
            defs.select('.selection-clip-rect').attr('x', Math.min(snapX0, snapX1)).attr('width', Math.abs(snapX1 - snapX0))
            updateHandleGrips(snapX0, snapX1)
            emitBrushUpdate(xScaleLocal, [snapX0, snapX1])
          } else {
            updateHandleGrips(null, null)
            emitBrushUpdate(xScaleLocal, sel)
          }
        })
      })
      .on('end', (event) => {
        isBrushing = false
        if (syncingFromDomain) return
        const selection = event.selection
        const w = getWidth()
        const innerW = Math.max(0, w - margin.left - margin.right)
        const xScaleLocal = d3.scaleLinear().domain(extentX).range([0, innerW])
        if (selection != null && typeof selection[0] === 'number' && typeof selection[1] === 'number') {
          const snapped = snapSelectionToYearPixels(xScaleLocal, selection[0], selection[1])
          const snapX0 = snapped[0]
          const snapX1 = snapped[1]
          if (Math.abs(snapX0 - selection[0]) > 0.5 || Math.abs(snapX1 - selection[1]) > 0.5) {
            brushG.call(brush.move, [snapX0, snapX1])
          }
          defs.select('.selection-clip-rect').attr('x', Math.min(snapX0, snapX1)).attr('width', Math.abs(snapX1 - snapX0))
          const [minY, maxY] = snapPixelsToYears(xScaleLocal, selection[0], selection[1])
          lastSyncedDomain = [minY, maxY]
          yearMin.set(minY)
          yearMax.set(maxY)
          updateHandleGrips(snapX0, snapX1)
        }
      })

    brushG.call(brush)

    const handleSize = 14
    const gripGroup = g.append('g').attr('class', 'handle-grips').attr('pointer-events', 'none')
    gripGroup.append('g').attr('class', 'grip-w')
    gripGroup.append('g').attr('class', 'grip-e')
    ;['grip-w', 'grip-e'].forEach((cls) => {
      const grip = gripGroup.select(`.${cls}`)
      grip.append('line').attr('class', 'grip-line').attr('y1', 2).attr('y2', innerHeight - 2).attr('stroke-width', 1)
      grip.append('line').attr('class', 'grip-line').attr('y1', 2).attr('y2', innerHeight - 2).attr('stroke-width', 1)
    })
    gripGroup.select('.grip-w line').each(function (_, i) {
      d3.select(this).attr('x1', i === 0 ? 3 : 11).attr('x2', i === 0 ? 3 : 11)
    })
    gripGroup.select('.grip-e line').each(function (_, i) {
      d3.select(this).attr('x1', i === 0 ? 3 : 11).attr('x2', i === 0 ? 3 : 11)
    })

    // Play mode: vertical tick for current year in view (updated in $effect and resize)
    const playHeadG = g.append('g').attr('class', 'play-head').attr('pointer-events', 'none').attr('visibility', 'hidden')
    playHeadG.append('line').attr('class', 'play-head-line').attr('y1', 0).attr('y2', innerHeight)

    svg = svgSel
  }

  function updatePlayHead() {
    if (!svg) return
    const width = getWidth()
    const innerWidth = Math.max(0, width - margin.left - margin.right)
    const innerHeight = Math.max(0, height - margin.top - margin.bottom)
    const xScale = d3.scaleLinear().domain(extentX).range([0, innerWidth])
    const g = svg.select('g')
    const playHeadG = g.select('.play-head')
    if (playHeadG.empty()) return
    const p = $timelinePlay
    if (p?.active && p?.year != null) {
      const x = xScale(p.year)
      playHeadG.attr('transform', `translate(${x}, 0)`).attr('visibility', 'visible')
      playHeadG.select('.play-head-line').attr('y2', innerHeight)
    } else {
      playHeadG.attr('visibility', 'hidden')
    }
  }

  const handleSize = 14
  function updateHandleGrips(x0, x1) {
    if (!svg) return
    const gripGroup = svg.select('.handle-grips')
    if (gripGroup.empty()) return
    if (x0 == null || x1 == null) {
      gripGroup.attr('visibility', 'hidden')
      return
    }
    gripGroup.attr('visibility', 'visible')
    gripGroup.select('.grip-w').attr('transform', `translate(${Math.min(x0, x1) - handleSize / 2},0)`)
    gripGroup.select('.grip-e').attr('transform', `translate(${Math.max(x0, x1) - handleSize / 2},0)`)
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
    const width = getWidth()
    const innerWidth = Math.max(0, width - margin.left - margin.right)
    const xScale = d3.scaleLinear().domain(extentX).range([0, innerWidth])
    const brushG = svg.select('.brush')
    const defs = svg.select('defs')
    if (domain && domain[0] != null && domain[1] != null) {
      const minY = Math.max(MIN_YEAR, Math.min(domain[0], domain[1]))
      let maxY = Math.min(CURRENT_YEAR, Math.max(domain[0], domain[1]))
      // Single-year range: show one-year-wide selection so the brush highlight is visible (e.g. during play).
      if (minY === maxY) maxY = Math.min(CURRENT_YEAR, minY + 1)
      const sel = [
        Math.max(0, Math.min(innerWidth, xScale(minY))),
        Math.max(0, Math.min(innerWidth, xScale(maxY)))
      ]
      brushG.call(brush.move, sel)
      defs.select('.selection-clip-rect').attr('x', Math.min(sel[0], sel[1])).attr('width', Math.abs(sel[1] - sel[0]))
      updateHandleGrips(sel[0], sel[1])
    } else {
      brushG.call(brush.move, null)
      defs.select('.selection-clip-rect').attr('x', 0).attr('width', 0)
      updateHandleGrips(null, null)
    }
    setTimeout(() => { syncingFromDomain = false }, 0)
  }

  $effect(() => {
    if (!isBrushing && container && svg) {
      setBrushSelection(currentDomain)
    }
  })

  $effect(() => {
    $timelinePlay?.active
    $timelinePlay?.year
    updatePlayHead()
  })

  function resize() {
    if (!container || !svg) return
    const width = getWidth()
    const innerWidth = Math.max(0, width - margin.left - margin.right)
    const innerHeight = Math.max(0, height - margin.top - margin.bottom)
    const midY = innerHeight / 2
    const xScale = d3.scaleLinear().domain(extentX).range([0, innerWidth])

    svg.attr('width', width).attr('viewBox', [0, 0, width, height])
    const xAxisG = svg.select('.x-axis')
      .attr('transform', `translate(0,${midY})`)
    xAxisG.call(
      d3.axisBottom(xScale)
        .ticks(Math.min(10, CURRENT_YEAR - MIN_YEAR + 1))
        .tickSize(0)
        .tickSizeOuter(0)
        .tickFormat(d3.format('d'))
    )
    xAxisG.selectAll('.tick text').attr('y', -2)
    xAxisG.selectAll('.tick .tick-text-bg').remove()
    xAxisG.selectAll('.tick').each(function () {
      const text = d3.select(this).select('text')
      if (text.empty()) return
      const bbox = text.node().getBBox()
      d3.select(this).insert('rect', 'text')
        .attr('class', 'tick-text-bg')
        .attr('x', bbox.x - 1)
        .attr('y', bbox.y)
        .attr('width', bbox.width + 2)
        .attr('height', bbox.height)
    })
    brush.extent([
      [0, 0],
      [innerWidth, innerHeight]
    ])
    svg.select('.brush').call(brush)
    lastSyncedDomain = null
    setBrushSelection(currentDomain)
    updatePlayHead()
  }

  onMount(() => {
    initChart()
    resizeObserver = new ResizeObserver(() => resize())
    if (container) resizeObserver.observe(container)
  })

  onDestroy(() => {
    if (rafId != null) cancelAnimationFrame(rafId)
    if (playbackIntervalId != null) clearInterval(playbackIntervalId)
    playbackIntervalId = null
    isPlaying = false
    timelinePlay.set({ active: false, year: null, rangeStart: null, rangeEnd: null })
    resizeObserver?.disconnect()
    if (container && svg) svg.remove()
  })

  function setFullRange() {
    lastSyncedDomain = null
    yearMin.set(MIN_YEAR)
    yearMax.set(CURRENT_YEAR)
    setBrushSelection([MIN_YEAR, CURRENT_YEAR])
    timeRangeResetTrigger.update((n) => n + 1)
  }

  function setYearFromInput(which, e) {
    const v = parseInt(e.currentTarget?.value, 10)
    if (!Number.isFinite(v)) return
    if (which === 'min') yearMin.set(Math.max(MIN_YEAR, Math.min(v, yMax - MIN_SPAN + 1)))
    else yearMax.set(Math.min(CURRENT_YEAR, Math.max(v, yMin + MIN_SPAN - 1)))
  }

  function togglePlayback() {
    if (isPlaying) {
      if (playbackIntervalId != null) clearInterval(playbackIntervalId)
      playbackIntervalId = null
      isPlaying = false
      timelinePlay.set({ active: false, year: null, rangeStart: null, rangeEnd: null })
      return
    }
    // Play uses full timeline so all data is visible (cumulative, no brush filter)
    const start = MIN_YEAR
    const end = CURRENT_YEAR
    isPlaying = true
    timelinePlay.set({ active: true, year: start, rangeStart: start, rangeEnd: end })
    let current = start
    playbackIntervalId = setInterval(() => {
      current += 1
      if (current > end) {
        if (playbackIntervalId != null) clearInterval(playbackIntervalId)
        playbackIntervalId = null
        isPlaying = false
        timelinePlay.set({ active: false, year: null, rangeStart: null, rangeEnd: null })
        return
      }
      timelinePlay.update((p) => ({ ...p, year: current }))
    }, playbackSpeedMs)
  }
</script>

<div class="timeline-brush-wrap">
  <div class="brush-label">
    <span class="brush-title">Seasons</span>
    <label class="brush-input-wrap">
      <input
        type="number"
        min={MIN_YEAR}
        max={CURRENT_YEAR}
        value={yMin}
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
        value={yMax}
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
      title={isPlaying ? 'Pause playback' : 'Play through full timeline (cumulative)'}
      aria-label={isPlaying ? 'Pause' : 'Play'}
    >
      {#if isPlaying}
        <span class="playback-icon icon-player-pause" aria-hidden="true"></span> Pause
      {:else}
        <span class="playback-icon icon-player-play" aria-hidden="true"></span> Play
      {/if}
    </button>
  </div>
  <div class="brush-container" bind:this={container} role="group" aria-label="Seasons brush"></div>
</div>

<style>
  .timeline-brush-wrap {
    padding: 0.6rem 1rem;
    background: var(--panel);
    border-top: 1px solid var(--border);
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .brush-label {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.75rem;
    font-family: var(--font-mono);
    font-size: 0.6rem;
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
    font-size: 0.55rem;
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
    font-size: 0.6rem;
    text-align: right;
  }
  .brush-input:focus {
    outline: none;
    border-color: var(--accent);
  }

  .brush-container {
    width: 100%;
    overflow: visible;
  }

  .brush-container :global(.brush-svg) {
    display: block;
    border-radius: 2px;
    overflow: visible;
  }

  .brush-container :global(.overview-bg) {
    fill: var(--bg2);
  }

  .brush-container :global(.x-axis path) {
    stroke: var(--border);
  }
  .brush-container :global(.x-axis .tick-text-bg) {
    fill: var(--bg2);
  }
  .brush-container :global(.x-axis .tick text) {
    fill: var(--muted);
    font-size: 9px;
    font-family: var(--font-mono);
  }

  .brush-container :global(.brush .selection) {
    fill: url(#brush-selection-texture);
    stroke: var(--border);
    stroke-width: 1;
  }

  .brush-container :global(.brush .handle) {
    fill: var(--panel);
    stroke: var(--accent);
    stroke-width: 1;
  }

  .brush-container :global(.play-head-line) {
    stroke: var(--accent);
    stroke-width: 2;
    opacity: 0.95;
  }

  .brush-container :global(.handle-grips .grip-line) {
    stroke: var(--accent);
  }

  @media (max-width: 768px) {
    .timeline-brush-wrap {
      padding: 0.5rem 0.75rem;
    }

    .brush-label {
      gap: 0.5rem;
    }

    .brush-reset,
    .brush-playback {
      min-height: 44px;
      padding: 0.5rem 0.75rem;
      font-size: 0.6rem;
    }

    .brush-input-wrap {
      min-height: 44px;
    }

    .brush-input {
      min-height: 44px;
      padding: 0.4rem 0.5rem;
      font-size: 0.65rem;
    }
  }
</style>

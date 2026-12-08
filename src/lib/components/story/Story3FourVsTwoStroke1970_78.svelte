<script>
  import * as d3 from 'd3'
  import { getFourStrokeVsTwoStrokeWins1970_1978 } from '../../../data/torchStoryData.js'
  import { showTooltip, hideTooltip } from '../../stores/ui.js'

  let { chartAriaLabelledby } = $props()

  const data = $derived(getFourStrokeVsTwoStrokeWins1970_1978())
  const TWO_STROKE_COLOR = '#E63946'
  /** The season the lines cross; the note names the move the story ties to it. */
  const ANNOTATION = { year: 1974, note: 'Agostini joins Yamaha' }
  let containerEl = $state(null)
  let svgEl = $state(null)
  const MARGIN = { top: 20, right: 20, bottom: 32, left: 52 }
  const Y_AXIS_TITLE = 'Wins'

  let width = $state(520)
  let height = $state(200)
  let selectedKey = $state('Two-stroke')
  let hoveredKey = $state(null)
  const activeKey = $derived(hoveredKey ?? selectedKey)

  $effect(() => {
    if (!svgEl || !data.length) return
    const innerWidth = width - MARGIN.left - MARGIN.right
    const innerHeight = height - MARGIN.top - MARGIN.bottom
    const maxY = Math.max(1, ...data.flatMap((d) => [d.fourStroke, d.twoStroke]))
    const xScale = d3.scaleLinear().domain(d3.extent(data, (d) => d.year)).range([0, innerWidth])
    const yScale = d3.scaleLinear().domain([0, maxY]).range([innerHeight, 0])

    // Straight segments through each season's value, so the hover markers sit on the data
    // (a step-after curve gave the last season, 1978, no visible step).
    const line4 = d3.line().x((d) => xScale(d.year)).y((d) => yScale(d.fourStroke))
    const line2 = d3.line().x((d) => xScale(d.year)).y((d) => yScale(d.twoStroke))
    const opacityFor = (key) => (!activeKey || activeKey === key ? 1 : 0.35)

    const svg = d3.select(svgEl)
    svg.attr('width', width).attr('height', height)
    let g = svg.select('g.chart-inner')
    if (g.empty()) g = svg.append('g').attr('class', 'chart-inner')
    g.attr('transform', `translate(${MARGIN.left},${MARGIN.top})`)

    // Hover guide sits under the lines.
    let guide = g.select('line.hover-guide')
    if (guide.empty()) guide = g.append('line').attr('class', 'hover-guide')
    guide.attr('y1', 0).attr('y2', innerHeight).attr('visibility', 'hidden')

    g.selectAll('path.line-4').data([data]).join('path').attr('class', 'line-4').attr('fill', 'none').attr('stroke-width', 3).attr('stroke-linecap', 'round').attr('stroke-linejoin', 'round').attr('d', line4).attr('opacity', opacityFor('Four-stroke'))
    g.selectAll('path.line-2').data([data]).join('path').attr('class', 'line-2').attr('fill', 'none').attr('stroke', TWO_STROKE_COLOR).attr('stroke-width', 3).attr('stroke-linecap', 'round').attr('stroke-linejoin', 'round').attr('d', line2).attr('opacity', opacityFor('Two-stroke'))

    const DOT_R = 3
    const DOT_R_HOVER = 5
    g.selectAll('circle.dot-4').data(data).join('circle').attr('class', 'dot-4').attr('cx', (d) => xScale(d.year)).attr('cy', (d) => yScale(d.fourStroke)).attr('r', DOT_R).attr('opacity', opacityFor('Four-stroke'))
    g.selectAll('circle.dot-2').data(data).join('circle').attr('class', 'dot-2').attr('fill', TWO_STROKE_COLOR).attr('cx', (d) => xScale(d.year)).attr('cy', (d) => yScale(d.twoStroke)).attr('r', DOT_R).attr('opacity', opacityFor('Two-stroke'))

    // One hover surface over the whole plot: the nearest season wins, so every year is reachable.
    const nearest = (mx) => {
      const y = Math.round(xScale.invert(mx))
      return data.find((d) => d.year === y) ?? (y < data[0].year ? data[0] : data[data.length - 1])
    }
    const clearHover = () => {
      guide.attr('visibility', 'hidden')
      g.selectAll('circle.dot-4, circle.dot-2').attr('r', DOT_R)
      hideTooltip()
    }
    const onMove = (event) => {
      const [mx] = d3.pointer(event, g.node())
      const d = nearest(mx)
      if (!d) return
      const x = xScale(d.year)
      guide.attr('x1', x).attr('x2', x).attr('visibility', 'visible')
      g.selectAll('circle.dot-4, circle.dot-2').attr('r', (p) => (p.year === d.year ? DOT_R_HOVER : DOT_R))
      const total = d.fourStroke + d.twoStroke
      const share = total ? Math.round((d.twoStroke / total) * 100) : 0
      const box = svgEl.getBoundingClientRect()
      showTooltip(
        `<strong>${d.year}</strong><br/>Four-stroke: ${d.fourStroke} win${d.fourStroke === 1 ? '' : 's'}<br/>Two-stroke: ${d.twoStroke} win${d.twoStroke === 1 ? '' : 's'}<br/>Two-stroke share: ${share}%`,
        event,
        { anchorX: box.left + MARGIN.left + x, anchorY: event.clientY }
      )
    }
    // 1974 crossover note: label at the top of the plot, leader line down to the crossing.
    let annG = g.select('g.annotation')
    if (annG.empty()) annG = g.append('g').attr('class', 'annotation')
    annG.selectAll('*').remove()
    const ann = data.find((d) => d.year === ANNOTATION.year)
    if (ann) {
      const ax = xScale(ann.year)
      const ay = yScale(Math.max(ann.fourStroke, ann.twoStroke))
      const compact = innerWidth / Math.max(1, data.length - 1) < 50
      annG.append('text').attr('class', 'ann-head').attr('x', ax).attr('y', 8).attr('text-anchor', 'middle').text(`${ann.year} · ${ann.fourStroke}–${ann.twoStroke}`)
      if (!compact) annG.append('text').attr('class', 'ann-note').attr('x', ax).attr('y', 20).attr('text-anchor', 'middle').text(ANNOTATION.note)
      annG.append('line').attr('class', 'ann-leader').attr('x1', ax).attr('x2', ax).attr('y1', compact ? 14 : 26).attr('y2', ay - 7)
    }

    let hit = g.select('rect.hit-area')
    if (hit.empty()) hit = g.append('rect').attr('class', 'hit-area')
    hit
      .attr('x', -8)
      .attr('y', 0)
      .attr('width', innerWidth + 16)
      .attr('height', innerHeight)
      .attr('fill', 'transparent')
      .style('cursor', 'crosshair')
      .on('pointermove', onMove)
      .on('pointerdown', onMove)
      .on('pointerleave', clearHover)
    hit.raise()

    let axisX = g.select('g.axis-x')
    if (axisX.empty()) axisX = g.append('g').attr('class', 'axis-x')
    axisX.attr('transform', `translate(0,${innerHeight})`).call(d3.axisBottom(xScale).ticks(8).tickFormat(d3.format('d')))
    axisX.selectAll('text').attr('font-size', '10px').attr('font-family', 'var(--font-mono)')

    let axisY = g.select('g.axis-y')
    if (axisY.empty()) axisY = g.append('g').attr('class', 'axis-y')
    axisY.call(d3.axisLeft(yScale).ticks(5))
    axisY.selectAll('text').attr('font-size', '10px').attr('font-family', 'var(--font-mono)')

    let yTitle = g.select('text.y-axis-title')
    if (yTitle.empty()) yTitle = g.append('text').attr('class', 'y-axis-title')
    yTitle.attr('transform', `translate(-28,${innerHeight / 2}) rotate(-90)`).attr('text-anchor', 'middle').text(Y_AXIS_TITLE)
  })

  $effect(() => {
    if (!containerEl) return
    const updateWidth = () => (width = containerEl?.clientWidth ?? 520)
    updateWidth()
    const ro = new ResizeObserver(updateWidth)
    ro.observe(containerEl)
    return () => ro.disconnect()
  })
</script>

<div class="chart-wrap" bind:this={containerEl}>
  {#if data.length}
    <svg bind:this={svgEl} class="torch-chart" role="img" aria-labelledby={chartAriaLabelledby}></svg>
    <div class="legend" role="group" aria-label="Filter by engine type">
      <span class="legend-hint">Click to filter</span>
      <button
        type="button"
        class="legend-item"
        class:selected={activeKey === 'Four-stroke'}
        class:dimmed={activeKey !== null && activeKey !== 'Four-stroke'}
        aria-pressed={activeKey === 'Four-stroke'}
        onmouseenter={() => (hoveredKey = 'Four-stroke')}
        onmouseleave={() => (hoveredKey = null)}
        onclick={() => (selectedKey = selectedKey === 'Four-stroke' ? null : 'Four-stroke')}
      >
        <span class="legend-swatch line" aria-hidden="true"></span> Four-stroke
      </button>
      <button
        type="button"
        class="legend-item"
        class:selected={activeKey === 'Two-stroke'}
        class:dimmed={activeKey !== null && activeKey !== 'Two-stroke'}
        aria-pressed={activeKey === 'Two-stroke'}
        onmouseenter={() => (hoveredKey = 'Two-stroke')}
        onmouseleave={() => (hoveredKey = null)}
        onclick={() => (selectedKey = selectedKey === 'Two-stroke' ? null : 'Two-stroke')}
      >
        <span class="legend-swatch" style="background-color: {TWO_STROKE_COLOR}" aria-hidden="true"></span> Two-stroke
      </button>
    </div>
  {:else}
    <p class="no-data">No data for 1970–1978.</p>
  {/if}
</div>

<style>
  .chart-wrap { width: 100%; margin-top: 0.5rem; }
  .torch-chart :global(.domain),
  .torch-chart :global(.tick line) { stroke: var(--muted); }
  .torch-chart :global(.tick text) { fill: var(--muted); }
  .torch-chart :global(.y-axis-title) { fill: var(--muted); font-size: 10px; font-family: var(--font-mono); }
  .torch-chart :global(.line-4) { stroke: var(--muted); }
  .torch-chart :global(.dot-4) { fill: var(--muted); }
  .torch-chart :global(.hover-guide) { stroke: var(--muted2); stroke-width: 1; stroke-dasharray: 2 3; pointer-events: none; }
  .torch-chart :global(circle) { pointer-events: none; }
  .torch-chart :global(.annotation) { pointer-events: none; }
  .torch-chart :global(.ann-head) { fill: var(--text); font-size: 9px; font-family: var(--font-mono); }
  .torch-chart :global(.ann-note) { fill: var(--muted2); font-size: 9px; font-family: var(--font-mono); }
  .torch-chart :global(.ann-leader) { stroke: var(--muted2); stroke-width: 1; }
  .legend { display: flex; align-items: center; gap: 0rem; margin-top: 0; font-size: 0.55rem; color: var(--muted2); font-family: var(--font-mono); flex-wrap: wrap; }
  .legend-hint { font-size: 0.5rem; color: var(--muted); margin-right: 0.5rem; }
  .legend-item { display: inline-flex; min-height: 24px; align-items: center; gap: 0.35rem; background: none; border: 1px solid transparent; border-radius: 2px; padding: 0.2rem 0.4rem; cursor: pointer; color: inherit; font: inherit; }
  .legend-item:hover { border-color: var(--muted); }
  .legend-item.selected { border-color: var(--muted2); opacity: 1; }
  .legend-item.dimmed { opacity: 0.55; } /* keeps the label above 4.5:1 on the page background */
  .legend-swatch { display: inline-block; width: 10px; height: 10px; border-radius: 1px; flex-shrink: 0; }
  .legend-swatch.line { background: none !important; border: 2px solid var(--muted); }
  .no-data { font-size: 0.75rem; color: var(--muted); padding: 0.5rem 0; }
</style>

<script>
  import * as d3 from 'd3'
  import { getFourStrokeVsTwoStrokeWins1970_1978 } from '../../../data/torchStoryData.js'
  import { showTooltip, hideTooltip } from '../../stores/ui.js'

  let { chartAriaLabelledby } = $props()

  const data = $derived(getFourStrokeVsTwoStrokeWins1970_1978())
  const TWO_STROKE_COLOR = '#E63946'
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

    const line4 = d3.line().x((d) => xScale(d.year)).y((d) => yScale(d.fourStroke)).curve(d3.curveStepAfter)
    const line2 = d3.line().x((d) => xScale(d.year)).y((d) => yScale(d.twoStroke)).curve(d3.curveStepAfter)

    const svg = d3.select(svgEl)
    svg.attr('width', width).attr('height', height)
    let g = svg.select('g.chart-inner')
    if (g.empty()) g = svg.append('g').attr('class', 'chart-inner')
    g.attr('transform', `translate(${MARGIN.left},${MARGIN.top})`)

    g.selectAll('path.line-4').data([data]).join('path').attr('class', 'line-4').attr('fill', 'none').attr('stroke-width', 3).attr('stroke-linecap', 'round').attr('stroke-linejoin', 'round').attr('d', line4).attr('opacity', () => (!activeKey ? 1 : activeKey === 'Four-stroke' ? 1 : 0.35))
    g.selectAll('path.line-2').data([data]).join('path').attr('class', 'line-2').attr('fill', 'none').attr('stroke', TWO_STROKE_COLOR).attr('stroke-width', 3).attr('stroke-linecap', 'round').attr('stroke-linejoin', 'round').attr('d', line2).attr('opacity', () => (!activeKey ? 1 : activeKey === 'Two-stroke' ? 1 : 0.35))

    g.selectAll('rect.hit').data(data).join('rect').attr('class', 'hit').attr('x', (d) => xScale(d.year) - 4).attr('y', 0).attr('width', 8).attr('height', innerHeight).attr('fill', 'transparent').on('mouseenter', (event, d) => {
      showTooltip(`<strong>${d.year}</strong><br/>Four-stroke: ${d.fourStroke} wins<br/>Two-stroke: ${d.twoStroke} wins`, event)
    }).on('mouseleave', hideTooltip)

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
  .legend { display: flex; align-items: center; gap: 0rem; margin-top: 0; font-size: 0.55rem; color: var(--muted2); font-family: var(--font-mono); flex-wrap: wrap; }
  .legend-hint { font-size: 0.5rem; color: var(--muted); margin-right: 0.5rem; }
  .legend-item { display: inline-flex; align-items: center; gap: 0.35rem; background: none; border: 1px solid transparent; border-radius: 2px; padding: 0.2rem 0.4rem; cursor: pointer; color: inherit; font: inherit; }
  .legend-item:hover { border-color: var(--muted); }
  .legend-item.selected { border-color: var(--muted2); opacity: 1; }
  .legend-item.dimmed { opacity: 0.4; }
  .legend-swatch { display: inline-block; width: 10px; height: 10px; border-radius: 1px; flex-shrink: 0; }
  .legend-swatch.line { background: none !important; border: 2px solid var(--muted); }
  .no-data { font-size: 0.75rem; color: var(--muted); padding: 0.5rem 0; }
</style>

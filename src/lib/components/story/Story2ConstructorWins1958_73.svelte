<script>
  import * as d3 from 'd3'
  import { getAllConstructorWinsPerSeason1958_1973 } from '../../../data/torchStoryData.js'
  import { getNationalityColor } from '../../../data/torchStoryData.js'
  import { showTooltip, hideTooltip } from '../../stores/ui.js'
  import { ensureBarTextures } from '../../storyChartTextures.js'

  let { chartAriaLabelledby } = $props()

  const DISPLAY_KEYS = ['MV Agusta', 'Honda', 'Others']
  const { data: rawData, constructorNames: rawConstructorNames } = $derived(getAllConstructorWinsPerSeason1958_1973())
  const data = $derived(
    rawData.map((row) => {
      const r = { year: row.year }
      const othersSum = rawConstructorNames
        .filter((n) => n !== 'MV Agusta' && n !== 'Honda')
        .reduce((sum, n) => sum + (row[n] || 0), 0)
      r['MV Agusta'] = row['MV Agusta'] || 0
      r['Honda'] = row['Honda'] || 0
      r['Others'] = othersSum
      return r
    })
  )
  const constructorNames = $derived(DISPLAY_KEYS)
  const colors = $derived(constructorNames.map((n) => getNationalityColor(n)))
  let containerEl = $state(null)
  let svgEl = $state(null)
  const MARGIN = { top: 20, right: 20, bottom: 32, left: 52 }
  const Y_AXIS_TITLE = 'Wins'

  let width = $state(520)
  let height = $state(220)
  let selectedKey = $state('MV Agusta')
  let hoveredKey = $state(null)
  const activeKey = $derived(hoveredKey ?? selectedKey)

  $effect(() => {
    if (!svgEl || !data.length || !constructorNames.length) return
    ensureBarTextures(svgEl, 's2-constructors', constructorNames.length, colors, true)
    const innerWidth = width - MARGIN.left - MARGIN.right
    const innerHeight = height - MARGIN.top - MARGIN.bottom
    const stack = d3.stack().keys(constructorNames).order(d3.stackOrderNone).offset(d3.stackOffsetNone)
    const stacked = stack(data.map((d) => ({ ...d })))
    const maxY = d3.max(stacked, (s) => d3.max(s, (d) => d[1])) || 1
    const barGapPx = 2
    const segmentGapPx = 2
    const xScale = d3.scaleBand().domain(data.map((d) => String(d.year))).range([0, innerWidth]).paddingInner(Math.min(0.99, (barGapPx * data.length) / innerWidth)).paddingOuter(0.05)
    const yScale = d3.scaleLinear().domain([0, maxY]).range([innerHeight, 0])

    const svg = d3.select(svgEl)
    svg.attr('width', width).attr('height', height)
    let g = svg.select('g.chart-inner')
    if (g.empty()) g = svg.append('g').attr('class', 'chart-inner')
    g.attr('transform', `translate(${MARGIN.left},${MARGIN.top})`)

    const keyIndex = (k) => constructorNames.indexOf(k)
    const keys = constructorNames
    g.selectAll('g.bar-group').data(stacked, (d) => d.key).join('g').attr('class', 'bar-group').selectAll('rect').data((d) => d).join('rect')
      .attr('x', (d) => xScale(String(d.data.year)))
      .attr('y', (d, i, nodes) => {
        const ki = keyIndex(d3.select(nodes[i].parentNode).datum().key)
        const half = segmentGapPx / 2
        if (ki === 0) return yScale(d[1])
        return yScale(d[1]) + half
      })
      .attr('width', xScale.bandwidth())
      .attr('height', (d, i, nodes) => {
        const ki = keyIndex(d3.select(nodes[i].parentNode).datum().key)
        const pixelHeight = yScale(d[0]) - yScale(d[1])
        const half = segmentGapPx / 2
        if (ki === 0) return Math.max(0, pixelHeight - half)
        if (ki === keys.length - 1) return Math.max(0, pixelHeight - half)
        return Math.max(0, pixelHeight - segmentGapPx)
      })
      .attr('fill', (d, i, nodes) => `url(#story-s2-constructors-${keyIndex(d3.select(nodes[i].parentNode).datum().key)})`)
      .attr('rx', 1)
      .on('mouseenter', function (event, d) {
        const key = d3.select(this.parentNode).datum().key
        const v = d[1] - d[0]
        if (v > 0) showTooltip(`<strong>${d.data.year}</strong><br/>${key}: ${v} win${v !== 1 ? 's' : ''}`, event)
      })
      .on('mouseleave', hideTooltip)
    g.selectAll('g.bar-group').attr('opacity', (d) => (!activeKey ? 1 : d.key === activeKey ? 1 : 0.35))

    let axisX = g.select('g.axis-x')
    if (axisX.empty()) axisX = g.append('g').attr('class', 'axis-x')
    axisX.attr('transform', `translate(0,${innerHeight})`).call(d3.axisBottom(xScale).tickValues(xScale.domain().filter((_, i) => i % 2 === 0)).tickFormat((d) => d))
    axisX.selectAll('text').attr('font-size', '9px').attr('font-family', 'var(--font-mono)')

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
  {#if data.length && constructorNames.length}
    <svg bind:this={svgEl} class="torch-chart" role="img" aria-labelledby={chartAriaLabelledby}></svg>
    <div class="legend" role="group" aria-label="Filter by constructor">
      <span class="legend-hint">Click to filter</span>
      {#each constructorNames as name, i}
        <button
          type="button"
          class="legend-item"
          class:selected={activeKey === name}
          class:dimmed={activeKey !== null && activeKey !== name}
          aria-pressed={activeKey === name}
          onmouseenter={() => (hoveredKey = name)}
          onmouseleave={() => (hoveredKey = null)}
          onclick={() => (selectedKey = selectedKey === name ? null : name)}
        >
          <span class="legend-swatch" style="background-color: {colors[i]}" aria-hidden="true"></span> {name}
        </button>
      {/each}
    </div>
  {:else}
    <p class="no-data">No data for 1958–1973.</p>
  {/if}
</div>

<style>
  .chart-wrap { width: 100%; margin-top: 0.5rem; }
  .torch-chart :global(.domain),
  .torch-chart :global(.tick line) { stroke: var(--muted); }
  .torch-chart :global(.tick text) { fill: var(--muted); }
  .torch-chart :global(.y-axis-title) { fill: var(--muted); font-size: 10px; font-family: var(--font-mono); }
  .legend { display: flex; align-items: center; gap: 0rem; margin-top: 0; font-size: 0.55rem; color: var(--muted2); font-family: var(--font-mono); flex-wrap: wrap; }
  .legend-hint { font-size: 0.5rem; color: var(--muted); margin-right: 0.5rem; }
  .legend-item { display: inline-flex; align-items: center; gap: 0.35rem; background: none; border: 1px solid transparent; border-radius: 2px; padding: 0.2rem 0.4rem; cursor: pointer; color: inherit; font: inherit; }
  .legend-item:hover { border-color: var(--muted); }
  .legend-item.selected { border-color: var(--muted2); opacity: 1; }
  .legend-item.dimmed { opacity: 0.4; }
  .legend-swatch { display: inline-block; width: 8px; height: 8px; border-radius: 1px; flex-shrink: 0; }
  .no-data { font-size: 0.75rem; color: var(--muted); padding: 0.5rem 0; }
</style>

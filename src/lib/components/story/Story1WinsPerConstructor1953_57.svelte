<script>
  import * as d3 from 'd3'
  import { getConstructorWinsPerSeason1953_1957 } from '../../../data/torchStoryData.js'
  import { showTooltip, hideTooltip } from '../../stores/ui.js'
  import { ensureBarTextures } from '../../storyChartTextures.js'
  import { brandColor } from '../../../data/constructorColors.js'
  import { drawBarAnnotation, ANNOTATION_MARGIN_TOP } from '../../storyAnnotations.js'

  let { chartAriaLabelledby } = $props()

  const raw = $derived(getConstructorWinsPerSeason1953_1957())
  const names = $derived(
    raw.length ? Array.from(new Set(raw.flatMap((r) => Object.keys(r.constructors || {})))).sort() : []
  )
  const data = $derived(
    raw.map((row) => {
      const r = { year: row.year }
      names.forEach((n) => (r[n] = row.constructors[n] || 0))
      return r
    })
  )
  const colors = $derived(names.map((n) => brandColor(n)))
  /** Gilera's last title season, before it and Moto Guzzi left Grand Prix racing. */
  const ANNOTATION = { year: 1957, key: 'Gilera', note: 'then Gilera and Guzzi quit' }
  let containerEl = $state(null)
  let svgEl = $state(null)
  const MARGIN = { top: ANNOTATION_MARGIN_TOP, right: 20, bottom: 32, left: 52 }
  const Y_AXIS_TITLE = 'Wins'
  const barGapPx = 2
  const segmentGapPx = 4

  let width = $state(520)
  let height = $state(244)
  let selectedKey = $state('Gilera')
  let hoveredKey = $state(null)
  const activeKey = $derived(hoveredKey ?? selectedKey)

  $effect(() => {
    if (!svgEl || !data.length || !names.length) return
    ensureBarTextures(svgEl, 's1-constructor', names.length, colors, true)
    const innerWidth = width - MARGIN.left - MARGIN.right
    const innerHeight = height - MARGIN.top - MARGIN.bottom
    const stack = d3.stack().keys(names).order(d3.stackOrderNone).offset(d3.stackOffsetNone)
    const stacked = stack(data.map((d) => ({ ...d })))
    const maxY = d3.max(stacked, (s) => d3.max(s, (d) => d[1])) || 1
    const xScale = d3.scaleBand().domain(data.map((d) => String(d.year))).range([0, innerWidth]).paddingInner(Math.min(0.99, (barGapPx * data.length) / innerWidth)).paddingOuter(0.1)
    const yScale = d3.scaleLinear().domain([0, maxY]).range([innerHeight, 0])
    const keyIndex = (k) => names.indexOf(k)
    const keys = names

    const svg = d3.select(svgEl)
    svg.attr('width', width).attr('height', height)
    let g = svg.select('g.chart-inner')
    if (g.empty()) g = svg.append('g').attr('class', 'chart-inner')
    g.attr('transform', `translate(${MARGIN.left},${MARGIN.top})`)

    const bars = g.selectAll('g.bar-group').data(stacked, (d) => d.key)
    const enter = bars.enter().append('g').attr('class', 'bar-group')
    bars.exit().remove()
    const merge = enter.merge(bars)
    merge.selectAll('rect').data((d) => d).join('rect')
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
      .attr('fill', (d, i, nodes) => `url(#story-s1-constructor-${keyIndex(d3.select(nodes[i].parentNode).datum().key)})`)
      .attr('rx', 1)
      .on('mouseenter', function (event, d) {
        const key = d3.select(this.parentNode).datum().key
        const v = d[1] - d[0]
        if (v > 0) showTooltip(`<strong>${d.data.year}</strong><br/>${key}: ${v} win${v !== 1 ? 's' : ''}`, event)
      })
      .on('mouseleave', hideTooltip)
    merge.attr('opacity', (d) => (!activeKey ? 1 : d.key === activeKey ? 1 : 0.35))

    const annRow = data.find((r) => r.year === ANNOTATION.year)
    const annTotal = annRow ? keys.reduce((s, k) => s + (annRow[k] || 0), 0) : 0
    drawBarAnnotation(g, annRow ? {
      x: (xScale(String(annRow.year)) ?? 0) + xScale.bandwidth() / 2,
      yEnd: yScale(annTotal) - 3,
      head: `${annRow.year} · ${ANNOTATION.key} ${annRow[ANNOTATION.key]} of ${annTotal}`,
      note: ANNOTATION.note,
      innerWidth,
      compact: innerWidth < 260,
    } : null)

    let axisX = g.select('g.axis-x')
    if (axisX.empty()) axisX = g.append('g').attr('class', 'axis-x')
    axisX.attr('transform', `translate(0,${innerHeight})`).call(d3.axisBottom(xScale).tickFormat((d) => d))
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
  {#if data.length && names.length}
    <svg bind:this={svgEl} class="torch-chart" role="img" aria-labelledby={chartAriaLabelledby}></svg>
    <div class="legend" role="group" aria-label="Filter by constructor">
      <span class="legend-hint">Click to filter</span>
      {#each names as name, i}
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
    <p class="no-data">No data for 1953–1957.</p>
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
  .legend-item { display: inline-flex; min-height: 24px; align-items: center; gap: 0.35rem; background: none; border: 1px solid transparent; border-radius: 2px; padding: 0.2rem 0.4rem; cursor: pointer; color: inherit; font: inherit; }
  .legend-item:hover { border-color: var(--muted); }
  .legend-item.selected { border-color: var(--muted2); opacity: 1; }
  .legend-item.dimmed { opacity: 0.55; } /* keeps the label above 4.5:1 on the page background */
  .legend-swatch { display: inline-block; width: 10px; height: 10px; border-radius: 1px; flex-shrink: 0; }
  .no-data { font-size: 0.75rem; color: var(--muted); padding: 0.5rem 0; }
</style>

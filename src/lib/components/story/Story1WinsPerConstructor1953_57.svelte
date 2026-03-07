<script>
  import * as d3 from 'd3'
  import { getConstructorWinsPerSeason1953_1957 } from '../../../data/torchStoryData.js'
  import { showTooltip, hideTooltip } from '../../stores/ui.js'
  import { ensureBarTextures } from '../../storyChartTextures.js'

  const raw = $derived(getConstructorWinsPerSeason1953_1957())
  const names = $derived(
    raw.length ? Array.from(new Set(raw.flatMap((r) => Object.keys(r.constructors || {})))).sort() : []
  )
  const colors = $derived(
    ['#C41E3A', '#1A5FB4', '#D4A017', 'rgba(255,255,255,0.55)'].slice(0, Math.max(names.length, 1))
  )
  let containerEl = $state(null)
  let svgEl = $state(null)
  const MARGIN = { top: 20, right: 20, bottom: 32, left: 58 }
  const Y_AXIS_TITLE = 'Wins'
  const GAP = 2

  let width = $state(520)
  let height = $state(200)
  let selectedKey = $state(null)
  let hoveredKey = $state(null)
  const activeKey = $derived(hoveredKey ?? selectedKey)

  $effect(() => {
    if (!svgEl || !raw.length || !names.length) return
    ensureBarTextures(svgEl, 's1-constructor', names.length, colors, true)
    const innerWidth = width - MARGIN.left - MARGIN.right
    const innerHeight = height - MARGIN.top - MARGIN.bottom
    const xScale = d3.scaleBand().domain(raw.map((d) => String(d.year))).range([0, innerWidth]).paddingInner(0.35).paddingOuter(0.1)
    const maxWins = Math.max(1, ...raw.flatMap((d) => Object.values(d.constructors || {})))
    const yScale = d3.scaleLinear().domain([0, maxWins]).range([innerHeight, 0])
    const barWidth = (xScale.bandwidth() - GAP * (names.length - 1)) / names.length

    const flat = raw.flatMap((row) =>
      names.map((name, i) => ({
        year: row.year,
        name,
        value: row.constructors[name] || 0,
        x: xScale(String(row.year)) + i * (barWidth + GAP),
        color: colors[i % colors.length],
      }))
    )

    const svg = d3.select(svgEl)
    svg.attr('width', width).attr('height', height)
    let g = svg.select('g.chart-inner')
    if (g.empty()) g = svg.append('g').attr('class', 'chart-inner')
    g.attr('transform', `translate(${MARGIN.left},${MARGIN.top})`)

    g.selectAll('rect.gb').data(flat.filter((d) => d.value > 0), (d) => `${d.year}-${d.name}`)
      .join('rect')
      .attr('class', 'gb')
      .attr('x', (d) => d.x)
      .attr('y', (d) => yScale(d.value))
      .attr('width', barWidth)
      .attr('height', (d) => innerHeight - yScale(d.value))
      .attr('fill', (d) => `url(#story-s1-constructor-${names.indexOf(d.name)})`)
      .attr('rx', 1)
      .on('mouseenter', (event, d) => showTooltip(`<strong>${d.year}</strong><br/>${d.name}: ${d.value} win${d.value !== 1 ? 's' : ''}`, event))
      .on('mouseleave', hideTooltip)
    g.selectAll('rect.gb').attr('opacity', (d) => (!activeKey ? 1 : d.name === activeKey ? 1 : 0.35))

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
    yTitle.attr('transform', `translate(-32,${innerHeight / 2}) rotate(-90)`).attr('text-anchor', 'middle').text(Y_AXIS_TITLE)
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
  {#if raw.length && names.length}
    <svg bind:this={svgEl} class="torch-chart"></svg>
    <div class="legend">
      {#each names as name, i}
        <button
          type="button"
          class="legend-item"
          class:selected={activeKey === name}
          class:dimmed={activeKey !== null && activeKey !== name}
          onmouseenter={() => (hoveredKey = name)}
          onmouseleave={() => (hoveredKey = null)}
          onclick={() => (selectedKey = selectedKey === name ? null : name)}
        >
          <span class="legend-swatch" style="background:{colors[i % colors.length]}"></span> {name}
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
  .legend { display: flex; gap: 1rem; margin-top: 0.5rem; font-size: 0.6rem; color: var(--muted2); font-family: var(--font-mono); flex-wrap: wrap; }
  .legend-item { display: inline-flex; align-items: center; gap: 0.35rem; background: none; border: 1px solid transparent; border-radius: 2px; padding: 0.2rem 0.4rem; cursor: pointer; color: inherit; font: inherit; }
  .legend-item:hover { border-color: var(--muted); }
  .legend-item.selected { border-color: var(--muted2); opacity: 1; }
  .legend-item.dimmed { opacity: 0.4; }
  .legend-swatch { display: inline-block; width: 10px; height: 10px; border-radius: 1px; flex-shrink: 0; }
  .no-data { font-size: 0.75rem; color: var(--muted); padding: 0.5rem 0; }
</style>

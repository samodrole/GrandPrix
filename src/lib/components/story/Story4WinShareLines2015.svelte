<script>
  /**
   * Share of each season's race wins, 2015 to the latest season, for the four makers that won
   * the constructors' title in that span. Lines (not stacked bars) so each maker's rise or fall
   * reads against the same baseline; a ringed dot marks the season's champion.
   */
  import * as d3 from 'd3'
  import { getConstructorWinsSharePerSeason2015 } from '../../../data/torchStoryData.js'
  import { brandColor } from '../../../data/constructorColors.js'
  import { showTooltip, hideTooltip } from '../../stores/ui.js'

  let { chartAriaLabelledby } = $props()

  const data = getConstructorWinsSharePerSeason2015()
  const SERIES = ['Ducati', 'Honda', 'Yamaha', 'Aprilia']
  const colors = SERIES.map((n) => brandColor(n))
  const firstYear = data[0]?.year
  const lastYear = data.at(-1)?.year

  let containerEl = $state(null)
  let svgEl = $state(null)
  const MARGIN = { top: 16, right: 62, bottom: 32, left: 52 }
  const Y_AXIS_TITLE = 'Share of wins'
  let width = $state(520)
  const height = 260
  let selectedKey = $state(null)
  let hoveredKey = $state(null)
  const activeKey = $derived(hoveredKey ?? selectedKey)

  const share = (row, name) => row.shares?.[name] ?? 0
  const winsOf = (row, name) => Math.round(share(row, name) * row.total)

  $effect(() => {
    if (!svgEl || !data.length) return
    const innerWidth = width - MARGIN.left - MARGIN.right
    const innerHeight = height - MARGIN.top - MARGIN.bottom
    const xScale = d3.scaleLinear().domain([firstYear, lastYear]).range([0, innerWidth])
    const yScale = d3.scaleLinear().domain([0, 1]).range([innerHeight, 0])
    const opacityFor = (name) => (!activeKey || activeKey === name ? 1 : 0.2)

    const svg = d3.select(svgEl)
    svg.attr('width', width).attr('height', height)
    let g = svg.select('g.chart-inner')
    if (g.empty()) g = svg.append('g').attr('class', 'chart-inner')
    g.attr('transform', `translate(${MARGIN.left},${MARGIN.top})`)

    let grid = g.select('g.grid')
    if (grid.empty()) grid = g.append('g').attr('class', 'grid')
    grid.call(d3.axisLeft(yScale).tickValues([0.25, 0.5, 0.75, 1]).tickSize(-innerWidth).tickFormat(''))
    grid.select('.domain').remove()

    let guide = g.select('line.hover-guide')
    if (guide.empty()) guide = g.append('line').attr('class', 'hover-guide')
    guide.attr('y1', 0).attr('y2', innerHeight).attr('visibility', 'hidden')

    const line = (name) => d3.line().x((d) => xScale(d.year)).y((d) => yScale(share(d, name)))
    const series = g.selectAll('g.series').data(SERIES, (d) => d).join('g').attr('class', 'series')
    series.attr('opacity', (name) => opacityFor(name))
    series.each(function (name, i) {
      const sg = d3.select(this)
      sg.selectAll('path.share-line').data([data]).join('path').attr('class', 'share-line')
        .attr('fill', 'none').attr('stroke', colors[i]).attr('stroke-width', 2.5)
        .attr('stroke-linejoin', 'round').attr('stroke-linecap', 'round').attr('d', line(name))
      sg.selectAll('circle.share-dot').data(data).join('circle').attr('class', 'share-dot')
        .attr('cx', (d) => xScale(d.year)).attr('cy', (d) => yScale(share(d, name)))
        .attr('r', (d) => (d.champion === name ? 5 : 2.5))
        .attr('fill', colors[i])
        .style('stroke', (d) => (d.champion === name ? 'var(--text)' : 'none'))
        .style('stroke-width', 1.5)
    })

    // Direct labels at the right end, nudged apart where lines finish close together.
    const ends = SERIES.map((name, i) => ({ name, color: colors[i], y: yScale(share(data.at(-1), name)) })).sort((a, b) => a.y - b.y)
    const MIN_GAP = 11
    for (let i = 1; i < ends.length; i++) ends[i].y = Math.max(ends[i].y, ends[i - 1].y + MIN_GAP)
    const overflow = ends.at(-1).y - innerHeight
    if (overflow > 0) {
      ends.at(-1).y -= overflow
      for (let i = ends.length - 2; i >= 0; i--) ends[i].y = Math.min(ends[i].y, ends[i + 1].y - MIN_GAP)
    }
    g.selectAll('text.end-label').data(ends, (d) => d.name).join('text').attr('class', 'end-label')
      .attr('x', innerWidth + 8).attr('y', (d) => d.y).attr('dy', '0.35em')
      .attr('opacity', (d) => opacityFor(d.name))
      .text((d) => d.name)
    g.selectAll('rect.end-swatch').data(ends, (d) => d.name).join('rect').attr('class', 'end-swatch')
      .attr('x', innerWidth + 2).attr('y', (d) => d.y - 3).attr('width', 4).attr('height', 6).attr('rx', 1)
      .attr('fill', (d) => d.color).attr('opacity', (d) => opacityFor(d.name))

    // Hover: the nearest season, every maker that won a race in it.
    const nearest = (mx) => {
      const y = Math.round(xScale.invert(mx))
      return data.find((d) => d.year === y) ?? (y < firstYear ? data[0] : data.at(-1))
    }
    const onMove = (event) => {
      const [mx] = d3.pointer(event, g.node())
      const d = nearest(mx)
      if (!d) return
      const x = xScale(d.year)
      guide.attr('x1', x).attr('x2', x).attr('visibility', 'visible')
      const rows = Object.keys(d.shares)
        .filter((n) => winsOf(d, n) > 0)
        .sort((a, b) => winsOf(d, b) - winsOf(d, a))
        .map((n) => `${n}: ${winsOf(d, n)} of ${d.total} (${Math.round(share(d, n) * 100)}%)${d.champion === n ? ' · champion' : ''}`)
      const box = svgEl.getBoundingClientRect()
      showTooltip(`<strong>${d.year}</strong><br/>${rows.join('<br/>')}`, event, { anchorX: box.left + MARGIN.left + x, anchorY: event.clientY })
    }
    let hit = g.select('rect.hit-area')
    if (hit.empty()) hit = g.append('rect').attr('class', 'hit-area')
    hit.attr('x', -8).attr('y', 0).attr('width', innerWidth + 16).attr('height', innerHeight)
      .attr('fill', 'transparent').style('cursor', 'crosshair')
      .on('pointermove', onMove).on('pointerdown', onMove)
      .on('pointerleave', () => { guide.attr('visibility', 'hidden'); hideTooltip() })
    hit.raise()

    let axisX = g.select('g.axis-x')
    if (axisX.empty()) axisX = g.append('g').attr('class', 'axis-x')
    axisX.attr('transform', `translate(0,${innerHeight})`).call(d3.axisBottom(xScale).ticks(Math.min(data.length, innerWidth < 360 ? 6 : 12)).tickFormat(d3.format('d')))
    axisX.selectAll('text').attr('font-size', '9px').attr('font-family', 'var(--font-mono)')

    let axisY = g.select('g.axis-y')
    if (axisY.empty()) axisY = g.append('g').attr('class', 'axis-y')
    axisY.call(d3.axisLeft(yScale).ticks(4).tickFormat(d3.format('.0%')))
    axisY.selectAll('text').attr('font-size', '10px').attr('font-family', 'var(--font-mono)')

    let yTitle = g.select('text.y-axis-title')
    if (yTitle.empty()) yTitle = g.append('text').attr('class', 'y-axis-title')
    yTitle.attr('transform', `translate(-38,${innerHeight / 2}) rotate(-90)`).attr('text-anchor', 'middle').text(Y_AXIS_TITLE)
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
    <div class="legend" role="group" aria-label="Highlight a constructor">
      <span class="legend-hint">Click to highlight</span>
      {#each SERIES as name, i}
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
      <span class="legend-key"><span class="legend-ring" aria-hidden="true"></span> Constructors' champion</span>
    </div>
  {:else}
    <p class="no-data">No data since 2015.</p>
  {/if}
</div>

<style>
  .chart-wrap { width: 100%; margin-top: 0.5rem; }
  .torch-chart :global(.domain),
  .torch-chart :global(.axis-x .tick line),
  .torch-chart :global(.axis-y .tick line) { stroke: var(--muted); }
  .torch-chart :global(.tick text) { fill: var(--muted); }
  .torch-chart :global(.grid .tick line) { stroke: rgba(255, 255, 255, 0.08); }
  .torch-chart :global(.y-axis-title) { fill: var(--muted); font-size: 10px; font-family: var(--font-mono); }
  .torch-chart :global(.end-label) { fill: var(--text2); font-size: 9px; font-family: var(--font-mono); }
  .torch-chart :global(.hover-guide) { stroke: var(--muted2); stroke-width: 1; stroke-dasharray: 2 3; pointer-events: none; }
  .torch-chart :global(.series) { transition: opacity 0.15s ease; }
  .legend { display: flex; align-items: center; gap: 0rem; margin-top: 0; font-size: 0.55rem; color: var(--muted2); font-family: var(--font-mono); flex-wrap: wrap; }
  .legend-hint { font-size: 0.5rem; color: var(--muted); margin-right: 0.5rem; }
  .legend-item { display: inline-flex; min-height: 24px; align-items: center; gap: 0.35rem; background: none; border: 1px solid transparent; border-radius: 2px; padding: 0.2rem 0.4rem; cursor: pointer; color: inherit; font: inherit; }
  .legend-item:hover { border-color: var(--muted); }
  .legend-item.selected { border-color: var(--muted2); opacity: 1; }
  .legend-item.dimmed { opacity: 0.55; } /* keeps the label above 4.5:1 on the page background */
  .legend-swatch { display: inline-block; width: 8px; height: 8px; border-radius: 1px; flex-shrink: 0; }
  .legend-key { display: inline-flex; align-items: center; gap: 0.35rem; padding: 0.2rem 0.4rem; color: var(--muted); }
  .legend-ring { display: inline-block; width: 8px; height: 8px; border-radius: 50%; border: 1.5px solid var(--text); background: var(--muted); }
  .no-data { font-size: 0.75rem; color: var(--muted); padding: 0.5rem 0; }
</style>

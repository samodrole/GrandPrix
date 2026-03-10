<script>
  import * as d3 from 'd3'
  import { getWinsByYearByNationality1953_1957 } from '../../../data/torchStoryData.js'
  import { NATIONALITY_COLORS } from '../../../data/torchNationality.js'
  import { ensureBarTextures } from '../../../lib/storyChartTextures.js'

  const data = $derived(getWinsByYearByNationality1953_1957())
  let containerEl = $state(null)
  let svgEl = $state(null)
  const MARGIN = { top: 28, right: 80, bottom: 36, left: 64 }
  const GAP = 4
  const YEARS = [1953, 1954, 1955, 1956, 1957]

  let width = $state(520)
  let height = $state(220)

  const stackKeys = ['British', 'Italian', 'Other']
  const textureIndexByKey = { British: 0, Italian: 1, Other: 2 }
  const ch2Colors = [NATIONALITY_COLORS.British, NATIONALITY_COLORS.Italian, NATIONALITY_COLORS.Other]

  $effect(() => {
    if (!svgEl || !data.length) return
    ensureBarTextures(svgEl, 'ch2', 3, ch2Colors, true)
    const innerWidth = width - MARGIN.left - MARGIN.right
    const innerHeight = height - MARGIN.top - MARGIN.bottom
    const maxTotal = Math.max(1, ...data.map((d) => d.British + d.Italian + d.Other))
    const xScale = d3.scaleBand().domain(YEARS.map(String)).range([0, innerWidth]).paddingInner(0.35).paddingOuter(0.15)
    const yScale = d3.scaleLinear().domain([0, maxTotal]).range([innerHeight, 0])

    const svg = d3.select(svgEl)
    svg.attr('width', width).attr('height', height)
    let g = svg.select('g.chart-inner')
    if (g.empty()) g = svg.append('g').attr('class', 'chart-inner')
    g.attr('transform', `translate(${MARGIN.left},${MARGIN.top})`)

    const yearWidth = xScale.bandwidth()
    const barWidth = (yearWidth - GAP * (stackKeys.length - 1)) / stackKeys.length
    const flat = []
    data.forEach((row) => {
      let offset = 0
      stackKeys.forEach((key, ki) => {
        const val = row[key] || 0
        flat.push({
          year: row.year,
          key,
          value: val,
          x: xScale(String(row.year)) + offset,
          textureIndex: textureIndexByKey[key] ?? ki,
        })
        offset += barWidth + GAP
      })
    })
    const rects = g.selectAll('rect.gb').data(flat.filter((d) => d.value > 0), (d) => `${d.year}-${d.key}`)
    rects
      .join(
        (enter) =>
          enter
            .append('rect')
            .attr('class', 'gb')
            .attr('x', (d) => d.x)
            .attr('y', (d) => yScale(d.value))
            .attr('width', barWidth)
            .attr('height', (d) => innerHeight - yScale(d.value))
            .attr('fill', (d) => `url(#story-ch2-${d.textureIndex})`)
            .attr('rx', 1),
        (update) =>
          update
            .attr('x', (d) => d.x)
            .attr('y', (d) => yScale(d.value))
            .attr('width', barWidth)
            .attr('height', (d) => innerHeight - yScale(d.value))
            .attr('fill', (d) => `url(#story-ch2-${d.textureIndex})`),
        (exit) => exit.remove()
      )

    let axisX = g.select('g.axis-x')
    if (axisX.empty()) axisX = g.append('g').attr('class', 'axis-x')
    axisX.attr('transform', `translate(0,${innerHeight})`).call(d3.axisBottom(xScale).tickFormat((d) => d))
    axisX.select('.domain').attr('stroke', 'rgba(255,255,255,0.2)')
    axisX.selectAll('text').attr('fill', 'var(--text2)').attr('font-size', '10px').attr('font-family', 'var(--font-mono)')

    let axisY = g.select('g.axis-y')
    if (axisY.empty()) axisY = g.append('g').attr('class', 'axis-y')
    axisY.call(d3.axisLeft(yScale).ticks(5))
    axisY.select('.domain').attr('stroke', 'rgba(255,255,255,0.2)')
    axisY.selectAll('text').attr('fill', 'var(--text2)').attr('font-size', '10px').attr('font-family', 'var(--font-mono)')
    g.selectAll('text.axis-y-title').data(['Wins']).join('text').attr('class', 'axis-y-title').attr('x', -26).attr('y', innerHeight / 2).attr('text-anchor', 'middle').attr('transform', `rotate(-90, -26, ${innerHeight / 2})`).attr('fill', 'var(--text2)').attr('font-size', '10px').attr('font-family', 'var(--font-mono)').text((d) => d)

    const anno = g.selectAll('text.annotation').data([{ year: 1957, label: 'The Great Withdrawal' }])
    anno
      .join('text')
      .attr('class', 'annotation')
      .attr('x', xScale('1957') + xScale.bandwidth() / 2)
      .attr('y', -8)
      .attr('text-anchor', 'middle')
      .attr('fill', 'var(--accent)')
      .attr('font-size', '9px')
      .attr('font-family', 'var(--font-mono)')
      .attr('letter-spacing', '0.08em')
      .text((d) => d.label)
  })

  $effect(() => {
    if (!containerEl) return
    width = Math.min(containerEl.clientWidth || 520, 560)
  })
</script>

<div class="chart-wrap" bind:this={containerEl}>
  {#if data.length}
    <svg bind:this={svgEl} class="torch-chart"></svg>
    <div class="legend">
      <span class="legend-swatch" style="background-color: {NATIONALITY_COLORS.British}"></span> British
      <span class="legend-swatch" style="background-color: {NATIONALITY_COLORS.Italian}"></span> Italian
      <span class="legend-swatch" style="background-color: {NATIONALITY_COLORS.Other}"></span> Other
    </div>
  {:else}
    <p class="no-data">No data for 1953–1957.</p>
  {/if}
</div>

<style>
  .chart-wrap {
    width: 100%;
    margin-top: 1rem;
  }
  .torch-chart {
    background: var(--panel);
  }
  .legend {
    display: flex;
    align-items: center;
    gap: 0rem;
    margin-top: 0;
    font-size: 0.55rem;
    color: var(--muted2);
    font-family: var(--font-mono);
    flex-wrap: wrap;
  }
  .legend span {
    display: inline-block;
    width: 10px;
    height: 10px;
    border-radius: 1px;
  }
  .no-data {
    font-size: 0.75rem;
    color: var(--muted);
    padding: 1rem;
  }
</style>

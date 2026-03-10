<script>
  import * as d3 from 'd3'
  import { getEuropeanVsJapaneseWins1970_1990 } from '../../../data/torchStoryData.js'
  import { NATIONALITY_COLORS } from '../../../data/torchNationality.js'
  import { ensureBarTextures } from '../../../lib/storyChartTextures.js'

  const data = $derived(getEuropeanVsJapaneseWins1970_1990())
  let containerEl = $state(null)
  let svgEl = $state(null)
  const MARGIN = { top: 12, right: 12, bottom: 32, left: 60 }
  const ch4Colors = ['#4A90B5', NATIONALITY_COLORS.Japanese]

  let width = $state(640)
  let height = $state(260)

  const chartData = $derived.by(() => {
    const years = []
    for (let y = 1970; y <= 1990; y++) years.push(y)
    return years.map((year) => {
      const row = data.find((d) => d.year === year)
      return {
        year,
        european: row ? row.european : 0,
        japanese: row ? row.japanese : 0,
      }
    })
  })

  $effect(() => {
    if (!svgEl || !chartData.length) return
    const innerWidth = width - MARGIN.left - MARGIN.right
    const innerHeight = height - MARGIN.top - MARGIN.bottom
    const maxTotal = Math.max(1, ...chartData.map((d) => d.european + d.japanese))
    const xScale = d3.scaleLinear().domain([1970, 1990]).range([0, innerWidth])
    const yScale = d3.scaleLinear().domain([0, maxTotal]).range([innerHeight, 0])

    const stack = d3.stack().keys(['european', 'japanese']).order(d3.stackOrderNone).offset(d3.stackOffsetNone)
    const stacked = stack(chartData.map((d) => ({ ...d })))

    const areaGen = d3
      .area()
      .x((d) => xScale(d.data.year))
      .y0((d) => yScale(d[0]))
      .y1((d) => yScale(d[1]))
      .curve(d3.curveStepAfter)

    ensureBarTextures(svgEl, 'ch4', 2, ch4Colors, true, ['thicker', 'default'])

    const svg = d3.select(svgEl)
    svg.attr('width', width).attr('height', height)
    let g = svg.select('g.chart-inner')
    if (g.empty()) g = svg.append('g').attr('class', 'chart-inner')
    g.attr('transform', `translate(${MARGIN.left},${MARGIN.top})`)

    g.selectAll('path.stack-layer')
      .data(stacked)
      .join('path')
      .attr('class', 'stack-layer')
      .attr('fill', (_, i) => `url(#story-ch4-${i})`)
      .attr('fill-opacity', 1)
      .attr('d', areaGen)

    g.selectAll('text.crossover-anno')
      .data([{ year: 1974, label: 'The Crossover, 1974' }])
      .join('text')
      .attr('class', 'crossover-anno')
      .attr('x', xScale(1974))
      .attr('y', innerHeight / 2)
      .attr('dy', '0.35em')
      .attr('fill', 'var(--accent)')
      .attr('font-size', '9px')
      .attr('font-family', 'var(--font-mono)')
      .attr('letter-spacing', '0.06em')
      .text((d) => d.label)

    let axisX = g.select('g.axis-x')
    if (axisX.empty()) axisX = g.append('g').attr('class', 'axis-x')
    axisX.attr('transform', `translate(0,${innerHeight})`).call(d3.axisBottom(xScale).ticks(10).tickFormat(d3.format('d')))
    axisX.select('.domain').attr('stroke', 'rgba(255,255,255,0.2)')
    axisX.selectAll('text').attr('fill', 'var(--text2)').attr('font-size', '10px').attr('font-family', 'var(--font-mono)')

    let axisY = g.select('g.axis-y')
    if (axisY.empty()) axisY = g.append('g').attr('class', 'axis-y')
    axisY.call(d3.axisLeft(yScale).ticks(5))
    axisY.select('.domain').attr('stroke', 'rgba(255,255,255,0.2)')
    axisY.selectAll('text').attr('fill', 'var(--text2)').attr('font-size', '10px').attr('font-family', 'var(--font-mono)')
    g.selectAll('text.axis-y-title').data(['Wins']).join('text').attr('class', 'axis-y-title').attr('x', -26).attr('y', innerHeight / 2).attr('text-anchor', 'middle').attr('transform', `rotate(-90, -26, ${innerHeight / 2})`).attr('fill', 'var(--text2)').attr('font-size', '10px').attr('font-family', 'var(--font-mono)').text((d) => d)
  })

  $effect(() => {
    if (!containerEl) return
    width = Math.min(containerEl.clientWidth || 640, 720)
  })
</script>

<div class="chart-wrap" bind:this={containerEl}>
  {#if data.length}
    <svg bind:this={svgEl} class="torch-chart"></svg>
    <div class="legend">
      <span class="legend-swatch" style="background-color: #4A90B5"></span> European
      <span class="legend-swatch" style="background-color: {NATIONALITY_COLORS.Japanese}"></span> Japanese
    </div>
  {:else}
    <p class="no-data">No data for 1970–1990. Dataset currently ends earlier.</p>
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

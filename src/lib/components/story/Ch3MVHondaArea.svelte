<script>
  import * as d3 from 'd3'
  import { getMVandHondaWins1958_1973 } from '../../../data/torchStoryData.js'
  import { NATIONALITY_COLORS } from '../../../data/torchNationality.js'
  import { ensureAreaTexture } from '../../../lib/storyChartTextures.js'

  const data = $derived(getMVandHondaWins1958_1973())
  let containerEl = $state(null)
  let svgEl = $state(null)
  const MARGIN = { top: 12, right: 12, bottom: 32, left: 60 }

  let width = $state(640)
  let height = $state(260)

  $effect(() => {
    if (!svgEl || !data.length) return
    const innerWidth = width - MARGIN.left - MARGIN.right
    const innerHeight = height - MARGIN.top - MARGIN.bottom
    const maxWins = Math.max(1, ...data.flatMap((d) => [d.mvAgusta, d.honda]))
    const xScale = d3.scaleLinear().domain([1958, 1973]).range([0, innerWidth])
    const yScale = d3.scaleLinear().domain([0, maxWins]).range([innerHeight, 0])

    const areaMV = d3
      .area()
      .x((d) => xScale(d.year))
      .y0(innerHeight)
      .y1((d) => yScale(d.mvAgusta))
      .curve(d3.curveStepAfter)

    const lineHonda = d3
      .line()
      .x((d) => xScale(d.year))
      .y((d) => yScale(d.honda))
      .curve(d3.curveStepAfter)

    ensureAreaTexture(svgEl, 'ch3', NATIONALITY_COLORS.Italian)

    const svg = d3.select(svgEl)
    svg.attr('width', width).attr('height', height)
    let g = svg.select('g.chart-inner')
    if (g.empty()) g = svg.append('g').attr('class', 'chart-inner')
    g.attr('transform', `translate(${MARGIN.left},${MARGIN.top})`)

    g.selectAll('path.mv-area').data([data]).join('path').attr('class', 'mv-area').attr('fill', 'url(#story-ch3-area)').attr('fill-opacity', 1).attr('d', areaMV)

    g.selectAll('path.honda-line').data([data]).join('path').attr('class', 'honda-line').attr('fill', 'none').attr('stroke', NATIONALITY_COLORS.Japanese).attr('stroke-width', 2.5).attr('stroke-linecap', 'round').attr('stroke-linejoin', 'round').attr('d', lineHonda)

    const hondaYears = data.filter((d) => d.honda > 0)
    if (hondaYears.length) {
      const lastHonda = hondaYears[hondaYears.length - 1]
      g.selectAll('text.honda-anno').data([lastHonda]).join('text').attr('class', 'honda-anno').attr('x', xScale(lastHonda.year) + 4).attr('y', yScale(lastHonda.honda)).attr('dy', '0.35em').attr('fill', NATIONALITY_COLORS.Japanese).attr('font-size', '9px').attr('font-family', 'var(--font-mono)').text("Honda withdraws '67")
    }

    let axisX = g.select('g.axis-x')
    if (axisX.empty()) axisX = g.append('g').attr('class', 'axis-x')
    axisX.attr('transform', `translate(0,${innerHeight})`).call(d3.axisBottom(xScale).ticks(8).tickFormat(d3.format('d')))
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
      <span class="legend-swatch fill" style="background-color: {NATIONALITY_COLORS.Italian}"></span> MV Agusta (area)
      <span class="legend-swatch line" style="border-color: {NATIONALITY_COLORS.Japanese}"></span> Honda (line)
    </div>
  {:else}
    <p class="no-data">No data for 1958–1973.</p>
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
  .legend span.legend-swatch {
    display: inline-block;
    width: 12px;
    height: 10px;
    border-radius: 1px;
  }
  .legend span.legend-swatch.line {
    background: transparent;
    border: 2px solid;
  }
  .no-data {
    font-size: 0.75rem;
    color: var(--muted);
    padding: 1rem;
  }
</style>

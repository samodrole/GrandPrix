<script>
  import * as d3 from 'd3'
  import { getConstructorWins1949_1952 } from '../../../data/torchStoryData.js'
  import { ensureBarTextures } from '../../../lib/storyChartTextures.js'

  const data = $derived(getConstructorWins1949_1952())
  let containerEl = $state(null)
  let svgEl = $state(null)
  const MARGIN = { top: 12, right: 12, bottom: 40, left: 72 }
  const BAR_HEIGHT = 22
  const GAP = 6

  let width = $state(640)
  let height = $state(200)

  $effect(() => {
    if (!svgEl || !data.length) return
    ensureBarTextures(svgEl, 'ch1', data.length, data.map((d) => d.color), true)
    const innerWidth = width - MARGIN.left - MARGIN.right
    const innerHeight = Math.max(120, data.length * (BAR_HEIGHT + GAP))
    height = innerHeight + MARGIN.top + MARGIN.bottom
    const maxWins = Math.max(1, ...data.map((d) => d.wins))
    const xScale = d3.scaleLinear().domain([0, maxWins]).range([0, innerWidth])
    const yScale = d3
      .scaleBand()
      .domain(data.map((d) => d.name))
      .range([0, innerHeight])
      .paddingInner(0.25)
      .paddingOuter(0.1)

    const svg = d3.select(svgEl)
    svg.attr('width', width).attr('height', height)
    let g = svg.select('g.chart-inner')
    if (g.empty()) g = svg.append('g').attr('class', 'chart-inner')
    g.attr('transform', `translate(${MARGIN.left},${MARGIN.top})`)

    const bars = g.selectAll('g.bar').data(data, (d) => d.name)
    bars
      .join(
        (enter) => {
          const gBar = enter.append('g').attr('class', 'bar')
          gBar.append('rect')
            .attr('class', 'bar-rect')
            .attr('height', yScale.bandwidth())
            .attr('y', (d) => yScale(d.name))
            .attr('x', 0)
            .attr('width', (d) => xScale(d.wins))
            .attr('fill', (d, i) => `url(#story-ch1-${i})`)
            .attr('rx', 2)
          gBar.append('text')
            .attr('class', 'bar-label')
            .attr('y', (d) => yScale(d.name) + yScale.bandwidth() / 2)
            .attr('x', (d) => xScale(d.wins) + 6)
            .attr('dy', '0.35em')
            .attr('fill', 'var(--text)')
            .attr('font-size', '11px')
            .attr('font-family', 'var(--font-mono)')
            .text((d) => d.wins)
          return gBar
        },
        (update) => {
          update.select('rect.bar-rect').attr('width', (d) => xScale(d.wins))
          update.select('text.bar-label').attr('x', (d) => xScale(d.wins) + 6).text((d) => d.wins)
          return update
        },
        (exit) => exit.remove()
      )

    let axisY = g.select('g.axis-y')
    if (axisY.empty()) axisY = g.append('g').attr('class', 'axis-y')
    axisY
      .attr('transform', 'translate(0,0)')
      .call(d3.axisLeft(yScale).tickSize(0))
      .select('.domain')
      .attr('stroke', 'rgba(255,255,255,0.2)')
    axisY.selectAll('text').attr('fill', 'var(--text2)').attr('font-size', '10px').attr('font-family', 'var(--font-mono)')

    g.selectAll('text.axis-x-title').data(['Wins']).join('text').attr('class', 'axis-x-title').attr('x', innerWidth / 2).attr('y', innerHeight + 30).attr('text-anchor', 'middle').attr('fill', 'var(--text2)').attr('font-size', '10px').attr('font-family', 'var(--font-mono)').text((d) => d)
  })

  $effect(() => {
    if (!containerEl) return
    const w = Math.min(containerEl.clientWidth || 640, 700)
    width = w
  })
</script>

<div class="chart-wrap" bind:this={containerEl}>
  {#if data.length}
    <svg bind:this={svgEl} class="torch-chart"></svg>
  {:else}
    <p class="no-data">No constructor data for 1949–1952.</p>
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
  .no-data {
    font-size: 0.75rem;
    color: var(--muted);
    padding: 1rem;
  }
</style>

<script>
  import * as d3 from 'd3'
  import { getConstructorWinsMotoGPEra } from '../../../data/torchStoryData.js'
  import { ensureBarTextures } from '../../../lib/storyChartTextures.js'

  const data = $derived(getConstructorWinsMotoGPEra())
  let containerEl = $state(null)
  let svgEl = $state(null)
  const MARGIN = { top: 12, right: 12, bottom: 28, left: 96 }
  const BAR_HEIGHT = 22
  const GAP = 6

  let width = $state(640)
  let height = $state(200)

  $effect(() => {
    if (!svgEl) return
    if (data.length) ensureBarTextures(svgEl, 'ch5', data.length, data.map((d) => d.color), true)
    const innerWidth = width - MARGIN.left - MARGIN.right
    const innerHeight =
      data.length > 0 ? Math.max(120, data.length * (BAR_HEIGHT + GAP)) : 120
    height = innerHeight + MARGIN.top + MARGIN.bottom
    const maxWins = data.length ? Math.max(1, ...data.map((d) => d.wins)) : 1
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
            .attr('fill', (d, i) => `url(#story-ch5-${i})`)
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

    if (data.length) {
      let axisY = g.select('g.axis-y')
      if (axisY.empty()) axisY = g.append('g').attr('class', 'axis-y')
      axisY
        .attr('transform', 'translate(0,0)')
        .call(d3.axisLeft(yScale).tickSize(0))
        .select('.domain')
        .attr('stroke', 'rgba(255,255,255,0.2)')
      axisY.selectAll('text').attr('fill', 'var(--text2)').attr('font-size', '10px').attr('font-family', 'var(--font-mono)')
      g.selectAll('text.axis-y-title').data(['Constructor']).join('text').attr('class', 'axis-y-title').attr('x', -26).attr('y', innerHeight / 2).attr('text-anchor', 'middle').attr('transform', `rotate(-90, -26, ${innerHeight / 2})`).attr('fill', 'var(--text2)').attr('font-size', '10px').attr('font-family', 'var(--font-mono)').text((d) => d)
    } else {
      g.selectAll('text.axis-y-title').remove()
    }
  })

  $effect(() => {
    if (!containerEl) return
    width = Math.min(containerEl.clientWidth || 640, 700)
  })
</script>

<div class="chart-wrap" bind:this={containerEl}>
  {#if data.length}
    <svg bind:this={svgEl} class="torch-chart"></svg>
  {:else}
    <p class="no-data">MotoGP-era data (2002–present) is not yet in the dataset. When added, this chart will show total wins per constructor, colored by nationality.</p>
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
    max-width: 420px;
  }
</style>

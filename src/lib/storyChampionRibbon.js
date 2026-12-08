/**
 * Champion ribbon for the story's stacked bar charts: above the bars, one label per run of
 * consecutive seasons won by the same constructor (constructors' title), with a thin rule
 * spanning the run. Labels shorten (full name → 3 letters → initial) to fit the run width.
 */

const GLYPH_PX = 5.6 // approximate advance of a 9px monospace glyph
const RULE_Y = -3
const LABEL_Y = -6

export const abbrevConstructor = (name) => name.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase()

/**
 * @param {import('d3').Selection} g - chart inner group (origin at the plot's top-left)
 * @param {{ year: number, champion?: string | null }[]} rows - one row per season, in year order
 * @param {import('d3').ScaleBand<string>} xScale - band scale over String(year)
 * @param {boolean} show - draw the ribbon (false removes it)
 */
export function drawChampionRibbon(g, rows, xScale, show) {
  const runs = []
  if (show) {
    for (const r of rows) {
      if (!r.champion) continue
      const last = runs[runs.length - 1]
      if (last && last.name === r.champion && last.end === r.year - 1) last.end = r.year
      else runs.push({ name: r.champion, start: r.year, end: r.year })
    }
  }

  const bw = xScale.bandwidth()
  const layout = runs.map((run) => {
    const x0 = xScale(String(run.start)) ?? 0
    const x1 = (xScale(String(run.end)) ?? 0) + bw
    const w = x1 - x0
    const candidates = [run.name, abbrevConstructor(run.name), run.name.charAt(0).toUpperCase()]
    const text = candidates.find((t) => t.length * GLYPH_PX <= w) ?? ''
    return { ...run, x0, x1, text }
  })

  const groups = g
    .selectAll('g.champion-run')
    .data(layout, (d) => `${d.start}-${d.end}-${d.name}`)
    .join((enter) => {
      const e = enter.append('g').attr('class', 'champion-run')
      e.append('line')
      e.append('text')
      e.append('title')
      return e
    })

  groups
    .select('line')
    .attr('x1', (d) => d.x0 + 1)
    .attr('x2', (d) => d.x1 - 1)
    .attr('y1', RULE_Y)
    .attr('y2', RULE_Y)
    .style('stroke', 'var(--muted)')
    .style('stroke-width', 1)

  groups
    .select('text')
    .attr('x', (d) => (d.x0 + d.x1) / 2)
    .attr('y', LABEL_Y)
    .attr('text-anchor', 'middle')
    .style('fill', 'var(--muted2)')
    .style('font-size', '9px')
    .style('font-family', 'var(--font-mono)')
    .text((d) => d.text)

  groups
    .select('title')
    .text((d) => `${d.name}: constructors' champion ${d.start === d.end ? d.start : `${d.start}–${d.end}`}`)
}

/**
 * Event notes for the story's bar charts, in the style of the 1974 note on the four- vs
 * two-stroke chart: a head line ("1966 · Honda 5 of 9"), a short note under it, and a leader
 * line down to the season. They sit in the chart's top margin, above the champion ribbon.
 * Styles: .torch-chart .ann-head / .ann-note / .ann-leader in app.css.
 */

/**
 * Height the top margin needs for a note above the champion ribbon. The note sits a clear
 * gap above the ribbon's labels (they end ~15px above the plot), with a leader down to them.
 */
export const ANNOTATION_MARGIN_TOP = 64

/**
 * @param {import('d3').Selection} g - chart inner group (origin at the plot's top-left)
 * @param {{ x: number, yEnd: number, head: string, note?: string, innerWidth: number, compact?: boolean } | null} ann
 *   x: centre of the season; yEnd: where the leader stops (bar top, or just above the ribbon);
 *   compact: drop the note line on narrow charts. Pass null to remove the note.
 */
export function drawBarAnnotation(g, ann) {
  let annG = g.select('g.annotation')
  if (annG.empty()) annG = g.append('g').attr('class', 'annotation')
  annG.selectAll('*').remove()
  if (!ann) return
  const { x, yEnd, head, note, innerWidth, compact = false } = ann
  // Keep the text inside the plot: anchor to the side when the season is near an edge.
  const EDGE = 70
  const anchor = x > innerWidth - EDGE ? 'end' : x < EDGE ? 'start' : 'middle'
  const tx = anchor === 'end' ? Math.min(innerWidth, x + 6) : anchor === 'start' ? Math.max(0, x - 6) : x
  const headY = -50
  const noteY = -38
  annG.append('text').attr('class', 'ann-head').attr('x', tx).attr('y', headY).attr('text-anchor', anchor).text(head)
  const showNote = note && !compact
  if (showNote) annG.append('text').attr('class', 'ann-note').attr('x', tx).attr('y', noteY).attr('text-anchor', anchor).text(note)
  const y1 = (showNote ? noteY : headY) + 4
  if (yEnd > y1 + 2) annG.append('line').attr('class', 'ann-leader').attr('x1', x).attr('x2', x).attr('y1', y1).attr('y2', yEnd)
  annG.raise()
}

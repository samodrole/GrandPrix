/**
 * SVG textures for story charts using textures.js.
 * Shapes (lines) are white on top of series background color.
 * @see https://riccardoscalco.it/textures/
 */

import textures from 'textures'
import * as d3 from 'd3'

/** Texture lines on top of background color (opacity 0.6) */
const SHAPE_STROKE = 'rgba(255,255,255,0.6)'
const DEFAULT_BG = 'rgba(255,255,255,0.08)'

/** Default texture: lines, size 4, strokeWidth 1 */
function defaultTexture() {
  return textures.lines().size(4).strokeWidth(1).stroke(SHAPE_STROKE)
}

/** Ensure N patterns. backgroundColors[i] = series color; lines are white.
 * useSamePattern => same lines().size(4).strokeWidth(1) for all.
 * patternStyles[i] = 'thicker' | 'default' (optional) => e.g. Ch4 European = lines thicker. */
export function ensureBarTextures(svgEl, chartId, n, backgroundColors = null, useSamePattern = false, patternStyles = null) {
  if (!svgEl || n <= 0) return []
  if (backgroundColors && backgroundColors.length !== n) backgroundColors = null
  if (patternStyles && patternStyles.length !== n) patternStyles = null
  const sel = d3.select(svgEl)
  if (backgroundColors) {
    sel.selectAll(`pattern[id^="story-${chartId}-"]`).remove()
  }
  const ids = []
  for (let i = 0; i < n; i++) {
    const id = `story-${chartId}-${i}`
    if (!backgroundColors && svgEl.querySelector(`#${id}`)) {
      ids.push(id)
      continue
    }
    const bg = backgroundColors ? backgroundColors[i] : DEFAULT_BG
    const style = patternStyles ? patternStyles[i] : null
    const t =
      style === 'thicker'
        ? textures.lines().thicker().stroke(SHAPE_STROKE).background(bg).id(id)
        : defaultTexture().background(bg).id(id)
    sel.call(t)
    ids.push(id)
  }
  return ids
}

/** One lines().size(4).strokeWidth(1) texture for area. backgroundColor = series color; lines are white. */
export function ensureAreaTexture(svgEl, chartId, backgroundColor = null) {
  if (!svgEl) return null
  const id = `story-${chartId}-area`
  if (backgroundColor) {
    d3.select(svgEl).selectAll(`pattern#${id}`).remove()
  } else if (svgEl.querySelector(`#${id}`)) return id
  const t = defaultTexture()
    .background(backgroundColor || DEFAULT_BG)
    .id(id)
  d3.select(svgEl).call(t)
  return id
}

/** Optional fade mask for area (gradient top to bottom). */
export function ensureAreaMask(svgEl, chartId) {
  if (!svgEl) return null
  const maskId = `story-${chartId}-mask`
  const gradId = `story-${chartId}-grad`
  if (svgEl.querySelector(`#${maskId}`)) return maskId
  let defs = d3.select(svgEl).select('defs')
  if (defs.empty()) defs = d3.select(svgEl).insert('defs', ':first-child')
  const grad = defs
    .append('linearGradient')
    .attr('id', gradId)
    .attr('x1', 0).attr('y1', 0).attr('x2', 0).attr('y2', 1)
    .attr('gradientUnits', 'objectBoundingBox')
  grad.selectAll('stop').data([{ offset: '0', color: 'white' }, { offset: '1', color: 'black' }]).join('stop').attr('offset', (d) => d.offset).attr('stop-color', (d) => d.color)
  defs.append('mask').attr('id', maskId).append('rect').attr('width', '100%').attr('height', '100%').attr('fill', `url(#${gradId})`)
  return maskId
}

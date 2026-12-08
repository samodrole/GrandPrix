/**
 * Settled layouts of the explorer graph for this visit, by seasons range. Coming back to the
 * explorer, or to a range already laid out, places the nodes at once instead of running the
 * force layout again. Positions are kept relative to the layout centre, so a different chart
 * size only shifts them.
 *
 * The full history comes laid out from the build (scripts/build-network-layout.js), so it opens
 * settled even on a first visit.
 */
import fullHistory from '../data/networkLayoutFull.json'
import { idsHash } from './networkLayout.js'

const cache = new Map()
const MAX_ENTRIES = 16

export function saveLayout(key, nodes, cx, cy) {
  const pos = new Map()
  for (const n of nodes) {
    if (!Number.isFinite(n.x) || !Number.isFinite(n.y)) return
    pos.set(n.id, [n.x - cx, n.y - cy])
  }
  cache.delete(key)
  cache.set(key, pos)
  if (cache.size > MAX_ENTRIES) cache.delete(cache.keys().next().value)
}

/** The build's full-history layout, if it was made for exactly these nodes, in this order. */
function placeFromBuild(key, nodes, cx, cy) {
  const { xy } = fullHistory
  if (key !== fullHistory.key || xy.length !== nodes.length * 2 || idsHash(nodes) !== fullHistory.ids) return false
  nodes.forEach((n, i) => {
    n.x = xy[i * 2] + cx
    n.y = xy[i * 2 + 1] + cy
    n.vx = 0
    n.vy = 0
  })
  return true
}

/** Place `nodes` from a saved layout; false (nodes untouched) unless every node is in it. */
export function loadLayout(key, nodes, cx, cy) {
  const pos = cache.get(key)
  if (!pos || nodes.some((n) => !pos.has(n.id))) return placeFromBuild(key, nodes, cx, cy)
  for (const n of nodes) {
    const [x, y] = pos.get(n.id)
    n.x = x + cx
    n.y = y + cy
    n.vx = 0
    n.vy = 0
  }
  return true
}

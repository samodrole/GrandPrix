/**
 * Settled layouts of the explorer graph for this visit, by seasons range. Coming back to the
 * explorer, or to a range already laid out, places the nodes at once instead of running the
 * force layout again. Positions are kept relative to the layout centre, so a different chart
 * size only shifts them.
 *
 * The full history and each story chapter's seasons come laid out from the build
 * (scripts/build-network-layout.js), so they open settled even on a first visit.
 */
import built from '../data/networkLayouts.json'
import { idsHash } from './networkLayout.js'

const cache = new Map()
const MAX_ENTRIES = 16
const builtByKey = new Map(built.layouts.map((l) => [l.key, l]))

/** True for a range the build laid out (the full history, a story chapter). */
export const hasBuiltLayout = (from, to) => built.layouts.some((l) => l.from === from && l.to === to)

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

/** The build's layout for this key, if it was made for exactly these nodes, in this order. */
function placeFromBuild(key, nodes, cx, cy) {
  const b = builtByKey.get(key)
  if (!b || b.xy.length !== nodes.length * 2 || idsHash(nodes) !== b.ids) return false
  const { xy } = b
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

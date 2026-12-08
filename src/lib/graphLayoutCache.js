/**
 * Settled layouts of the explorer graph for this visit, by seasons range. Coming back to the
 * explorer, or to a range already laid out, places the nodes at once instead of running the
 * force layout again. Positions are kept relative to the layout centre, so a different chart
 * size only shifts them.
 */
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

/** Place `nodes` from a saved layout; false (nodes untouched) unless every node is in it. */
export function loadLayout(key, nodes, cx, cy) {
  const pos = cache.get(key)
  if (!pos || nodes.some((n) => !pos.has(n.id))) return false
  for (const n of nodes) {
    const [x, y] = pos.get(n.id)
    n.x = x + cx
    n.y = y + cy
    n.vx = 0
    n.vy = 0
  }
  return true
}

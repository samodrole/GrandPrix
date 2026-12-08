/**
 * The explorer graph's force layout, shared by the graph and the build. The build lays out the
 * full history (1949 to the latest season, ~1,900 nodes) ahead of time, so that view opens
 * settled: running it in the page took ~100 frames, each redrawing the whole graph, and on a
 * slow machine without a GPU that kept the page busy for half a minute.
 */
import { forceSimulation, forceLink, forceManyBody, forceCenter, forceCollide } from 'd3'

/** Constructor hexagon radius per √(wins or races). */
export const CONSTRUCTOR_SCALE = 2.4
/** Layout spacing: link length, repulsion, and collision room around constructors and riders. */
export const LAYOUT_LINK_DISTANCE = 72
export const LAYOUT_CHARGE = -240
export const LAYOUT_CONSTRUCTOR_PAD = 26
export const LAYOUT_RIDER_RADIUS = 19
/** The layout counts as settled below this alpha. */
export const LAYOUT_ALPHA_MIN = 0.004

/** A rider's disc radius: riders' champions grow with titles, the others a little with wins. */
export function riderRadius(d) {
  const champs = d.champs || 0
  if (champs > 0) return 7 + 6 * Math.sqrt(champs)
  return 5.5 + Math.min(3, Math.sqrt(d.wins || 0) * 0.55)
}

/** Room a node keeps around it in the layout. */
function collideRadius(d) {
  return d.type === 'constructor'
    ? Math.sqrt(Math.max(d.wins || 0, d.races || 0)) * CONSTRUCTOR_SCALE + LAYOUT_CONSTRUCTOR_PAD
    : Math.max(LAYOUT_RIDER_RADIUS, riderRadius(d) + 11)
}

/** The layout's simulation for these nodes and links, centred on (cx, cy); not started. */
export function createLayout(nodes, links, cx, cy) {
  return forceSimulation(nodes)
    .velocityDecay(0.62)
    .alphaDecay(0.045)
    .force('link', forceLink(links).id((d) => d.id).distance(LAYOUT_LINK_DISTANCE).strength(0.82))
    // theta 1.2: a coarser Barnes–Hut estimate, ~40% cheaper per tick, the layout barely differs.
    .force('charge', forceManyBody().strength(LAYOUT_CHARGE).theta(1.2))
    .force('center', forceCenter(cx, cy))
    .force('collision', forceCollide().radius(collideRadius))
    .alphaMin(LAYOUT_ALPHA_MIN)
    .stop()
}

/** Cache key of a layout: the seasons and the node count. */
export const layoutKeyFor = (from, to, nodeCount) => `${from}-${to}-${nodeCount}`

/** Fingerprint of the nodes' ids in order (FNV-1a), so a saved layout only fits the same nodes. */
export function idsHash(nodes) {
  let h = 0x811c9dc5
  for (const n of nodes) {
    const id = n.id
    for (let i = 0; i < id.length; i++) {
      h ^= id.charCodeAt(i)
      h = Math.imul(h, 0x01000193)
    }
    h ^= 0x2c // separator
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(36)
}

/**
 * Lays out the explorer graph for the full history (first to latest season) ahead of time and
 * writes it to src/data/networkLayoutFull.json, which the graph uses to open that view settled.
 * Same nodes, links and forces as the graph (src/lib/networkLayout.js); d3-force is
 * deterministic, so the file only changes when the data does. Runs before `vite build`.
 */
import { writeFile, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { createServer } from 'vite'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const OUT = path.join(ROOT, 'src/data/networkLayoutFull.json')

// Data through Vite, so the app's modules (JSON imports) load as they do in the app.
const vite = await createServer({
  root: ROOT,
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
  logLevel: 'error',
  // No browser here: skip the dependency scan (it errors when the server closes), and keep Vite's
  // cache apart, so a dev server running meanwhile keeps its optimized dependencies.
  optimizeDeps: { noDiscovery: true, entries: [] },
  cacheDir: 'node_modules/.cache/vite-network-layout',
})
const data = await vite.ssrLoadModule('/src/data/index.js')
const layout = await vite.ssrLoadModule('/src/lib/networkLayout.js')
await vite.close()

const { MIN_YEAR, CURRENT_YEAR } = data
// The graph's nodes and links for the full range, in the graph's order (constructors, then riders).
const constructors = data.getConstructorsForYearRangeWithHistoricalStats(MIN_YEAR, CURRENT_YEAR)
const network = data.getNetworkForYearRangeWithLinkYearsAndHistoricalStats(MIN_YEAR, CURRENT_YEAR)
const nodes = [
  ...constructors.map((c) => ({ id: c.id, type: 'constructor', wins: c.wins, races: c.races })),
  ...network.riders.map((r) => ({ id: r.id, type: 'rider', wins: r.wins, champs: r.champs })),
]
const links = (network.linksUpToMaxYear ?? network.links).map((l) => ({ source: l.source, target: l.target }))

const sim = layout.createLayout(nodes, links, 0, 0)
let ticks = 0
while (sim.alpha() >= layout.LAYOUT_ALPHA_MIN) {
  sim.tick()
  ticks++
}

const out = {
  key: layout.layoutKeyFor(MIN_YEAR, CURRENT_YEAR, nodes.length),
  ids: layout.idsHash(nodes),
  // x, y per node in order, relative to the layout's centre, rounded to whole units.
  xy: nodes.flatMap((n) => [Math.round(n.x), Math.round(n.y)]),
}
const json = JSON.stringify(out) + '\n'
const before = await readFile(OUT, 'utf8').catch(() => null)
if (before !== json) await writeFile(OUT, json)
console.log(`network layout: ${out.key}, ${ticks} ticks${before === json ? ', unchanged' : ', written'}`)

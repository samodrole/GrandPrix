/**
 * Lays out the explorer graph ahead of time for the views the explorer offers as one click: the
 * full history (first to latest season) and each story chapter's seasons (the timeline's era
 * buttons). Writes them to src/data/networkLayouts.json, which the graph uses to open those
 * views settled. Same nodes, links and forces as the graph (src/lib/networkLayout.js); d3-force
 * is deterministic, so the file only changes when the data does. Runs before `vite build`.
 */
import { writeFile, readFile, rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { createServer } from 'vite'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const OUT = path.join(ROOT, 'src/data/networkLayouts.json')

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
const { STORY_CHAPTERS } = await vite.ssrLoadModule('/src/data/storyChapters.js')
const layout = await vite.ssrLoadModule('/src/lib/networkLayout.js')
await vite.close()

const { MIN_YEAR, CURRENT_YEAR } = data

/** The graph's nodes and links for a range, in the graph's order (constructors, then riders), laid out. */
function layOut(from, to) {
  const constructors = data.getConstructorsForYearRangeWithHistoricalStats(from, to)
  const network = data.getNetworkForYearRangeWithLinkYearsAndHistoricalStats(from, to)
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
  return {
    entry: {
      from,
      to,
      key: layout.layoutKeyFor(from, to, nodes.length),
      ids: layout.idsHash(nodes),
      // x, y per node in order, relative to the layout's centre, rounded to whole units.
      xy: nodes.flatMap((n) => [Math.round(n.x), Math.round(n.y)]),
    },
    ticks,
  }
}

const ranges = [[MIN_YEAR, CURRENT_YEAR], ...STORY_CHAPTERS.map((c) => [c.from, c.to])]
const results = ranges.map(([from, to]) => layOut(from, to))
const json = JSON.stringify({ layouts: results.map((r) => r.entry) }) + '\n'
const before = await readFile(OUT, 'utf8').catch(() => null)
if (before !== json) await writeFile(OUT, json)
const summary = results.map((r) => `${r.entry.key} (${r.ticks} ticks)`).join(', ')
console.log(`network layouts: ${summary}${before === json ? ', unchanged' : ', written'}`)

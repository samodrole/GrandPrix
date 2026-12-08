/**
 * Rider career paths: the constructors a rider raced for, in order, from motogp_dataset.json.
 * A constructor is the manufacturer bucket used everywhere else (satellite bikes count as that make).
 */
import rawDataset from './motogp_dataset.json'
import { slug } from './slug.js'

const seasons = (Array.isArray(rawDataset) ? rawDataset : rawDataset?.seasons || [])
  .slice()
  .sort((a, b) => a.year - b.year)

/** Same id rule as the network (network.js riderId). */
export function riderIdFromName(name) {
  if (!name || typeof name !== 'string') return 'r_unknown'
  const s = name.trim().toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, '')
  return 'r_' + (s || 'unknown')
}

/** riderId -> { name, rows: [{ year, constructorId, constructorName, factory, wins }] } */
const ridersById = new Map()
for (const s of seasons) {
  for (const c of s.constructors || []) {
    const constructorId = slug(c.name)
    for (const r of c.riders || []) {
      const id = riderIdFromName(r.name)
      if (!ridersById.has(id)) ridersById.set(id, { name: r.name, rows: [] })
      const rec = ridersById.get(id)
      rec.name = r.name
      rec.rows.push({ year: s.year, constructorId, constructorName: c.name, factory: c.type === 'factory', wins: r.wins || 0 })
    }
  }
}

/** "1950–52", "1999–2001", "1953". */
export function formatRange([from, to]) {
  if (from === to) return String(from)
  const sameCentury = Math.floor(from / 100) === Math.floor(to / 100)
  return `${from}–${sameCentury ? String(to).slice(-2) : to}`
}

/**
 * Stops in career order. Consecutive seasons with one constructor make one range; a return to the
 * same constructor after a spell elsewhere is a new stop. Seasons shared with two constructors overlap.
 */
function buildStops(rows) {
  const byConstructor = new Map()
  for (const row of rows) {
    if (!byConstructor.has(row.constructorId)) byConstructor.set(row.constructorId, [])
    byConstructor.get(row.constructorId).push(row)
  }
  const makeStint = (list) => ({
    constructorId: list[0].constructorId,
    name: list[0].constructorName,
    from: list[0].year,
    to: list[list.length - 1].year,
    wins: list.reduce((n, r) => n + r.wins, 0),
    factory: list.some((r) => r.factory),
    rows: list,
  })
  let stints = []
  for (const list of byConstructor.values()) {
    list.sort((a, b) => a.year - b.year)
    let run = []
    for (const row of list) {
      if (run.length && row.year > run[run.length - 1].year + 1) {
        stints.push(makeStint(run))
        run = []
      }
      run.push(row)
    }
    if (run.length) stints.push(makeStint(run))
  }
  // A stint nested inside a longer one (Agostini: Yamaha 1974–77 with MV Agusta in 1976) splits
  // the longer one after it, so the path reads Yamaha 1974–76 → MV Agusta 1976 → Yamaha 1977.
  for (let changed = true; changed; ) {
    changed = false
    for (const a of stints) {
      const inner = stints.find((b) => b !== a && b.from > a.from && b.to < a.to)
      if (!inner) continue
      const before = a.rows.filter((r) => r.year <= inner.to)
      const after = a.rows.filter((r) => r.year > inner.to)
      stints = stints.filter((s) => s !== a).concat([makeStint(before), makeStint(after)])
      changed = true
      break
    }
  }
  stints.sort((a, b) => a.from - b.from || a.to - b.to)
  // A gap with no other constructor in between (a season away) stays one stop with two ranges.
  const stops = []
  for (const st of stints) {
    const prev = stops[stops.length - 1]
    if (prev && prev.constructorId === st.constructorId) {
      prev.ranges.push([st.from, st.to])
      prev.wins += st.wins
      prev.factory ||= st.factory
    } else {
      stops.push({ constructorId: st.constructorId, name: st.name, ranges: [[st.from, st.to]], wins: st.wins, factory: st.factory })
    }
  }
  return stops.map((s, i) => ({ ...s, index: i + 1 }))
}

const pathCache = new Map()

/** Career path for a rider id, or null if the id is not a rider in the dataset. */
export function getRiderPath(riderId) {
  if (!riderId || !ridersById.has(riderId)) return null
  if (pathCache.has(riderId)) return pathCache.get(riderId)
  const rec = ridersById.get(riderId)
  const stops = buildStops(rec.rows)
  const years = rec.rows.map((r) => r.year)
  const path = {
    id: riderId,
    name: rec.name,
    stops,
    wins: rec.rows.reduce((n, r) => n + r.wins, 0),
    from: Math.min(...years),
    to: Math.max(...years),
    constructorCount: new Set(stops.map((s) => s.constructorId)).size,
    factoryConstructors: new Set(rec.rows.filter((r) => r.factory).map((r) => r.constructorId)).size,
  }
  pathCache.set(riderId, path)
  return path
}

/** "Honda → Yamaha → Ducati → Yamaha" */
export const routeLabel = (path) => path.stops.map((s) => s.name).join(' → ')

let crossersCache = null

/** Riders who raced factory bikes for two or more constructors, most race wins first. */
export function getCrossers() {
  if (crossersCache) return crossersCache
  crossersCache = Array.from(ridersById.keys())
    .map(getRiderPath)
    .filter((p) => p && p.factoryConstructors >= 2)
    .sort((a, b) => b.wins - a.wins || b.factoryConstructors - a.factoryConstructors || a.from - b.from)
  return crossersCache
}

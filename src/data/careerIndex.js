/**
 * Season-level records for tooltips: one row per rider per constructor per season, and one row per
 * constructor per season, from motogp_dataset.json. Summaries take a year scope so a tooltip can
 * show the years in view next to the full career.
 */
import rawDataset from './motogp_dataset.json'
import { slug } from './slug.js'
import { riderIdFromName, formatRange } from './riderPaths.js'

const seasons = (Array.isArray(rawDataset) ? rawDataset : rawDataset?.seasons || [])
  .filter((s) => s.year != null)
  .slice()
  .sort((a, b) => a.year - b.year)

/** riderId -> { name, rows: [{ year, races, cid, wins, riderTitle, conTitle }] } */
const byRider = new Map()
/** constructorId -> [{ year, races, wins, conTitle, riders: [{ id, name, wins, riderTitle }] }] */
const byConstructor = new Map()

for (const s of seasons) {
  const races = s.races || 0
  for (const c of s.constructors || []) {
    const cid = slug(c.name)
    const conTitle = c.championship_position === 1
    const conRow = { year: s.year, races, wins: c.wins || 0, conTitle, riders: [] }
    if (!byConstructor.has(cid)) byConstructor.set(cid, [])
    byConstructor.get(cid).push(conRow)
    for (const r of c.riders || []) {
      const id = riderIdFromName(r.name)
      const riderTitle = r.championship_position === 1
      if (!byRider.has(id)) byRider.set(id, { name: r.name, rows: [] })
      const rec = byRider.get(id)
      rec.name = r.name
      rec.rows.push({ year: s.year, races, cid, wins: r.wins || 0, riderTitle, conTitle })
      conRow.riders.push({ id, name: r.name, wins: r.wins || 0, riderTitle })
    }
  }
}

const uniqSorted = (years) => [...new Set(years)].sort((a, b) => a - b)

/** [1966, 1967, 1968, 1970] -> [[1966, 1968], [1970, 1970]] */
export function yearSegments(years) {
  const ys = uniqSorted(years)
  const out = []
  for (const y of ys) {
    const last = out.at(-1)
    if (last && y === last[1] + 1) last[1] = y
    else out.push([y, y])
  }
  return out
}

/**
 * Compact year list. Up to `maxSegments` ranges are spelled out ("1966–68, 1970"); beyond that,
 * `overflow: 'span'` gives the span and count ("1964–77 (12)") and `overflow: 'more'` lists the
 * first ranges and "+N" for the remaining years.
 */
export function formatYears(years, { maxSegments = 2, overflow = 'span' } = {}) {
  const segs = yearSegments(years)
  if (!segs.length) return ''
  if (segs.length <= maxSegments) return segs.map(formatRange).join(', ')
  if (overflow === 'more') {
    const shown = segs.slice(0, maxSegments)
    const rest = segs.slice(maxSegments).reduce((n, [a, b]) => n + (b - a + 1), 0)
    return `${shown.map(formatRange).join(', ')} +${rest}`
  }
  const ys = uniqSorted(years)
  return `${formatRange([ys[0], ys.at(-1)])} (${ys.length})`
}

function summarizeRider(rows) {
  const racesByYear = new Map()
  const titleYears = new Set()
  const cons = new Map()
  let wins = 0
  for (const r of rows) {
    racesByYear.set(r.year, r.races) // a season on two makes counts its races once
    wins += r.wins
    if (r.riderTitle) titleYears.add(r.year)
    if (!cons.has(r.cid)) cons.set(r.cid, { id: r.cid, years: [], races: 0, wins: 0, riderTitleYears: [], conTitleYears: [] })
    const c = cons.get(r.cid)
    c.years.push(r.year)
    c.races += r.races
    c.wins += r.wins
    if (r.riderTitle) c.riderTitleYears.push(r.year)
    if (r.conTitle) c.conTitleYears.push(r.year)
  }
  return {
    years: uniqSorted([...racesByYear.keys()]),
    races: [...racesByYear.values()].reduce((n, v) => n + v, 0),
    wins,
    titleYears: uniqSorted([...titleYears]),
    // Career order: first season with the maker, then the longer spell first.
    constructors: [...cons.values()].sort((a, b) => a.years[0] - b.years[0] || b.races - a.races),
  }
}

/**
 * A rider's record: `career` (every season) and `scope` (seasons in [from, to], optionally only
 * with the constructors in `onlyConstructors`).
 */
export function riderRecord(riderId, { from = -Infinity, to = Infinity, onlyConstructors = null } = {}) {
  const rec = byRider.get(riderId)
  if (!rec) return null
  const scoped = rec.rows.filter((r) => r.year >= from && r.year <= to && (!onlyConstructors || onlyConstructors.has(r.cid)))
  return { name: rec.name, career: summarizeRider(rec.rows), scope: summarizeRider(scoped) }
}

function summarizeConstructor(rows) {
  const riders = new Map()
  const riderTitles = []
  for (const row of rows) {
    for (const r of row.riders) {
      if (!riders.has(r.id)) riders.set(r.id, { id: r.id, name: r.name, years: [], wins: 0, titleYears: [] })
      const rec = riders.get(r.id)
      rec.years.push(row.year)
      rec.wins += r.wins
      if (r.riderTitle) {
        rec.titleYears.push(row.year)
        riderTitles.push({ year: row.year, name: r.name })
      }
    }
  }
  return {
    years: uniqSorted(rows.map((r) => r.year)),
    races: rows.reduce((n, r) => n + r.races, 0),
    wins: rows.reduce((n, r) => n + r.wins, 0),
    titleYears: rows.filter((r) => r.conTitle).map((r) => r.year),
    riderTitles,
    riders: [...riders.values()].sort((a, b) =>
      b.wins - a.wins || b.titleYears.length - a.titleYears.length || b.years.length - a.years.length || a.name.localeCompare(b.name)
    ),
  }
}

/** A constructor's record: `career` (every season) and `scope` (seasons in [from, to]). */
export function constructorRecord(constructorId, { from = -Infinity, to = Infinity } = {}) {
  const rows = byConstructor.get(constructorId)
  if (!rows) return null
  return {
    career: summarizeConstructor(rows),
    scope: summarizeConstructor(rows.filter((r) => r.year >= from && r.year <= to)),
  }
}

/** A rider's season rows ({ year, races, cid, wins, riderTitle, conTitle }), oldest first. */
export function riderRows(riderId) {
  const rec = byRider.get(riderId)
  return rec ? rec.rows.slice().sort((a, b) => a.year - b.year) : []
}

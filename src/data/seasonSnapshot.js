/**
 * One premier-class season as a small network: constructors (with their entry type that
 * season) and the riders who rode for them. Used by the story's chapter-end snapshots.
 */
import rawDataset from './motogp_dataset.json'
import { slug } from './slug.js'
import { constructors } from './constructors.js'

const seasons = Array.isArray(rawDataset) ? rawDataset : rawDataset?.seasons || []
const metaById = new Map(constructors.map((c) => [c.id, c]))

/** Same id scheme as data/network.js, so ids match the explorer's rider nodes. */
function riderId(name) {
  const s = (name || '').trim().toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, '')
  return 'r_' + (s || 'unknown')
}

/**
 * @param {number} year
 * @returns {null | {
 *   year: number, races: number,
 *   constructors: { id: string, name: string, type: string, wins: number, champion: boolean, riderCount: number, color: string }[],
 *   riders: { id: string, name: string, wins: number, champion: boolean, constructorIds: string[] }[],
 *   links: { source: string, target: string }[],
 * }}
 */
export function getSeasonSnapshot(year) {
  const season = seasons.find((s) => s.year === year)
  if (!season) return null
  const ridersById = new Map()
  const links = []
  const cons = (season.constructors || []).map((c) => {
    const id = slug(c.name)
    for (const r of c.riders || []) {
      const rid = riderId(r.name)
      if (!ridersById.has(rid)) ridersById.set(rid, { id: rid, name: r.name, wins: 0, champion: false, constructorIds: [] })
      const rec = ridersById.get(rid)
      rec.wins += r.wins || 0
      if (r.championship_position === 1) rec.champion = true
      if (!rec.constructorIds.includes(id)) {
        rec.constructorIds.push(id)
        links.push({ source: rid, target: id })
      }
    }
    return {
      id,
      name: c.name,
      type: (c.type || '').toLowerCase(),
      wins: c.wins || 0,
      champion: c.championship_position === 1,
      riderCount: (c.riders || []).length,
      color: metaById.get(id)?.color || '#608090',
    }
  })
  return { year, races: season.races || 0, constructors: cons, riders: Array.from(ridersById.values()), links }
}

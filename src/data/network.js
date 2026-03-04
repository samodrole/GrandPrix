/**
 * Rider–Constructor Network Data — computed from motogp_dataset.json
 *
 * riders: all riders who competed in the selected range (with championship count)
 * links: edges rider id → constructor id (must match constructors.js ids)
 */

import rawDataset from './motogp_dataset.json'
import { slug } from './slug.js'

const mainDataset = Array.isArray(rawDataset) ? rawDataset : (rawDataset.seasons || [])
import { constructors, getConstructorsForYearRange } from './constructors.js'

function riderId (name) {
  if (!name || typeof name !== 'string') return 'r_unknown'
  const s = name.trim().toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, '')
  return 'r_' + (s || 'unknown')
}

/** Priority for aggregating line_style across seasons: dotted > wavy > solid */
const LINE_STYLE_PRIORITY = { dotted: 3, wavy: 2, solid: 1 }

/** Resolve line_style for one rider–constructor–season. Use r.line_style from JSON when present. */
function resolveLineStyle (r, c) {
  if (r.line_style != null && r.line_style !== '') return r.line_style
  const wins = (r.wins || 0)
  const constructorChampion = c.championship_position === 1
  if (wins === 0) return 'solid'
  return constructorChampion ? 'dotted' : 'wavy'
}

/** Build riders and links from a dataset (default: full). Includes all riders in range. */
function buildNetwork (dataset = mainDataset, constructorList = constructors) {
  const riderManufacturers = new Map() // riderId -> Set of constructor ids
  const riderChamps = new Map() // riderId -> count of rider championships (position === 1)
  const riderChampsByConstructor = new Map() // riderId -> Map constructorId -> titles won with that constructor
  const riderConstructorTitleWith = new Map() // riderId -> Set of constructor ids where constructor won manufacturers' title while rider was with them
  const riderRodeForChampionConstructor = new Map() // riderId -> Map constructorId -> true if rode_for_champion_constructor was true in any season with that constructor
  const riderWins = new Map() // riderId -> total race wins
  const riderWinsByConstructor = new Map() // riderId -> Map constructorId -> wins (race wins for that manufacturer)
  const riderRacesByConstructor = new Map() // riderId -> Map constructorId -> races
  const riderEverFinished = new Map() // riderId -> true if ever had championship_position !== null
  const constructorIds = new Set(constructorList.map(c => c.id))
  const racesPerSeason = (season) => season.races || 0

  // Champion riders: at least one season with championship_position === 1 (only these get styled edges)
  const championRiderIds = new Set()

  for (const season of dataset) {
    if (!season.constructors) continue
    const seasonRaces = racesPerSeason(season)
    for (const c of season.constructors) {
      const cid = slug(c.name)
      if (!constructorIds.has(cid)) continue
      const constructorWonTitle = c.championship_position === 1
      for (const r of c.riders || []) {
        const rid = riderId(r.name)
        if (!riderManufacturers.has(rid)) {
          riderManufacturers.set(rid, new Set())
          riderChamps.set(rid, 0)
          riderChampsByConstructor.set(rid, new Map())
          riderConstructorTitleWith.set(rid, new Set())
          riderRodeForChampionConstructor.set(rid, new Map())
          riderWins.set(rid, 0)
          riderWinsByConstructor.set(rid, new Map())
          riderRacesByConstructor.set(rid, new Map())
        }
        if (r.championship_position === 1) championRiderIds.add(rid)
        riderManufacturers.get(rid).add(cid)
        if (constructorWonTitle) riderConstructorTitleWith.get(rid).add(cid)
        if (r.rode_for_champion_constructor === true) riderRodeForChampionConstructor.get(rid).set(cid, true)
        if (r.championship_position === 1) {
          riderChamps.set(rid, riderChamps.get(rid) + 1)
          const champsByCon = riderChampsByConstructor.get(rid)
          champsByCon.set(cid, (champsByCon.get(cid) || 0) + 1)
        }
        if (r.championship_position != null) riderEverFinished.set(rid, true)
        const riderWinsTotal = (r.wins || 0)
        riderWins.set(rid, (riderWins.get(rid) || 0) + riderWinsTotal)
        const winsByCon = riderWinsByConstructor.get(rid)
        winsByCon.set(cid, (winsByCon.get(cid) || 0) + riderWinsTotal)
        const byCon = riderRacesByConstructor.get(rid)
        byCon.set(cid, (byCon.get(cid) || 0) + seasonRaces)
      }
    }
  }

  // Per (riderId, constructorId) collect line_styles only for champion riders; aggregate priority: dotted > wavy > solid
  const linkLineStyles = new Map() // riderId -> Map constructorId -> 'solid'|'dotted'|'wavy'
  for (const season of dataset) {
    if (!season.constructors) continue
    for (const c of season.constructors) {
      const cid = slug(c.name)
      if (!constructorIds.has(cid)) continue
      for (const r of c.riders || []) {
        const rid = riderId(r.name)
        if (!championRiderIds.has(rid)) continue
        const style = resolveLineStyle(r, c)
        if (style !== 'solid' && style !== 'dotted' && style !== 'wavy') continue
        if (!linkLineStyles.has(rid)) linkLineStyles.set(rid, new Map())
        const byCon = linkLineStyles.get(rid)
        const prev = byCon.get(cid)
        const prevP = prev ? LINE_STYLE_PRIORITY[prev] : 0
        const currP = LINE_STYLE_PRIORITY[style] || 0
        if (currP > prevP) byCon.set(cid, style)
      }
    }
  }
  // Champion riders with no styled season for a constructor get solid for that link
  for (const rid of championRiderIds) {
    const manuSet = riderManufacturers.get(rid)
    if (!manuSet) continue
    if (!linkLineStyles.has(rid)) linkLineStyles.set(rid, new Map())
    const byCon = linkLineStyles.get(rid)
    for (const cid of manuSet) {
      if (!byCon.has(cid)) byCon.set(cid, 'solid')
    }
  }

  const riders = []
  const links = []
  const labelFromId = new Map() // r_geoff_duke -> "Geoff Duke" (last occurrence name)

  for (const season of dataset) {
    if (!season.constructors) continue
    for (const c of season.constructors) {
      const cid = slug(c.name)
      if (!constructorIds.has(cid)) continue
      for (const r of c.riders || []) {
        labelFromId.set(riderId(r.name), r.name)
      }
    }
  }

  for (const [rid, manuSet] of riderManufacturers) {
    const champs = riderChamps.get(rid) || 0
    const wins = riderWins.get(rid) || 0
    const label = labelFromId.get(rid) || rid.replace(/^r_/, '').replace(/_/g, ' ')
    const winsByCon = riderWinsByConstructor.get(rid)
    const champsByCon = riderChampsByConstructor.get(rid)
    const constructorTitleWithSet = riderConstructorTitleWith.get(rid)
    const rodeForChampCon = riderRodeForChampionConstructor.get(rid)
    const byCon = riderRacesByConstructor.get(rid)
    const racesByConstructor = byCon ? Object.fromEntries(byCon) : {}
    const winsByConstructor = winsByCon ? Object.fromEntries(winsByCon) : {}
    const champsByConstructor = champsByCon ? Object.fromEntries(champsByCon) : {}
    const constructorTitleWith = constructorTitleWithSet ? Object.fromEntries([...constructorTitleWithSet].map(cid => [cid, true])) : {}
    const rodeForChampionConstructorByConstructor = rodeForChampCon ? Object.fromEntries(rodeForChampCon) : {}
    const totalRaces = byCon ? [...byCon.values()].reduce((s, n) => s + n, 0) : 0
    const everFinished = riderEverFinished.has(rid)
    riders.push({ id: rid, label, champs, wins, totalRaces, racesByConstructor, winsByConstructor, champsByConstructor, constructorTitleWith, rodeForChampionConstructorByConstructor, everFinished })
    const lineStylesForRider = linkLineStyles.get(rid)
    for (const cid of manuSet) {
      const lineStyle = lineStylesForRider?.get(cid) ?? null
      links.push({ source: rid, target: cid, lineStyle: lineStyle || undefined })
    }
  }

  return { riders, links }
}

const { riders, links } = buildNetwork()

/** Normalize rider name for matching (trim, lowercase). */
function normalizeRiderName (name) {
  if (!name || typeof name !== 'string') return ''
  return name.trim().toLowerCase()
}

/** Years when this rider won the riders' championship (position 1) with this constructor. Uses full dataset. */
export function getRiderChampionshipYearsWithConstructor (riderName, constructorId) {
  const years = []
  const want = normalizeRiderName(riderName)
  if (!want || !constructorId) return years
  for (const season of mainDataset) {
    if (!season.year || !season.constructors) continue
    for (const c of season.constructors) {
      if (slug(c.name) !== constructorId) continue
      for (const r of c.riders || []) {
        if (normalizeRiderName(r.name) !== want) continue
        if (r.championship_position === 1) years.push(season.year)
      }
      break
    }
  }
  return years.sort((a, b) => a - b)
}

/** Years when this rider rode for this constructor. Uses full dataset. */
export function getRiderSeasonsWithConstructor (riderName, constructorId) {
  const years = []
  const want = normalizeRiderName(riderName)
  if (!want || !constructorId) return years
  for (const season of mainDataset) {
    if (!season.year || !season.constructors) continue
    for (const c of season.constructors) {
      if (slug(c.name) !== constructorId) continue
      for (const r of c.riders || []) {
        if (normalizeRiderName(r.name) === want) {
          years.push(season.year)
          break
        }
      }
      break
    }
  }
  return years.sort((a, b) => a - b)
}

/** Riders who rode for a constructor, with total wins, races, and champion flag. Sorted by wins desc. */
function getRidersForConstructor (constructorId, dataset = mainDataset, constructorIdSet = null) {
  const byName = new Map() // rider name -> { wins, races, champion }
  const cids = constructorIdSet ?? new Set(constructors.map(c => c.id))
  for (const season of dataset) {
    if (!season.constructors) continue
    const seasonRaces = season.races || 0
    for (const c of season.constructors) {
      if (slug(c.name) !== constructorId || !cids.has(slug(c.name))) continue
      for (const r of c.riders || []) {
        const name = r.name || 'Unknown'
        if (!byName.has(name)) byName.set(name, { wins: 0, races: 0, champion: false })
        const rec = byName.get(name)
        rec.wins += r.wins || 0
        rec.races += seasonRaces
        if (r.championship_position === 1) rec.champion = true
      }
      break
    }
  }
  return Array.from(byName.entries())
    .map(([name, { wins, races, champion }]) => ({ name, wins, races, champion }))
    .sort((a, b) => b.wins - a.wins)
}

/** Build network (riders, links) and a getRidersForConstructor scoped to a year range. */
export function getNetworkForYearRange (minYear, maxYear) {
  const filtered = mainDataset.filter(s => s.year >= minYear && s.year <= maxYear)
  const constructorList = getConstructorsForYearRange(minYear, maxYear)
  const { riders: r, links: l } = buildNetwork(filtered, constructorList)
  const cidSet = new Set(constructorList.map(c => c.id))
  const getRiders = (constructorId) => getRidersForConstructor(constructorId, filtered, cidSet)
  return { riders: r, links: l, getRidersForConstructor: getRiders }
}

export { riders, links, getRidersForConstructor }

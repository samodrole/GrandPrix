/**
 * Rider–Constructor Network Data — computed from motogp_dataset.json
 *
 * riders: all riders who competed in the selected range (with championship count)
 * links: edges rider id → constructor id (must match constructors.js ids)
 */

import rawDataset from './motogp_dataset.json'
import { slug } from './slug.js'

const mainDataset = Array.isArray(rawDataset) ? rawDataset : (rawDataset.seasons || [])
import { constructors, getConstructorsForYearRange, getConstructorsForYearRangeWithHistoricalStats, MIN_YEAR } from './constructors.js'

const riderIdCache = new Map()
function riderId (name) {
  if (!name || typeof name !== 'string') return 'r_unknown'
  let id = riderIdCache.get(name)
  if (id === undefined) {
    const s = name.trim().toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, '')
    id = 'r_' + (s || 'unknown')
    riderIdCache.set(name, id)
  }
  return id
}

/** slug() runs for every constructor of every season on each rebuild; the names repeat, so remember them. */
const slugCache = new Map()
function conId (name) {
  let id = slugCache.get(name)
  if (id === undefined) {
    id = slug(name)
    slugCache.set(name, id)
  }
  return id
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
  const riderPodiumsByConstructor = new Map() // riderId -> Map constructorId -> podiums (optional; when dataset has r.podiums)
  const riderRacesByConstructor = new Map() // riderId -> Map constructorId -> races
  const riderRodeFactoryByConstructor = new Map() // riderId -> Map constructorId -> true if constructor had type 'factory' in any shared season
  const riderRodePrivateerByConstructor = new Map() // riderId -> Map constructorId -> true if constructor had type 'privateer' in any shared season
  const riderRodeSemiFactoryByConstructor = new Map() // riderId -> Map constructorId -> true if constructor had type 'semi-factory' in any shared season
  const riderEverFinished = new Map() // riderId -> true if ever had championship_position !== null
  const riderTitleYears = new Map() // riderId -> Set of seasons they won the riders' title
  const constructorIds = new Set(constructorList.map(c => c.id))
  const racesPerSeason = (season) => season.races || 0

  for (const season of dataset) {
    if (!season.constructors) continue
    const seasonRaces = racesPerSeason(season)
    for (const c of season.constructors) {
      const cid = conId(c.name)
      if (!constructorIds.has(cid)) continue
      const constructorWonTitle = c.championship_position === 1
      const constructorType = (c.type || '').toLowerCase()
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
          riderPodiumsByConstructor.set(rid, new Map())
          riderRacesByConstructor.set(rid, new Map())
          riderRodeFactoryByConstructor.set(rid, new Map())
          riderRodePrivateerByConstructor.set(rid, new Map())
          riderRodeSemiFactoryByConstructor.set(rid, new Map())
        }
        riderManufacturers.get(rid).add(cid)
        if (constructorWonTitle) riderConstructorTitleWith.get(rid).add(cid)
        if (r.rode_for_champion_constructor === true) riderRodeForChampionConstructor.get(rid).set(cid, true)
        if (constructorType === 'factory') riderRodeFactoryByConstructor.get(rid).set(cid, true)
        if (constructorType === 'privateer') riderRodePrivateerByConstructor.get(rid).set(cid, true)
        if (constructorType === 'semi-factory') riderRodeSemiFactoryByConstructor.get(rid).set(cid, true)
        if (r.championship_position === 1) {
          if (!riderTitleYears.has(rid)) riderTitleYears.set(rid, new Set())
          riderTitleYears.get(rid).add(season.year)
          riderChamps.set(rid, riderChamps.get(rid) + 1)
          const champsByCon = riderChampsByConstructor.get(rid)
          champsByCon.set(cid, (champsByCon.get(cid) || 0) + 1)
        }
        if (r.championship_position != null) riderEverFinished.set(rid, true)
        const riderWinsTotal = (r.wins || 0)
        riderWins.set(rid, (riderWins.get(rid) || 0) + riderWinsTotal)
        const winsByCon = riderWinsByConstructor.get(rid)
        winsByCon.set(cid, (winsByCon.get(cid) || 0) + riderWinsTotal)
        const riderPodiumsTotal = typeof r.podiums === 'number' ? r.podiums : 0
        if (riderPodiumsTotal > 0) {
          const podiumsByCon = riderPodiumsByConstructor.get(rid)
          podiumsByCon.set(cid, (podiumsByCon.get(cid) || 0) + riderPodiumsTotal)
        }
        const byCon = riderRacesByConstructor.get(rid)
        byCon.set(cid, (byCon.get(cid) || 0) + seasonRaces)
      }
    }
  }

  const riders = []
  const links = []
  const labelFromId = new Map() // r_geoff_duke -> "Geoff Duke" (last occurrence name)

  for (const season of dataset) {
    if (!season.constructors) continue
    for (const c of season.constructors) {
      const cid = conId(c.name)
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
    const titleYears = riderTitleYears.has(rid) ? [...riderTitleYears.get(rid)].sort((a, b) => a - b) : []
    riders.push({ id: rid, label, champs, wins, totalRaces, racesByConstructor, winsByConstructor, champsByConstructor, constructorTitleWith, rodeForChampionConstructorByConstructor, everFinished, titleYears })
    const podiumsByCon = riderPodiumsByConstructor.get(rid)
    const rodeFactory = riderRodeFactoryByConstructor.get(rid)
    const rodePrivateer = riderRodePrivateerByConstructor.get(rid)
    const rodeSemiFactory = riderRodeSemiFactoryByConstructor.get(rid)
    for (const cid of manuSet) {
      const winsWithConstructor = winsByCon?.get(cid) ?? 0
      const podiumsWithConstructor = podiumsByCon?.get(cid) ?? 0
      const constructorWonInSharedSeason = constructorTitleWithSet?.has(cid) ?? false
      const lineStyle = winsWithConstructor > 0
        ? (constructorWonInSharedSeason ? 'solid' : 'wavy')
        : (podiumsWithConstructor > 0 ? 'dashed' : 'dotted')
      const everFactory = rodeFactory?.get(cid) ?? false
      const everPrivateer = rodePrivateer?.get(cid) ?? false
      const everSemiFactory = rodeSemiFactory?.get(cid) ?? false
      const teamType = everFactory && !everPrivateer ? 'factory'
        : everPrivateer && !everFactory ? 'privateer'
        : everSemiFactory && !everFactory && !everPrivateer ? 'semi-factory'
        : 'mixed'
      links.push({ source: rid, target: cid, lineStyle, teamType })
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

/**
 * The seasons each rider raced for each constructor, and the seasons they won the riders' title
 * with it, worked out once from the full dataset. Rebuilding the network asks for these for every
 * link, and scanning all seasons each time made every timeline step take ~80 ms.
 * Keyed by normalized rider name and constructor id; like the scan it replaces, only the first
 * entry of a constructor in a season counts, and a season is listed once.
 */
const seasonsIndex = new Map()
const titleYearsIndex = new Map()
for (const season of mainDataset) {
  if (!season.year || !season.constructors) continue
  const seenConstructors = new Set()
  for (const c of season.constructors) {
    const cid = conId(c.name)
    if (seenConstructors.has(cid)) continue
    seenConstructors.add(cid)
    const seenRiders = new Set()
    for (const r of c.riders || []) {
      const key = `${normalizeRiderName(r.name)}|${cid}`
      if (!seenRiders.has(key)) {
        seenRiders.add(key)
        if (!seasonsIndex.has(key)) seasonsIndex.set(key, [])
        seasonsIndex.get(key).push(season.year)
      }
      if (r.championship_position === 1) {
        if (!titleYearsIndex.has(key)) titleYearsIndex.set(key, [])
        titleYearsIndex.get(key).push(season.year)
      }
    }
  }
}
for (const list of [...seasonsIndex.values(), ...titleYearsIndex.values()]) list.sort((a, b) => a - b)

/** Years when this rider won the riders' championship (position 1) with this constructor. Uses full dataset. */
export function getRiderChampionshipYearsWithConstructor (riderName, constructorId) {
  const want = normalizeRiderName(riderName)
  if (!want || !constructorId) return []
  return (titleYearsIndex.get(`${want}|${constructorId}`) ?? []).slice()
}

/** Years when this rider rode for this constructor. Uses full dataset. */
export function getRiderSeasonsWithConstructor (riderName, constructorId) {
  const want = normalizeRiderName(riderName)
  if (!want || !constructorId) return []
  return (seasonsIndex.get(`${want}|${constructorId}`) ?? []).slice()
}

/** Riders who rode for a constructor, with total wins, races, and champion flag. Sorted by wins desc. */
function getRidersForConstructor (constructorId, dataset = mainDataset, constructorIdSet = null) {
  const byName = new Map() // rider name -> { wins, races, champion }
  const cids = constructorIdSet ?? new Set(constructors.map(c => c.id))
  for (const season of dataset) {
    if (!season.constructors) continue
    const seasonRaces = season.races || 0
    for (const c of season.constructors) {
      if (conId(c.name) !== constructorId || !cids.has(constructorId)) continue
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

/** Same as getNetworkForYearRange but each link gets a .years array (years in [minYear, maxYear] when that rider rode for that constructor). */
export function getNetworkForYearRangeWithLinkYears (minYear, maxYear) {
  const { riders: r, links: l, getRidersForConstructor: getRiders } = getNetworkForYearRange(minYear, maxYear)
  const riderById = new Map(r.map(rid => [rid.id, rid]))
  const linksWithYears = l.map(link => {
    const riderId = typeof link.source === 'object' ? link.source.id : link.source
    const cid = typeof link.target === 'object' ? link.target.id : link.target
    const rider = riderById.get(riderId)
    const label = rider ? rider.label : ''
    const allYears = getRiderSeasonsWithConstructor(label, cid)
    const years = allYears.filter(y => y >= minYear && y <= maxYear)
    return { ...link, years }
  })
  return { riders: r, links: linksWithYears, getRidersForConstructor: getRiders }
}

/**
 * Network for [minYear, maxYear] (who appears and which links) but rider/constructor stats
 * (championships, wins, races) are from all history up to maxYear [MIN_YEAR, maxYear].
 * Links include .years in [minYear, maxYear] for timeline/play.
 * linksAllHistorical: same nodes, but every rider–constructor link that ever existed (full .years).
 */
export function getNetworkForYearRangeWithLinkYearsAndHistoricalStats (minYear, maxYear) {
  const rangeNetwork = getNetworkForYearRangeWithLinkYears(minYear, maxYear)
  const constructorList = getConstructorsForYearRangeWithHistoricalStats(minYear, maxYear)
  const datasetStats = mainDataset.filter((s) => s.year >= MIN_YEAR && s.year <= maxYear)
  const { riders: rFull, links: lFull } = buildNetwork(datasetStats, constructorList)
  const linkKey = (l) => `${typeof l.source === 'object' ? l.source.id : l.source}-${typeof l.target === 'object' ? l.target.id : l.target}`
  const yearsByKey = new Map(rangeNetwork.links.map((l) => [linkKey(l), l.years]))
  const keysInRange = new Set(yearsByKey.keys())
  const filteredLinks = lFull
    .filter((l) => keysInRange.has(linkKey(l)))
    .map((l) => ({ ...l, years: yearsByKey.get(linkKey(l)) }))
  const riderIdsInRange = new Set(filteredLinks.map((l) => (typeof l.source === 'object' ? l.source.id : l.source)))
  const filteredRiders = rFull.filter((r) => riderIdsInRange.has(r.id))
  const rangeRiderById = new Map(rangeNetwork.riders.map((r) => [r.id, r]))
  const ridersWithInRangeStats = filteredRiders.map((r) => {
    const rr = rangeRiderById.get(r.id)
    return {
      ...r,
      winsInRange: rr?.wins ?? 0,
      champsInRange: rr?.champs ?? 0,
      totalRacesInRange: rr?.totalRaces ?? 0,
      winsByConstructorInRange: rr?.winsByConstructor ?? {},
      champsByConstructorInRange: rr?.champsByConstructor ?? {},
      racesByConstructorInRange: rr?.racesByConstructor ?? {},
    }
  })
  const cidSet = new Set(constructorList.map((c) => c.id))
  const riderById = new Map(ridersWithInRangeStats.map((r) => [r.id, r]))
  const riderOrder = new Map(ridersWithInRangeStats.map((r, i) => [r.id, i]))
  // All historical links: same rider/constructor set, but every rider–constructor pair that ever existed (full .years)
  // The full-history network is built once at load; its links are the same pairs, so filter those.
  const linksAllHistorical = links
    .filter((l) => {
      const rid = typeof l.source === 'object' ? l.source.id : l.source
      const cid = typeof l.target === 'object' ? l.target.id : l.target
      return riderIdsInRange.has(rid) && cidSet.has(cid)
    })
    .map((l) => {
      const riderId = typeof l.source === 'object' ? l.source.id : l.source
      const cid = typeof l.target === 'object' ? l.target.id : l.target
      const rider = riderById.get(riderId)
      const allYears = getRiderSeasonsWithConstructor(rider?.label ?? '', cid)
      // Plain ids: a simulation elsewhere may have swapped the shared links' ends for node objects.
      return { ...l, source: riderId, target: cid, years: allYears }
    })
    // Same order as a rebuild would give (it feeds the layout): riders as listed, each rider's
    // constructors already in order of first appearance. The sort is stable.
    .sort((a, b) => riderOrder.get(a.source) - riderOrder.get(b.source))
  // Links up to max year: same set but .years capped at maxYear; only include if they rode together in some year <= maxYear
  const linksUpToMaxYear = linksAllHistorical
    .map((l) => ({ ...l, years: (l.years || []).filter((y) => y <= maxYear) }))
    .filter((l) => l.years.length > 0)
  const getRiders = (constructorId) => getRidersForConstructor(constructorId, datasetStats, cidSet)
  return {
    riders: ridersWithInRangeStats,
    links: filteredLinks,
    linksAllHistorical,
    linksUpToMaxYear,
    getRidersForConstructor: getRiders,
  }
}

export { riders, links, getRidersForConstructor }

/**
 * MotoGP Constructor Data — derived from motogp_dataset.json (single source of truth)
 *
 * All constructor list, totals, and CURRENT_YEAR are computed from the main dataset.
 * Meta (country, color) for display: extend CONSTRUCTOR_META as needed.
 */

import rawDataset from './motogp_dataset.json'
import { slug } from './slug.js'
import { BRAND_COLORS } from './constructorColors.js'

/** Seasons array: support both { seasons: [...] } and raw array. */
const mainDataset = Array.isArray(rawDataset) ? rawDataset : (rawDataset.seasons || [])

/** Display meta for constructors: country (ISO), color (hex fill), colorDark (hex for stroke/label). 5x contrast. */
const CONSTRUCTOR_META = {
  ajs:            { country: 'UK',  color: '#91ec8f', colorDark: '#040603' },
  aprilia:        { country: 'ITA', color: '#ff0d26', colorDark: '#0f0001' },
  bmw:            { country: 'GER', color: '#00b8ff', colorDark: '#00060b' },
  bsa:            { country: 'UK',  color: '#ff1c52', colorDark: '#0d0103' },
  bianchi:        { country: 'ITA', color: '#7affff', colorDark: '#020605' },
  bitza:          { country: 'UK',  color: '#b5d3f1', colorDark: '#040507' },
  cagiva:         { country: 'ITA', color: '#df0003', colorDark: '#110000' },
  dkw:            { country: 'GER', color: '#d2f0ff', colorDark: '#050506' },
  ducati:         { country: 'ITA', color: '#ff363e', colorDark: '#0d0102' },
  gilera:         { country: 'ITA', color: '#fff94e', colorDark: '#070501' },
  honda:          { country: 'JPN', color: '#ff0000', colorDark: '#110000' },
  horex:          { country: 'GER', color: '#a3c0dd', colorDark: '#040507' },
  husqvarna:      { country: 'SWE', color: '#30467b', colorDark: '#030508' },
  kawasaki:       { country: 'JPN', color: '#afff41', colorDark: '#040601' },
  konig:          { country: 'GER', color: '#ffe20a', colorDark: '#080500' },
  ktm:            { country: 'AUT', color: '#ffb800', colorDark: '#090400' },
  matchless:      { country: 'UK',  color: '#ff0035', colorDark: '#100002' },
  'moto-guzzi':   { country: 'ITA', color: '#d98c52', colorDark: '#070403' },
  mv:             { country: 'ITA', color: '#ff0031', colorDark: '#100002', strokeColor: '#C0C0C0' },
  norton:         { country: 'UK',  color: '#dea820', colorDark: '#0d0b04', strokeColor: '#D4AF37' },
  paton:          { country: 'ITA', color: '#b6ffb1', colorDark: '#040604' },
  'phoenix-jap':  { country: 'UK',  color: '#e4ab72', colorDark: '#050504' },
  rudge:          { country: 'UK',  color: '#b3987d', colorDark: '#040507' },
  'rudge-whitworth': { country: 'UK', color: '#b3987d', colorDark: '#040507' },
  suzuki:         { country: 'JPN', color: '#005bff', colorDark: '#000510' },
  'team-roberts': { country: 'USA', color: '#ffff30', colorDark: '#060501' },
  triumph:        { country: 'UK',  color: '#ff0000', colorDark: '#110000' },
  velocette:      { country: 'UK',  color: '#dea820', colorDark: '#0d0b04', strokeColor: '#D4AF37' },
  vincent:        { country: 'UK',  color: '#5d8aa2', colorDark: '#0d1216' },
  yamaha:         { country: 'JPN', color: '#136eff', colorDark: '#010511' },
}

/** Very dark shade of a fill (for icons and labels drawn on it): 12% of the colour on black. */
function shadeOf (hex) {
  const n = parseInt(hex.slice(1), 16)
  const ch = (v) => Math.round(v * 0.12).toString(16).padStart(2, '0')
  return `#${ch((n >> 16) & 255)}${ch((n >> 8) & 255)}${ch(n & 255)}`
}

/** Build constructor aggregates from a dataset (premier class only). Default: full mainDataset. */
function buildConstructors (dataset = mainDataset) {
  const byId = new Map() // id -> { name, wins, champs, years: Set, yearsWon: Set }

  for (const season of dataset) {
    const year = season.year
    if (!year || !season.constructors) continue

    for (const c of season.constructors) {
      const id = slug(c.name)
      if (!byId.has(id)) {
        byId.set(id, {
          name: c.name,
          wins: 0,
          champs: 0,
          races: 0,
          years: new Set(),
          yearsWon: new Set(),
          types: new Set(),
        })
      }
      const rec = byId.get(id)
      if (c.type) rec.types.add(c.type)
      rec.wins += c.wins || 0
      rec.races += season.races || 0
      rec.years.add(year)
      if (c.championship_position === 1) {
        rec.champs += 1
        rec.yearsWon.add(year)
      }
    }
  }

  /** Consecutive year segments */
  function segments (years) {
    const arr = Array.from(years).sort((a, b) => a - b)
    if (arr.length === 0) return []
    const out = []
    let start = arr[0]
    let end = arr[0]
    for (let i = 1; i < arr.length; i++) {
      if (arr[i] === end + 1) {
        end = arr[i]
      } else {
        out.push([start, end])
        start = arr[i]
        end = arr[i]
      }
    }
    out.push([start, end])
    return out
  }

  const maxYear = dataset.length ? Math.max(...dataset.map(s => s.year).filter(Boolean), 1949) : 1949
  // Brand colours (constructorColors.js) win over the legacy fills, so the explorer, the story
  // charts and the season snapshots show each maker in the same colour.
  const meta = (id) => {
    const base = CONSTRUCTOR_META[id] || { country: '—', color: '#608090', colorDark: '#304050' }
    const brand = BRAND_COLORS[id]
    return brand ? { ...base, color: brand, colorDark: shadeOf(brand) } : base
  }

  const list = Array.from(byId.entries())
    .map(([id, rec]) => {
      const m = meta(id)
      return {
      id,
      name: rec.name,
      country: m.country,
      wins: rec.wins,
      races: rec.races,
      champion: rec.champs > 0,
      champs: rec.champs,
      color: m.color,
      colorDark: m.colorDark,
      strokeColor: m.strokeColor,
      segments: segments(rec.years),
      types: Array.from(rec.types),
    }
    })
    .sort((a, b) => b.wins - a.wins)

  list.forEach((c, i) => { c.rank = i + 1 })
  return list
}

export const constructors = buildConstructors()
export const CURRENT_YEAR = mainDataset.length
  ? Math.max(...mainDataset.map(s => s.year))
  : 2025

export const MIN_YEAR = mainDataset.length
  ? Math.min(...mainDataset.map(s => s.year))
  : 1949

/**
 * Build constructors for a year range (inclusive).
 * Returns only manufacturers who competed in at least one season within [minYear, maxYear].
 * Use this for all filtered views when a year/range is selected.
 */
export function getConstructorsForYearRange (minYear, maxYear) {
  const seasonsInRange = mainDataset.filter(
    (s) => s.year != null && s.year >= minYear && s.year <= maxYear
  )
  return buildConstructors(seasonsInRange)
}

/**
 * Same as getConstructorsForYearRange but each constructor's wins, champs, races are computed
 * from all historical data up to maxYear [MIN_YEAR, maxYear], not just [minYear, maxYear].
 * Use when you want to show "career to date" stats for the visible (in-range) constructors.
 */
export function getConstructorsForYearRangeWithHistoricalStats (minYear, maxYear) {
  const seasonsInRange = mainDataset.filter(
    (s) => s.year != null && s.year >= minYear && s.year <= maxYear
  )
  const inRangeList = buildConstructors(seasonsInRange)
  const idsInRange = new Set(inRangeList.map((c) => c.id))
  const seasonsForStats = mainDataset.filter(
    (s) => s.year != null && s.year >= MIN_YEAR && s.year <= maxYear
  )
  const withHistorical = buildConstructors(seasonsForStats).filter((c) => idsInRange.has(c.id))
  const inRangeById = new Map(inRangeList.map((c) => [c.id, c]))
  return withHistorical.map((c) => ({
    ...c,
    winsInRange: inRangeById.get(c.id)?.wins ?? 0,
    champsInRange: inRangeById.get(c.id)?.champs ?? 0,
    racesInRange: inRangeById.get(c.id)?.races ?? 0,
  }))
}

/** Per-year overview for timeline brush: { year, value } (value = constructor count). */
export function getYearsOverview () {
  return mainDataset
    .filter(s => s.year != null)
    .map(s => ({ year: s.year, value: (s.constructors || []).length }))
    .sort((a, b) => a.year - b.year)
}

/**
 * Factory constructors that competed in a given season (constructor had type === 'factory' in that year).
 * Returns [{ id, name }, ...] for use in story-5 single-season single-constructor chart.
 */
export function getFactoryConstructorsForSeason (year) {
  const season = mainDataset.find((s) => s.year === year)
  if (!season?.constructors) return []
  return season.constructors
    .filter((c) => (c.type || '').toLowerCase() === 'factory')
    .map((c) => ({ id: slug(c.name), name: c.name }))
}

/**
 * Type (factory | privateer | …) for a constructor in a given season, from dataset.
 * Returns null if that constructor did not appear in that year.
 */
export function getConstructorTypeForYear (constructorId, year) {
  if (constructorId == null || year == null) return null
  const season = mainDataset.find((s) => s.year === year)
  if (!season?.constructors) return null
  const c = season.constructors.find((x) => slug(x.name) === constructorId)
  if (!c) return null
  const t = (c.type || '').trim()
  return t || null
}

/** Years when this constructor won the constructor championship (position 1). */
export function getConstructorChampionshipYears (constructorId) {
  if (!constructorId) return []
  const years = []
  for (const season of mainDataset) {
    if (!season.year || !season.constructors) continue
    for (const c of season.constructors) {
      if (slug(c.name) === constructorId && c.championship_position === 1) {
        years.push(season.year)
        break
      }
    }
  }
  return years.sort((a, b) => a - b)
}

/** Derived totals — computed from the main dataset */
export const totals = {
  constructors: constructors.length,
  champions: constructors.filter(c => c.champion).length,
  wins: constructors.reduce((s, c) => s + c.wins, 0),
  seasons: CURRENT_YEAR - MIN_YEAR + 1,
}

/** Constructors' champion id (`slug(name)`) for each season. */
export const constructorChampionByYear = new Map(
  mainDataset.flatMap((s) => {
    const c = (s.constructors || []).find((x) => x.championship_position === 1)
    return c && s.year ? [[s.year, slug(c.name)]] : []
  })
)

/** Riders' champion of each season: year -> { name, constructorId } (the bike they won it on). */
export const riderChampionByYear = new Map(
  mainDataset.flatMap((s) => {
    for (const c of s.constructors || []) {
      const r = (c.riders || []).find((x) => x.championship_position === 1)
      if (r && s.year) return [[s.year, { name: r.name, constructorId: slug(c.name) }]]
    }
    return []
  })
)

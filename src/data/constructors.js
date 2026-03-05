/**
 * MotoGP Constructor Data — derived from motogp_dataset.json (single source of truth)
 *
 * All constructor list, totals, and CURRENT_YEAR are computed from the main dataset.
 * Meta (country, color) for display: extend CONSTRUCTOR_META as needed.
 */

import rawDataset from './motogp_dataset.json'
import { slug } from './slug.js'

/** Seasons array: support both { seasons: [...] } and raw array. */
const mainDataset = Array.isArray(rawDataset) ? rawDataset : (rawDataset.seasons || [])

/** Display meta for constructors: country (ISO), color (hex fill), colorDark (hex for stroke/label). Id must match slug from name. */
const CONSTRUCTOR_META = {
  ajs:            { country: 'UK',  color: '#4B7A4A', colorDark: '#274226' },
  aprilia:        { country: 'ITA', color: '#E20714', colorDark: '#7c040b' },
  bmw:            { country: 'GER', color: '#0066b1', colorDark: '#003d6b' },
  bsa:            { country: 'UK',  color: '#c8102e', colorDark: '#7a0a1c' },
  bianchi:        { country: 'ITA', color: '#50c8a7', colorDark: '#2c6e5c' },
  bitza:          { country: 'UK',  color: '#607080', colorDark: '#304050' },
  cagiva:         { country: 'ITA', color: '#8b0002', colorDark: '#610001' },
  dkw:            { country: 'GER', color: '#708090', colorDark: '#404850' },
  ducati:         { country: 'ITA', color: '#CC1D21', colorDark: '#7A0D10' },
  gilera:         { country: 'ITA', color: '#D4AF37', colorDark: '#8B6914' },
  honda:          { country: 'JPN', color: '#CC0000', colorDark: '#8B0000' },
  horex:          { country: 'GER', color: '#5a6a7a', colorDark: '#304050' },
  husqvarna:      { country: 'SWE', color: '#1e2c4d', colorDark: '#151f36' },
  kawasaki:       { country: 'JPN', color: '#69BD27', colorDark: '#3a6815' },
  konig:          { country: 'GER', color: '#dd8606', colorDark: '#7a4a03' },
  ktm:            { country: 'AUT', color: '#FF6600', colorDark: '#8c3800' },
  matchless:      { country: 'UK',  color: '#e8001c', colorDark: '#80000f' },
  motoguzzi:      { country: 'ITA', color: '#7a4f2e', colorDark: '#4a3020' },
  mv:             { country: 'ITA', color: '#B3001B', colorDark: '#6B0010', strokeColor: '#C0C0C0' },
  norton:         { country: 'UK',  color: '#8B6914', colorDark: '#5C4A1A', strokeColor: '#D4AF37' },
  paton:          { country: 'ITA', color: '#60935d', colorDark: '#355133' },
  'phoenix-jap':  { country: 'UK',  color: '#806040', colorDark: '#404030' },
  rudge:          { country: 'UK',  color: '#6a5a4a', colorDark: '#304050' },
  'rudge-whitworth': { country: 'UK', color: '#6a5a4a', colorDark: '#304050' },
  suzuki:         { country: 'JPN', color: '#0033A0', colorDark: '#00205E' },
  'team-roberts': { country: 'USA', color: '#efe529', colorDark: '#837e17' },
  triumph:        { country: 'UK',  color: '#cc0000', colorDark: '#8B0000' },
  velocette:      { country: 'UK',  color: '#8B6914', colorDark: '#5C4A1A', strokeColor: '#D4AF37' },
  vincent:        { country: 'UK',  color: '#3d5a6a', colorDark: '#304050' },
  yamaha:         { country: 'JPN', color: '#0A3BAF', colorDark: '#042070' },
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
  const meta = (id) => CONSTRUCTOR_META[id] || { country: '—', color: '#608090', colorDark: '#304050' }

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

/** Per-year overview for timeline brush: { year, value } (value = constructor count). */
export function getYearsOverview () {
  return mainDataset
    .filter(s => s.year != null)
    .map(s => ({ year: s.year, value: (s.constructors || []).length }))
    .sort((a, b) => a.year - b.year)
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

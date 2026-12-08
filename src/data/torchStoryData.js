/**
 * Data helpers for "The Torch Passes" story charts.
 * Reads from motogp_dataset.json. Handles missing years gracefully.
 */

import rawDataset from './motogp_dataset.json'
import { getNationality, getNationalityColor } from './torchNationality.js'

const seasons = Array.isArray(rawDataset) ? rawDataset : (rawDataset?.seasons || [])

/** @param {number} startYear @param {number} endYear */
function seasonsInRange(startYear, endYear) {
  return seasons.filter((s) => s.year != null && s.year >= startYear && s.year <= endYear)
}

/**
 * Chapter 1: Constructor wins 1949–1952. Returns { name, wins, nationality, color } sorted by wins desc.
 */
export function getConstructorWins1949_1952() {
  const range = seasonsInRange(1949, 1952)
  const byName = new Map()
  for (const s of range) {
    for (const c of s.constructors || []) {
      const name = c.name
      const add = c.wins || 0
      if (!byName.has(name)) byName.set(name, 0)
      byName.set(name, byName.get(name) + add)
    }
  }
  return Array.from(byName.entries())
    .filter(([, w]) => w > 0)
    .map(([name, wins]) => ({
      name,
      wins,
      nationality: getNationality(name),
      color: getNationalityColor(name),
    }))
    .sort((a, b) => b.wins - a.wins)
}

/**
 * Chapter 2: Wins by year and nationality 1953–1957. Returns { year, British, Italian, Other } per year.
 */
export function getWinsByYearByNationality1953_1957() {
  const range = seasonsInRange(1953, 1957)
  return range.map((s) => {
    const buckets = { British: 0, Italian: 0, Other: 0 }
    for (const c of s.constructors || []) {
      const nat = getNationality(c.name)
      const w = c.wins || 0
      if (nat in buckets) buckets[nat] += w
      else buckets.Other += w
    }
    return { year: s.year, ...buckets }
  })
}

/**
 * Chapter 3: MV Agusta and Honda wins per year 1958–1973. Returns { year, mvAgusta, honda }.
 */
export function getMVandHondaWins1958_1973() {
  const range = seasonsInRange(1958, 1973)
  return range.map((s) => {
    let mvAgusta = 0
    let honda = 0
    for (const c of s.constructors || []) {
      if (c.name === 'MV Agusta') mvAgusta += c.wins || 0
      if (c.name === 'Honda') honda += c.wins || 0
    }
    return { year: s.year, mvAgusta, honda }
  })
}

/**
 * Chapter 4: European vs Japanese wins per year 1970–1990. Returns { year, european, japanese }.
 * European = British + Italian + Other. Only years present in dataset have data.
 */
export function getEuropeanVsJapaneseWins1970_1990() {
  const range = seasonsInRange(1970, 1990)
  return range.map((s) => {
    let european = 0
    let japanese = 0
    for (const c of s.constructors || []) {
      const nat = getNationality(c.name)
      const w = c.wins || 0
      if (nat === 'Japanese') japanese += w
      else european += w
    }
    return { year: s.year, european, japanese }
  })
}

/**
 * Chapter 5: Constructor wins in MotoGP era (2002–present). Dataset may not include these years yet.
 * Returns { name, wins, nationality, color } sorted by wins desc. Empty if no data.
 */
export function getConstructorWinsMotoGPEra() {
  const currentYear = seasons.length ? Math.max(...seasons.map((s) => s.year)) : 2025
  const startYear = 2002
  if (currentYear < startYear) return []
  const range = seasonsInRange(startYear, currentYear)
  const byName = new Map()
  for (const s of range) {
    for (const c of s.constructors || []) {
      const name = c.name
      const add = c.wins || 0
      if (!byName.has(name)) byName.set(name, 0)
      byName.set(name, byName.get(name) + add)
    }
  }
  return Array.from(byName.entries())
    .filter(([, w]) => w > 0)
    .map(([name, wins]) => ({
      name,
      wins,
      nationality: getNationality(name),
      color: getNationalityColor(name),
    }))
    .sort((a, b) => b.wins - a.wins)
}

/**
 * Story 1: Wins per year by nation 1949–1957. Returns { year, British, Italian, Other }.
 */
export function getWinsByNation1949_1957() {
  const range = seasonsInRange(1949, 1957)
  return range.map((s) => {
    const buckets = { British: 0, Italian: 0, Other: 0 }
    for (const c of s.constructors || []) {
      const nat = getNationality(c.name)
      const w = c.wins || 0
      if (nat in buckets) buckets[nat] += w
      else buckets.Other += w
    }
    // Constructors' champion and the bucket it falls in (for the "Title winner" view).
    const champion = (s.constructors || []).find((c) => c.championship_position === 1)?.name ?? null
    const champNat = champion ? getNationality(champion) : null
    const championKey = champion ? (champNat in buckets ? champNat : 'Other') : null
    return { year: s.year, ...buckets, champion, championKey }
  })
}

const ITALIAN_WAR_NAMES = ['Gilera', 'MV Agusta', 'Moto Guzzi']

/**
 * Story 1: Wins per constructor per season 1953–1957. Returns { year, constructors: { [name]: wins } }.
 */
export function getConstructorWinsPerSeason1953_1957() {
  const range = seasonsInRange(1953, 1957)
  return range.map((s) => {
    const constructors = /** @type {Record<string, number>} */ ({})
    for (const c of s.constructors || []) {
      const w = c.wins || 0
      if (w > 0) constructors[c.name] = w
    }
    return { year: s.year, constructors }
  })
}

/**
 * Story 2: All constructor wins per season 1958–1973 for streamgraph/stacked bar.
 * Returns array of { year, ...constructorWins } and list of constructor names.
 */
export function getAllConstructorWinsPerSeason1958_1973() {
  const range = seasonsInRange(1958, 1973)
  const names = new Set(/** @type {string[]} */ ([]))
  const rows = range.map((s) => {
    const row = /** @type {Record<string, number>} */ { year: s.year }
    for (const c of s.constructors || []) {
      const w = c.wins || 0
      if (w > 0) {
        names.add(c.name)
        row[c.name] = w
      }
    }
    // Constructors' champion (not a constructor-name key, so it never joins the stack).
    row.champion = (s.constructors || []).find((c) => c.championship_position === 1)?.name ?? null
    return row
  })
  return { data: rows, constructorNames: Array.from(names) }
}

/**
 * Story 2: MV Agusta vs others (1958–1967). Returns { year, mvAgusta, others }.
 */
export function getMVvsOthers1958_1967() {
  const range = seasonsInRange(1958, 1967)
  return range.map((s) => {
    let mvAgusta = 0
    let total = 0
    for (const c of s.constructors || []) {
      const w = c.wins || 0
      total += w
      if (c.name === 'MV Agusta') mvAgusta += w
    }
    return { year: s.year, mvAgusta, others: total - mvAgusta }
  })
}

const JAPANESE_NAMES = ['Honda', 'Yamaha', 'Suzuki', 'Kawasaki']

/**
 * Premier-class engine type by constructor. Yamaha, Suzuki, Kawasaki and König won only on two-strokes
 * (first two-stroke 500cc win: Suzuki, 1971 Ulster GP). Honda raced four-strokes (RC181 1966–67, NR500
 * 1979–81) until the NS500 two-stroke in 1982. Everyone else (MV Agusta, Norton, Linto…) is four-stroke.
 */
const TWO_STROKE_MAKERS = ['Yamaha', 'Suzuki', 'Kawasaki', 'König']
function isTwoStroke(constructorName, year) {
  if (TWO_STROKE_MAKERS.includes(constructorName)) return true
  if (constructorName === 'Honda') return year >= 1982 && year <= 2001
  return false
}

/**
 * Story 3: Four-stroke vs two-stroke wins 1970–1978 (inferred from constructor + year).
 */
export function getFourStrokeVsTwoStrokeWins1970_1978() {
  const range = seasonsInRange(1970, 1978)
  return range.map((s) => {
    let fourStroke = 0
    let twoStroke = 0
    for (const c of s.constructors || []) {
      const w = c.wins || 0
      if (isTwoStroke(c.name, s.year)) twoStroke += w
      else fourStroke += w
    }
    return { year: s.year, fourStroke, twoStroke }
  })
}

/**
 * Story 3: Honda, Yamaha, Suzuki, Kawasaki wins per season 1974–2001.
 * Returns { data: { year, Honda, Yamaha, Suzuki, Kawasaki }[], names }.
 */
export function getJapaneseConstructorWinsPerSeason1974_2001() {
  const range = seasonsInRange(1974, 2001)
  const data = range.map((s) => {
    const row = { year: s.year, Honda: 0, Yamaha: 0, Suzuki: 0, Kawasaki: 0 }
    for (const c of s.constructors || []) {
      const w = c.wins || 0
      if (w > 0 && JAPANESE_NAMES.includes(c.name)) row[c.name] = w
    }
    // Constructors' champion (kept off the stack keys; used for the "Title winner" view).
    row.champion = (s.constructors || []).find((c) => c.championship_position === 1)?.name ?? null
    return row
  })
  return { data, names: JAPANESE_NAMES }
}

/**
 * Story 4: Per-season wins per constructor 2002–present. For horizontal bar or dot plot.
 * Returns { data: { year, constructors: { [name]: wins } }[], constructorNames }.
 */
export function getMotoGPConstructorWinsPerSeason2002() {
  const currentYear = seasons.length ? Math.max(...seasons.map((s) => s.year)) : 2025
  const range = seasonsInRange(2002, currentYear)
  const constructorNames = new Set(/** @type {string[]} */ ([]))
  const data = range.map((s) => {
    const constructors = /** @type {Record<string, number>} */ ({})
    for (const c of s.constructors || []) {
      const w = c.wins || 0
      if (w > 0) {
        constructors[c.name] = w
        constructorNames.add(c.name)
      }
    }
    const champion = (s.constructors || []).find((c) => c.championship_position === 1)?.name ?? null
    return { year: s.year, constructors, champion }
  })
  return { data, constructorNames: Array.from(constructorNames) }
}

/**
 * Story 4: Wins share per constructor per season 2015–present (proxy for points share).
 * Returns { data: { year, shares: { [name]: 0..1 } }[] }.
 */
export function getConstructorWinsSharePerSeason2015() {
  const currentYear = seasons.length ? Math.max(...seasons.map((s) => s.year)) : 2025
  const range = seasonsInRange(2015, currentYear)
  const data = range.map((s) => {
    let total = 0
    const wins = /** @type {Record<string, number>} */ ({})
    for (const c of s.constructors || []) {
      const w = c.wins || 0
      wins[c.name] = w
      total += w
    }
    const shares = /** @type {Record<string, number>} */ ({})
    for (const [name, w] of Object.entries(wins)) {
      shares[name] = total > 0 ? w / total : 0
    }
    // Constructors' champion (not necessarily the most race wins, e.g. 2020).
    const champion = (s.constructors || []).find((c) => c.championship_position === 1)?.name ?? null
    return { year: s.year, shares, total, champion }
  })
  return data
}

export { getNationality, getNationalityColor } from './torchNationality.js'

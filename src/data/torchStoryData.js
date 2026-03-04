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

export { getNationality, getNationalityColor } from './torchNationality.js'

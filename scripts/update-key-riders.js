/**
 * Compute key_riders from motogp_dataset.json and update constructor_descriptions.json.
 * Source of truth: dataset. Output: wins, seasons (distinct years), championships (rider titles with this constructor).
 */

import { readFileSync, writeFileSync } from 'fs'
import { fileURLToPath } from 'url'
import { dirname, join } from 'path'
const __dirname = dirname(fileURLToPath(import.meta.url))
const root = join(__dirname, '..')

const rawDataset = JSON.parse(readFileSync(join(root, 'src/data/motogp_dataset.json'), 'utf8'))
const seasons = Array.isArray(rawDataset) ? rawDataset : (rawDataset.seasons || [])

const descriptionsPath = join(root, 'src/data/constructor_descriptions.json')
const descriptions = JSON.parse(readFileSync(descriptionsPath, 'utf8'))

/** Constructor names that appear in the dataset (use exact name for matching). */
const constructorNamesInDataset = new Set()
for (const season of seasons) {
  if (!season.constructors) continue
  for (const c of season.constructors) {
    constructorNamesInDataset.add(c.name)
  }
}

/** rider name -> { wins, seasonYears: Set, championshipYears: [] } per constructor name */
const byConstructor = new Map()

for (const season of seasons) {
  const year = season.year
  if (!year || !season.constructors) continue
  for (const c of season.constructors) {
    const cname = c.name
    if (!byConstructor.has(cname)) byConstructor.set(cname, new Map())
    const riders = byConstructor.get(cname)
    for (const r of c.riders || []) {
      const name = (r.name || 'Unknown').trim()
      if (!name) continue
      if (!riders.has(name)) {
        riders.set(name, { wins: 0, seasonYears: new Set(), championshipYears: [] })
      }
      const rec = riders.get(name)
      rec.wins += r.wins || 0
      rec.seasonYears.add(year)
      if (r.championship_position === 1) rec.championshipYears.push(year)
    }
  }
}

/** Build key_riders array for a constructor: only riders with at least 1 win, sorted by wins desc. */
function getKeyRiders(constructorName) {
  const riders = byConstructor.get(constructorName)
  if (!riders) return []
  const list = []
  for (const [name, rec] of riders) {
    if (rec.wins < 1) continue
    list.push({
      name,
      wins: rec.wins,
      seasons: rec.seasonYears.size,
      championships: rec.championshipYears.length,
    })
  }
  list.sort((a, b) => b.wins - a.wins)
  return list
}

let updated = 0
const constructors = descriptions.constructors || {}
for (const cname of Object.keys(constructors)) {
  if (!constructorNamesInDataset.has(cname)) continue
  const keyRiders = getKeyRiders(cname)
  const prev = constructors[cname].key_riders
  const prevLen = Array.isArray(prev) ? prev.length : 0
  // Only replace when dataset has at least one rider with wins; otherwise keep existing key_riders
  if (keyRiders.length > 0) {
    constructors[cname].key_riders = keyRiders
    if (keyRiders.length !== prevLen || JSON.stringify(keyRiders) !== JSON.stringify(prev)) {
      updated++
      console.log(cname + ': ' + (prevLen || 0) + ' -> ' + keyRiders.length + ' key riders')
    }
  }
}

writeFileSync(descriptionsPath, JSON.stringify(descriptions, null, 2) + '\n', 'utf8')
console.log('Updated', updated, 'constructors in constructor_descriptions.json')

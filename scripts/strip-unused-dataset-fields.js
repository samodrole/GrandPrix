/**
 * One-off script: strip unused fields from motogp_dataset.json.
 * Used by: constructors.js, winsTimeline.js, torchStoryData.js, network.js
 * Only these are read from the dataset:
 *   Root: seasons (dataset_meta is never read)
 *   Season: year, races, constructors (championship_class, summary never read)
 *   Constructor: name, championship_position, wins, riders, type (nationality from torchNationality by name)
 *   Rider: name, championship_position, wins, rode_for_champion_constructor?, podiums?
 *          (manufacturer, line_style never read — lineStyle is computed in network.js)
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const datasetPath = path.join(__dirname, '../src/data/motogp_dataset.json')

const raw = JSON.parse(fs.readFileSync(datasetPath, 'utf8'))

// Remove root-level metadata (not used by app)
delete raw.dataset_meta

const seasons = Array.isArray(raw) ? raw : (raw.seasons || [])
for (const season of seasons) {
  delete season.championship_class
  delete season.summary
  if (!season.constructors) continue
  for (const c of season.constructors) {
    delete c.nationality
    if (!c.riders) continue
    for (const r of c.riders) {
      delete r.manufacturer
      delete r.line_style
    }
  }
}

fs.writeFileSync(datasetPath, JSON.stringify(raw, null, 2), 'utf8')
console.log('Stripped unused fields from motogp_dataset.json')
const newSize = fs.statSync(datasetPath).size
console.log('New size:', (newSize / 1024).toFixed(1), 'KB')

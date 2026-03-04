/**
 * Cumulative Race Win Keypoints — computed from motogp_dataset.json
 *
 * Each constructor gets [year, cumulativeWins] keypoints from the main dataset.
 * interpolateWins(id) returns per-year points for the Wins Over Time chart.
 */

import rawDataset from './motogp_dataset.json'
import { slug } from './slug.js'

const mainDataset = Array.isArray(rawDataset) ? rawDataset : (rawDataset.seasons || [])

/** Build cumulative wins per constructor per year from main dataset */
function buildWinKeypoints () {
  const byId = new Map() // id -> [ [year, cumulativeWins], ... ]
  const yearsOrdered = [...new Set(mainDataset.map(s => s.year).filter(Boolean))].sort((a, b) => a - b)
  const running = new Map() // id -> cumulative wins so far

  for (const year of yearsOrdered) {
    const seasonData = mainDataset.find(s => s.year === year)
    if (!seasonData?.constructors) continue

    for (const c of seasonData.constructors) {
      const id = slug(c.name)
      const add = c.wins || 0
      const cum = (running.get(id) || 0) + add
      running.set(id, cum)
      if (!byId.has(id)) byId.set(id, [])
      byId.get(id).push([year, cum])
    }
  }

  const keypoints = {}
  for (const [id, points] of byId) {
    if (points.length) keypoints[id] = points
  }
  return keypoints
}

export const winKeypoints = buildWinKeypoints()

/**
 * Interpolates keypoints into per-year data points for charting.
 * @param {string} id - constructor id
 * @returns {{ year: number, wins: number }[]}
 */
export function interpolateWins (id) {
  const keys = winKeypoints[id]
  if (!keys || keys.length === 0) return []
  const pts = []
  for (let i = 0; i < keys.length - 1; i++) {
    const [y0, v0] = keys[i]
    const [y1, v1] = keys[i + 1]
    for (let yr = y0; yr < y1; yr++) {
      pts.push({ year: yr, wins: v0 + (v1 - v0) * (yr - y0) / (y1 - y0) })
    }
  }
  const last = keys[keys.length - 1]
  pts.push({ year: last[0], wins: last[1] })
  return pts
}

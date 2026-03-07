/**
 * Nationality mapping for "The Torch Passes" story — color-coding constructors.
 * Used consistently across all story charts.
 */

const BRITISH = ['Norton', 'AJS', 'Matchless', 'BSA', 'Velocette', 'Vincent']
const ITALIAN = ['Gilera', 'MV Agusta', 'Ducati', 'Moto Guzzi', 'Mondial', 'Bianchi', 'Paton', 'Linto']
const JAPANESE = ['Honda', 'Yamaha', 'Suzuki', 'Kawasaki']

const BY_NAME = new Map()
;[...BRITISH].forEach((n) => BY_NAME.set(n, 'British'))
;[...ITALIAN].forEach((n) => BY_NAME.set(n, 'Italian'))
;[...JAPANESE].forEach((n) => BY_NAME.set(n, 'Japanese'))

/** High-contrast palette: British=teal, Italian=red, Japanese=blue, Other=muted (no red/blue confusion). */
export const NATIONALITY_COLORS = {
  British: '#3D8B99',
  Italian: '#C41E3A',
  Japanese: '#1A5FB4',
  Other: 'rgba(255,255,255,0.5)',
}

/** @param {string} constructorName - e.g. "Norton", "MV Agusta" */
export function getNationality(constructorName) {
  if (!constructorName) return 'Other'
  const n = String(constructorName).trim()
  if (BY_NAME.has(n)) return BY_NAME.get(n)
  if (n === 'MV Agusta') return 'Italian'
  return 'Other'
}

export function getNationalityColor(constructorName) {
  return NATIONALITY_COLORS[getNationality(constructorName)] ?? NATIONALITY_COLORS.Other
}

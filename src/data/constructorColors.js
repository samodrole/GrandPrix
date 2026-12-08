/**
 * One colour per constructor, shared by the story charts, the season snapshots and the explorer.
 *
 * Each colour starts from the maker's own racing colour. Several makers share a hue (Honda,
 * MV Agusta, Gilera and Ducati are all red; Yamaha and Suzuki are both blue), so where two of
 * them meet in the same chart one moves to its second colour:
 *   - MV Agusta and Ducati keep red: "the red machines from Cascina Costa", and Ducati red.
 *   - Honda takes the orange of its Repsol-era factory bikes (1995–2024), because it races MV
 *     Agusta in Chapter II and Ducati in Chapter IV.
 *   - Gilera keeps red, lifted towards rose so it stays apart from MV Agusta in Chapter I.
 *   - Suzuki takes Champion Yellow, its racing yellow, so it is not a second Yamaha blue.
 *   - KTM's orange would match Honda's, so KTM uses the silver-white of its bodywork.
 * Checked on the story's #050505 surface with the dataviz palette validator: every pair that
 * shares a chart is at least ΔE 15 apart for normal vision.
 */

import { slug } from './slug.js'

/** Keyed by constructor id (`slug(name)`). */
export const BRAND_COLORS = {
  ajs: '#C9A227', // black-and-gold 7R and Porcupine → gold
  norton: '#A9B6C4', // Manx Norton silver
  gilera: '#FF5C7A', // Gilera red, shifted to rose (see above)
  mv: '#C8102E', // MV Agusta red
  'moto-guzzi': '#4E9A55', // Guzzi "Legnano" green
  matchless: '#B8A36A', // Matchless gold-on-black, muted
  honda: '#F57C1F', // Repsol Honda orange (see above)
  yamaha: '#3D6FE8', // Yamaha racing blue, lifted for a dark page
  suzuki: '#E8C400', // Suzuki Champion Yellow
  kawasaki: '#6CC24A', // Kawasaki lime green
  ducati: '#E0201B', // Ducati red
  aprilia: '#B07CF0', // Aprilia Racing purple
  ktm: '#BFC5CC', // KTM silver-white (orange is Honda's here)
  cagiva: '#D9534F', // Cagiva red, a shade off MV and Ducati
}

/** Neutral for "Others" and makers without a brand colour. */
export const OTHER_COLOR = 'rgba(255,255,255,0.5)'

/** @param {string} id - constructor id, e.g. "mv", "moto-guzzi" */
export function brandColorById(id) {
  return BRAND_COLORS[id] ?? null
}

/** @param {string} name - constructor name, e.g. "MV Agusta"; "Others" and unknowns get the neutral. */
export function brandColor(name) {
  return BRAND_COLORS[slug(name)] ?? OTHER_COLOR
}

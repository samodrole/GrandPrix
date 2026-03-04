/**
 * Data barrel — single source: motogp_dataset.json
 * All exports are derived from the main dataset. Import from here:
 *   import { constructors, totals, CURRENT_YEAR, interpolateWins, riders, links } from '../data'
 */
export { constructors, totals, CURRENT_YEAR, MIN_YEAR, getConstructorsForYearRange, getYearsOverview, getConstructorChampionshipYears } from './constructors.js'
export { interpolateWins } from './winsTimeline.js'
export {
  riders,
  links,
  getNetworkForYearRange,
  getRiderChampionshipYearsWithConstructor,
  getRiderSeasonsWithConstructor,
} from './network.js'

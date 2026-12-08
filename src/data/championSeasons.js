import { constructors, constructorChampionByYear, riderChampionByYear } from './constructors.js'
import { brandColorById, OTHER_COLOR } from './constructorColors.js'
import { riderIdFromName } from './riderPaths.js'

const byId = new Map(constructors.map((c) => [c.id, c]))
const colorOf = (id) => brandColorById(id) ?? byId.get(id)?.color ?? OTHER_COLOR

/**
 * Every constructors' champion in year order, one entry per season, in the maker's brand colour.
 * `rider` is that season's riders' champion and the bike they won it on; `split` marks the
 * seasons where that bike did not also win the constructors' title.
 */
export const championSeasons = [...constructorChampionByYear.entries()]
  .sort((a, b) => a[0] - b[0])
  .map(([year, id]) => {
    const rc = riderChampionByYear.get(year)
    const rider = rc
      ? {
          id: riderIdFromName(rc.name),
          name: rc.name,
          constructorId: rc.constructorId,
          constructorName: byId.get(rc.constructorId)?.name ?? rc.constructorId,
          color: colorOf(rc.constructorId),
        }
      : null
    return {
      year,
      id,
      name: byId.get(id)?.name ?? id,
      color: colorOf(id),
      rider,
      split: !!rider && rider.constructorId !== id,
    }
  })

export const championSeasonByYear = new Map(championSeasons.map((s) => [s.year, s]))

/** Seasons where the riders' champion's bike did not win the constructors' title. */
export const splitSeasons = championSeasons.filter((s) => s.split)

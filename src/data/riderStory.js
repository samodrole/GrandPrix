/**
 * A rider's career told one season at a time, for Play: who they rode for, the moves between
 * constructors, wins, riders' titles and the constructors' titles their teams took.
 */
import { getRiderPath, formatRange } from './riderPaths.js'
import { riderRows } from './careerIndex.js'
import { constructors, CURRENT_YEAR } from './constructors.js'

const conById = new Map(constructors.map((c) => [c.id, c]))

export function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return n + (s[(v - 20) % 10] || s[v] || s[0])
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

const cache = new Map()

/**
 * Story for a rider id, or null when the rider has no seasons. `beat(year)` describes one season
 * of the story; `stopState(stop, year)` and `stopSoFar(stop, year)` help draw the career path.
 */
export function riderStory(riderId) {
  if (cache.has(riderId)) return cache.get(riderId)
  const path = getRiderPath(riderId)
  const rows = riderRows(riderId)
  if (!path || !rows.length) return null

  const nameOf = (cid) => path.stops.find((s) => s.constructorId === cid)?.name ?? conById.get(cid)?.name ?? cid
  const colorOf = (cid) => conById.get(cid)?.color ?? null
  const byYear = new Map()
  for (const r of rows) {
    if (!byYear.has(r.year)) byYear.set(r.year, [])
    byYear.get(r.year).push(r)
  }
  const years = [...byYear.keys()].sort((a, b) => a - b)
  const from = years[0]
  const to = years[years.length - 1]
  const totalWins = rows.reduce((n, r) => n + r.wins, 0)
  const titleYears = years.filter((y) => byYear.get(y).some((r) => r.riderTitle))
  const firstWinYear = years.find((y) => byYear.get(y).some((r) => r.wins > 0)) ?? null
  // Stops that start in a season (moves and returns), with the stop that came before.
  const stopStarts = new Map()
  path.stops.forEach((stop, i) => {
    for (const [a] of stop.ranges) {
      if (!stopStarts.has(a)) stopStarts.set(a, [])
      stopStarts.get(a).push({ stop, prev: i > 0 ? path.stops[i - 1] : null, firstRange: a === stop.ranges[0][0] })
    }
  })

  function beat(year) {
    const seasonNo = years.filter((y) => y <= year).length
    const winsSoFar = rows.filter((r) => r.year <= year).reduce((n, r) => n + r.wins, 0)
    const titlesSoFar = titleYears.filter((y) => y <= year).length
    const base = { year, seasonNo, seasonCount: years.length, winsSoFar, titlesSoFar, cids: [], riderTitle: false, conTitleCids: [], events: [] }
    if (year < from) {
      const first = byYear.get(from)[0]
      return { ...base, phase: 'before', events: [{ kind: 'note', text: `Debuts in ${from} with ${nameOf(first.cid)}`, color: colorOf(first.cid) }] }
    }
    if (year > to) {
      const events = [{ kind: 'note', text: `Career over after ${to}` }]
      events.push({ kind: 'wins', text: `${plural(totalWins, 'win')} · ${plural(titleYears.length, "riders' title")} · ${plural(path.constructorCount, 'constructor')}` })
      return { ...base, phase: 'after', events }
    }
    const season = byYear.get(year)
    if (!season) {
      return { ...base, phase: 'gap', events: [{ kind: 'note', text: 'No premier-class starts this season' }] }
    }
    const cids = [...new Set(season.map((r) => r.cid))]
    const wins = season.reduce((n, r) => n + r.wins, 0)
    const riderTitle = season.some((r) => r.riderTitle)
    const conTitleCids = [...new Set(season.filter((r) => r.conTitle).map((r) => r.cid))]
    const events = []

    // Where they raced: debut, a move, a return, or a second constructor in the same season.
    if (year === from) {
      events.push({ kind: 'debut', text: `Debut with ${cids.map(nameOf).join(' and ')}`, color: colorOf(cids[0]) })
    } else {
      for (const { stop, prev, firstRange } of stopStarts.get(year) ?? []) {
        const back = !firstRange || path.stops.some((s) => s.index < stop.index && s.constructorId === stop.constructorId)
        const stillWithPrev = prev && cids.includes(prev.constructorId) && prev.constructorId !== stop.constructorId
        const text = back
          ? `Back to ${stop.name}`
          : stillWithPrev
            ? `Also races for ${stop.name}`
            : `Moves to ${stop.name}`
        events.push({ kind: back ? 'return' : 'move', text, color: colorOf(stop.constructorId), from: prev && !stillWithPrev ? prev.name : null })
      }
    }
    if (riderTitle) {
      const n = titleYears.indexOf(year) + 1
      events.push({ kind: 'title', text: n === 1 ? "Riders' world champion" : `Riders' world champion · ${ordinal(n)} title` })
    }
    for (const cid of conTitleCids) {
      events.push({ kind: 'contitle', text: `${nameOf(cid)} take the constructors' title`, color: colorOf(cid) })
    }
    if (year === firstWinYear) events.push({ kind: 'milestone', text: 'First premier-class win' })
    if (wins > 0) {
      events.push({ kind: 'wins', text: `${plural(wins, 'win')} this season · ${winsSoFar} in total` })
    } else {
      events.push({ kind: 'wins', text: winsSoFar ? `No wins this season · ${winsSoFar} in total` : 'No wins yet' })
    }
    if (year === to && to < CURRENT_YEAR) events.push({ kind: 'note', text: 'Final premier-class season' })
    return { ...base, phase: 'season', cids, wins, riderTitle, conTitleCids, events }
  }

  /** 'future' until the stop starts, 'current' in a season it covers, 'past' once left. */
  function stopState(stop, year) {
    if (stop.ranges[0][0] > year) return 'future'
    if (stop.ranges.some(([a, b]) => a <= year && year <= b)) return 'current'
    return 'past'
  }

  /** A stop's seasons and wins up to `year`. */
  function stopSoFar(stop, year) {
    const ranges = stop.ranges.filter(([a]) => a <= year).map(([a, b]) => [a, Math.min(b, year)])
    const inStop = (y) => stop.ranges.some(([a, b]) => a <= y && y <= b)
    const wins = rows.filter((r) => r.cid === stop.constructorId && r.year <= year && inStop(r.year)).reduce((n, r) => n + r.wins, 0)
    return { years: ranges.map(formatRange).join(', '), wins }
  }

  const story = { id: riderId, name: path.name, from, to, years, titleYears, totalWins, path, beat, stopState, stopSoFar, nameOf, colorOf }
  cache.set(riderId, story)
  return story
}

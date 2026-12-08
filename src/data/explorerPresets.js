/**
 * Chapter V's questions as explorer presets: each one is a view to load plus the answer,
 * computed from the dataset so the text stays true when the data changes.
 * "Title" means the constructors' title, as everywhere in the story.
 */
import rawDataset from './motogp_dataset.json'
import { slug } from './slug.js'
import { getCrossers, routeLabel, formatRange } from './riderPaths.js'
import { STORY_CHAPTERS, CHAPTER_STORY } from './storyChapters.js'
import { championSeasons, splitSeasons } from './championSeasons.js'

const seasons = Array.isArray(rawDataset) ? rawDataset : rawDataset?.seasons || []

const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
/** Small numbers in words, as in the story's prose. */
const word = (n) => WORDS[n] ?? String(n)

const listWins = (entries) => entries.map(([name, w]) => `${name} ${w}`).join(', ')

/** Constructor with the most riders that never won the constructors' title. */
function mostRidersWithoutTitle() {
  const byName = new Map()
  for (const s of seasons) {
    for (const c of s.constructors || []) {
      if (!byName.has(c.name)) byName.set(c.name, { name: c.name, riders: new Set(), titles: 0, wins: 0, years: [] })
      const rec = byName.get(c.name)
      for (const r of c.riders || []) rec.riders.add(r.name)
      if (c.championship_position === 1) rec.titles++
      rec.wins += c.wins || 0
      rec.years.push(s.year)
    }
  }
  const all = Array.from(byName.values()).sort((a, b) => b.riders.size - a.riders.size)
  const pick = all.find((c) => c.titles === 0)
  if (!pick) return null
  const bigger = all.slice(0, all.indexOf(pick)).map((c) => c.name)
  const first = Math.min(...pick.years)
  const last = Math.max(...pick.years)
  const id = slug(pick.name)
  const ahead = bigger.length === 0 ? 'No constructor fielded more.' : `Only ${bigger.join(' and ')} fielded more.`
  return {
    id: 'most-riders-no-title',
    question: 'Which constructor fielded the most riders without ever winning a championship?',
    teaser: 'The answer might reframe what loyalty to a manufacturer actually means.',
    answer: `${pick.name}: ${pick.riders.size} riders over ${pick.years.length} seasons (${first}–${last}) and ${pick.wins} race win${pick.wins === 1 ? '' : 's'}, but never a constructors' title. ${ahead}`,
    // Isolate the constructor and its riders; the panel stays closed so the network shows.
    view: { from: first, to: last, constructor: null, focus: id },
  }
}

/** Season with the most different race-winning constructors (ties: the most evenly shared). */
function mostOpenSeason() {
  const rows = seasons.map((s) => {
    const wins = (s.constructors || []).filter((c) => (c.wins || 0) > 0).map((c) => [c.name, c.wins])
    wins.sort((a, b) => b[1] - a[1])
    const total = wins.reduce((n, [, w]) => n + w, 0)
    // Effective number of winners: 1 / sum of squared shares (higher = more evenly shared).
    const even = total ? 1 / wins.reduce((n, [, w]) => n + (w / total) ** 2, 0) : 0
    return { year: s.year, wins, count: wins.length, even }
  })
  const widest = [...rows].sort((a, b) => b.count - a.count || b.even - a.even)[0]
  const mostEven = [...rows].sort((a, b) => b.even - a.even)[0]
  if (!widest) return null
  const only = rows.filter((r) => r.count === widest.count).length === 1
  const evenLine =
    mostEven && mostEven.year !== widest.year
      ? ` Measured by how evenly the wins were shared, the most open season was ${mostEven.year}: ${listWins(mostEven.wins)}.`
      : ''
  return {
    id: 'most-open-season',
    question: 'Which season had the widest spread of competitive constructors?',
    teaser: 'Look for the most open season, rather than the most dominant one.',
    answer: `${widest.year}: ${word(widest.count)} different constructors won races (${listWins(widest.wins)})${only ? `, the only season with ${word(widest.count)}` : ''}.${evenLine}`,
    view: { from: widest.year, to: widest.year, constructor: null, focus: null },
  }
}

/** Riders who raced for two or more factory constructors; opens on the most successful one's path. */
function ridersWhoCrossed() {
  const crossers = getCrossers()
  if (!crossers.length) return null
  const winners = crossers.filter((p) => p.wins > 0).length
  const lead = crossers[0]
  return {
    id: 'riders-who-crossed',
    question: 'Find the riders who crossed between rival factories.',
    teaser: 'The data holds those transitions, even where the lines between nodes hide them.',
    answer: `${crossers.length} riders raced for two or more factory constructors, and ${winners} of them won races. The most successful was ${lead.name}: ${routeLabel(lead)}. Pick a rider to follow their path.`,
    // Chips under the answer: each opens that rider's path over their career.
    riders: crossers.slice(0, 8).map((p) => ({ id: p.id, name: p.name, route: routeLabel(p), from: p.from, to: p.to })),
    view: { from: lead.from, to: lead.to, constructor: null, focus: lead.id },
  }
}

/** "1978–1980" style runs for a sorted list of years. */
function yearRuns(years) {
  const runs = []
  for (const y of years) {
    const last = runs.at(-1)
    if (last && last[1] === y - 1) last[1] = y
    else runs.push([y, y])
  }
  return runs.map(([a, b]) => (a === b ? String(a) : `${a}–${b}`))
}

/** "a, b and c" */
const andList = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`)

const ordinal = (n) => {
  const t = n % 100
  const suffix = t >= 11 && t <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'
  return `${n}${suffix}`
}

/** Constructors' standings position per season: year -> constructor id -> position. */
const standingByYear = new Map()
for (const s of seasons) {
  const m = new Map()
  for (const c of s.constructors || []) if (c.championship_position) m.set(slug(c.name), c.championship_position)
  standingByYear.set(s.year, m)
}

/** Years for a note: the runs while they are short, else a count. */
const yearsNote = (years) => {
  const runs = yearRuns(years)
  return runs.length <= 2 ? runs.join(', ') : `${years.length} seasons`
}

/**
 * The graph's highlights for the champion's-bike question over [from, to]. One season: the
 * season's champions carry their own marks on the graph, so the lens keeps them bright and names
 * the bike when it is not the title winner. Several seasons: every rider and constructor in the
 * split seasons in range, each with what it did in them.
 */
function championBikeLens(from, to) {
  if (from === to) {
    const s = championSeasons.find((c) => c.year === from)
    if (!s) return null
    const list = [{ id: s.id, note: s.split || !s.rider ? '' : "Also the champion's bike" }]
    if (s.rider) list.push({ id: s.rider.id, note: '' })
    if (s.split) {
      const pos = standingByYear.get(s.year)?.get(s.rider.constructorId)
      list.push({ id: s.rider.constructorId, note: `The champion's bike${pos ? ` · ${ordinal(pos)} in the standings` : ''}` })
    }
    return list
  }
  const splits = splitSeasons.filter((s) => s.year >= from && s.year <= to)
  if (!splits.length) return null
  const riders = new Map()
  const bikes = new Map()
  const titles = new Map()
  const add = (map, id, value) => (map.get(id) ?? map.set(id, []).get(id)).push(value)
  for (const s of splits) {
    add(riders, s.rider.id, s)
    add(bikes, s.rider.constructorId, s.year)
    add(titles, s.id, s.year)
  }
  const list = []
  for (const [id, won] of riders) {
    const bikesOf = [...new Set(won.map((s) => s.rider.constructorName))]
    list.push({ id, note: `Riders' champion ${yearRuns(won.map((s) => s.year)).join(', ')} on a ${andList(bikesOf)}` })
  }
  for (const id of new Set([...bikes.keys(), ...titles.keys()])) {
    const parts = []
    if (bikes.has(id)) parts.push(`Champion's bike, not the title: ${yearsNote(bikes.get(id))}`)
    if (titles.has(id)) parts.push(`Title over the champion's bike: ${yearsNote(titles.get(id))}`)
    list.push({ id, note: parts.join(' · ') })
  }
  return list
}

/**
 * Seasons where the riders' champion's bike did not win the constructors' title. The explorer's
 * timeline shows both titles per season and marks these; the view opens on the latest one.
 */
function championBikeSplit() {
  if (!splitSeasons.length) return null
  const byBike = new Map()
  for (const s of splitSeasons) byBike.set(s.rider.constructorName, (byBike.get(s.rider.constructorName) || 0) + 1)
  const [topBike, topCount] = [...byBike].sort((a, b) => b[1] - a[1])[0]
  // The longest streak by one rider (Kenny Roberts, 1978–1980, while Suzuki won the title).
  let streak = null
  let run = []
  for (const s of splitSeasons) {
    const prev = run.at(-1)
    run = prev && prev.year === s.year - 1 && prev.rider.id === s.rider.id ? [...run, s] : [s]
    if (run.length > 1 && (!streak || run.length > streak.length)) streak = run
  }
  const streakLine = streak
    ? ` ${streak[0].rider.name} did it ${word(streak.length)} years running, ${streak[0].year}–${streak.at(-1).year}, on a ${streak[0].rider.constructorName}.`
    : ''
  const latest = splitSeasons.at(-1)
  return {
    id: 'champion-bike-split',
    question: "How often has the riders' champion's bike not won the constructors' title?",
    teaser: 'The two titles usually go to the same machine. Count the seasons they split.',
    answer:
      `In ${splitSeasons.length} of ${championSeasons.length} seasons: ${andList(yearRuns(splitSeasons.map((s) => s.year)))}. ` +
      `${topBike} riders account for ${topCount === splitSeasons.length / 2 ? 'half' : topCount} of them.${streakLine} ` +
      `Most recently, in ${latest.year}, ${latest.rider.name} won the riders' title on a ${latest.rider.constructorName} while ${latest.name} took the constructors' title. ` +
      'The timeline shows both titles for every season: the top row is the constructors\' champion, the bottom row the bike the riders\' champion rode. Pick a season to see both champions on the graph.',
    // Chips under the answer: each opens that season on its own.
    seasons: splitSeasons.map((s) => ({ year: s.year, rider: s.rider.name, bike: s.rider.constructorName, title: s.name })),
    markSplits: true,
    // The graph's highlights follow the seasons in view.
    lensFor: championBikeLens,
    // Opens on the latest split, its champions marked on the graph; the timeline marks every split.
    view: { from: latest.year, to: latest.year, constructor: null, focus: null },
  }
}

export const EXPLORER_PRESETS = [mostRidersWithoutTitle(), mostOpenSeason(), ridersWhoCrossed(), championBikeSplit()].filter(Boolean)

/** Constructors' title seasons per constructor id. */
const titleYears = new Map()
for (const s of seasons) {
  const champ = (s.constructors || []).find((c) => c.championship_position === 1)
  if (!champ) continue
  const id = slug(champ.name)
  if (!titleYears.has(id)) titleYears.set(id, [])
  titleYears.get(id).push(s.year)
}

/** "5 titles" for a constructor within [from, to] (empty when none). */
function titlesIn(id, from, to) {
  const n = (titleYears.get(id) || []).filter((y) => y >= from && y <= to).length
  return n ? `${n} title${n === 1 ? '' : 's'}` : ''
}

/**
 * The story's chapters as explorer views: the chapter's seasons, its summary on the card, and
 * the constructors and riders it is about, highlighted with a note on the graph.
 */
export const CHAPTER_PRESETS = STORY_CHAPTERS.map((c, i) => {
  const story = CHAPTER_STORY[c.id]
  if (!story) return null
  return {
    id: `chapter-${i + 1}`,
    kind: 'chapter',
    chapterId: c.id,
    kicker: `Chapter ${c.numeral} · ${formatRange([c.from, c.to])}`,
    question: c.title,
    answer: story.summary,
    highlight: story.focus.map((f) => {
      const count = f.id.startsWith('r_') ? '' : titlesIn(f.id, c.from, c.to)
      return { id: f.id, note: [count, f.note].filter(Boolean).join(' · ') }
    }),
    view: { from: c.from, to: c.to, constructor: null, focus: null },
  }
}).filter(Boolean)

/** Chapter preset id for a story section id ('story-2' -> 'chapter-2'). */
export const chapterPresetFor = (sectionId) => CHAPTER_PRESETS.find((p) => p.chapterId === sectionId)?.id ?? null

export const presetById = new Map([...EXPLORER_PRESETS, ...CHAPTER_PRESETS].map((p) => [p.id, p]))

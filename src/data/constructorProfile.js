/**
 * Everything the constructor profile overlay shows, from motogp_dataset.json: a season-by-season
 * strip, headline numbers with all-time ranks, generated facts, champions, top riders, the makers
 * that beat it to the title, and a ready-made share post.
 * "Title" alone means the constructors' title; riders' titles are always named.
 */
import rawDataset from './motogp_dataset.json'
import descriptionsData from './constructor_descriptions.json'
import { slug } from './slug.js'
import { constructors, constructorChampionByYear, MIN_YEAR, CURRENT_YEAR } from './constructors.js'
import { formatRange } from './riderPaths.js'
import { formatYears, yearSegments } from './careerIndex.js'

const seasons = (Array.isArray(rawDataset) ? rawDataset : rawDataset?.seasons || [])
  .filter((s) => s.year != null)
  .slice()
  .sort((a, b) => a.year - b.year)

const byId = new Map(constructors.map((c) => [c.id, c]))
const nameOf = (id) => byId.get(id)?.name ?? id

const COUNTRY = { UK: 'Great Britain', ITA: 'Italy', GER: 'Germany', JPN: 'Japan', AUT: 'Austria', SWE: 'Sweden', USA: 'USA', ESP: 'Spain', FRA: 'France' }

/** Descriptions are keyed by display name; match on the same slug as everything else. */
const descriptionById = new Map(
  Object.entries(descriptionsData?.constructors ?? {}).map(([name, d]) => [slug(name), d])
)

export function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return n + (s[(v - 20) % 10] || s[v] || s[0])
}

/** All-time rank of a constructor on a stat (1 = most), and whether it is shared. */
function rankOn(id, key) {
  const mine = byId.get(id)?.[key] ?? 0
  if (mine <= 0) return null
  let above = 0
  let same = 0
  for (const c of constructors) {
    if (c.id === id) continue
    if ((c[key] ?? 0) > mine) above += 1
    else if ((c[key] ?? 0) === mine) same += 1
  }
  return { rank: above + 1, tied: same > 0 }
}

const rankText = (r) => (r ? `${r.tied ? 'joint ' : ''}${ordinal(r.rank)}` : '')

function pct(wins, races) {
  if (!races) return 0
  return (wins / races) * 100
}

export function formatPct(p) {
  if (!p) return '0%'
  return p < 10 ? `${p.toFixed(1)}%` : `${Math.round(p)}%`
}

/** Longest run of consecutive years in a sorted list: { from, to, length }. */
function longestRun(years) {
  let best = null
  for (const [a, b] of yearSegments(years)) {
    if (!best || b - a + 1 > best.length) best = { from: a, to: b, length: b - a + 1 }
  }
  return best
}

const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch])
const b = (t) => `<strong>${esc(t)}</strong>`

/**
 * @param {string} id constructor id
 * @param {{ shareUrl?: string }} [opts]
 */
export function constructorProfile(id, { shareUrl = '' } = {}) {
  const con = byId.get(id)
  if (!con) return null

  // Season rows, one per championship year, whether or not the maker raced.
  const strip = []
  const riderStats = new Map() // name -> { name, years: [], wins, titleYears: [] }
  const riderChamps = new Map() // name -> years
  for (const s of seasons) {
    const c = (s.constructors || []).find((x) => slug(x.name) === id)
    const races = s.races || 0
    if (!c) {
      strip.push({ year: s.year, active: false, wins: 0, races, title: false, champion: constructorChampionByYear.get(s.year) ?? null })
      continue
    }
    let topRider = null
    let riderChampion = null
    for (const r of c.riders || []) {
      const w = r.wins || 0
      if (!riderStats.has(r.name)) riderStats.set(r.name, { name: r.name, years: [], wins: 0, titleYears: [] })
      const rec = riderStats.get(r.name)
      rec.years.push(s.year)
      rec.wins += w
      if (r.championship_position === 1) {
        rec.titleYears.push(s.year)
        riderChampion = r.name
        if (!riderChamps.has(r.name)) riderChamps.set(r.name, [])
        riderChamps.get(r.name).push(s.year)
      }
      if (w > 0 && (!topRider || w > topRider.wins)) topRider = { name: r.name, wins: w }
    }
    strip.push({
      year: s.year,
      active: true,
      wins: c.wins || 0,
      races,
      title: c.championship_position === 1,
      position: c.championship_position ?? null,
      champion: constructorChampionByYear.get(s.year) ?? null,
      riderChampion,
      topRider,
      type: c.type || null,
    })
  }

  const active = strip.filter((s) => s.active)
  if (!active.length) return null
  const years = active.map((s) => s.year)
  const titleYears = active.filter((s) => s.title).map((s) => s.year)
  const wins = active.reduce((n, s) => n + s.wins, 0)
  const races = active.reduce((n, s) => n + s.races, 0)
  const winYears = active.filter((s) => s.wins > 0).map((s) => s.year)
  const riderTitleYears = active.filter((s) => s.riderChampion).map((s) => s.year)

  const best = active.reduce((m, s) => (s.wins > (m?.wins ?? 0) || (s.wins === m?.wins && pct(s.wins, s.races) > pct(m.wins, m.races)) ? s : m), null)
  const bestSeason = best && best.wins > 0 ? { year: best.year, wins: best.wins, races: best.races, share: pct(best.wins, best.races) } : null
  const streak = titleYears.length ? longestRun(titleYears) : null

  // Who won the title in the seasons this maker raced without winning it.
  const rivalCounts = new Map()
  for (const s of active) {
    if (s.title || !s.champion || s.champion === id) continue
    rivalCounts.set(s.champion, (rivalCounts.get(s.champion) ?? 0) + 1)
  }
  const rivals = [...rivalCounts.entries()]
    .map(([rid, n]) => ({ id: rid, name: nameOf(rid), count: n, color: byId.get(rid)?.color }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))

  const champions = [...riderChamps.entries()]
    .map(([name, ys]) => ({ name, years: ys, label: formatYears(ys, { maxSegments: 3, overflow: 'more' }) }))
    .sort((a, b) => a.years[0] - b.years[0] || a.name.localeCompare(b.name))
  // The fact and the share post lead with the rider who won most titles on it.
  const leadChampion = champions.reduce((m, c) => (!m || c.years.length > m.years.length ? c : m), null)

  const riders = [...riderStats.values()]
    .sort((a, b) => b.wins - a.wins || b.titleYears.length - a.titleYears.length || b.years.length - a.years.length || a.name.localeCompare(b.name))
  const topRiders = riders.slice(0, 8).map((r) => ({ ...r, seasons: formatYears(r.years) }))

  const titlesRank = rankOn(id, 'champs')
  const winsRank = rankOn(id, 'wins')
  const span = formatRange([years[0], years.at(-1)])
  const country = COUNTRY[con.country] ?? ''
  const name = con.name

  // Facts, strongest first; each one sentence with its numbers in bold.
  const facts = []
  // A streak that is every title the maker won is said once, in the titles line.
  const streakIsAll = streak && streak.length >= 2 && streak.length === titleYears.length
  if (titlesRank) {
    const when = titleYears.length === 1 ? ` (${b(titleYears[0])})` : streakIsAll ? `, all in a row (${b(formatRange([streak.from, streak.to]))})` : ''
    facts.push(`${b(titleYears.length)} constructors' title${titleYears.length === 1 ? '' : 's'}${when}: the ${b(rankText(titlesRank))} most of any maker since ${MIN_YEAR}.`)
  } else if (winsRank) {
    facts.push(`Never a constructors' champion, but ${b(wins)} Grand Prix win${wins === 1 ? '' : 's'}: the ${b(rankText(winsRank))} most of any maker.`)
  }
  if (streak && streak.length >= 2 && !streakIsAll) {
    facts.push(`Longest title run: ${b(streak.length)} in a row, ${b(formatRange([streak.from, streak.to]))}.`)
  }
  if (bestSeason) {
    facts.push(`Best season: ${b(bestSeason.year)}, with ${b(bestSeason.wins)} win${bestSeason.wins === 1 ? '' : 's'} from ${bestSeason.races} races (${formatPct(bestSeason.share)}).`)
  }
  if (champions.length) {
    const lead = leadChampion
    const more = champions.length - 1
    facts.push(`${b(lead.name)} won ${lead.years.length === 1 ? "the riders' title" : `${b(lead.years.length)} riders' titles`} on a ${esc(name)} (${esc(lead.label)})${more ? `, one of ${b(champions.length)} riders' champions on the make` : ''}.`)
  }
  if (rivals.length && rivals[0].count >= 2) {
    facts.push(`Beaten to the constructors' title most often by ${b(rivals[0].name)}: ${b(rivals[0].count)} times.`)
  }
  if (winYears.length) {
    const first = winYears[0]
    const last = winYears.at(-1)
    facts.push(first === last ? `Its only winning season: ${b(first)}.` : `First win in ${b(first)}, latest in ${b(last)}.`)
  }

  // Share post: short enough for X with the link and tags.
  const headline = titleYears.length
    ? `${name}: ${titleYears.length} constructors' title${titleYears.length === 1 ? '' : 's'} and ${wins} Grand Prix wins, ${span}.`
    : `${name}: ${wins} Grand Prix win${wins === 1 ? '' : 's'} in ${years.length} season${years.length === 1 ? '' : 's'}, ${span}.`
  const hook = streak && streak.length >= 3
    ? `${streak.length} titles in a row (${formatRange([streak.from, streak.to])}).`
    : bestSeason && bestSeason.wins >= 3
      ? `Best year ${bestSeason.year}: ${bestSeason.wins} wins from ${bestSeason.races} races.`
      : champions.length
        ? `${leadChampion.name} won the riders' title on one.`
        : ''
  const brandTag = name.replace(/[^A-Za-z0-9]/g, '')
  const tags = ['MotoGP', brandTag, 'GrandPrix', 'MotorcycleRacing'].filter((t, i, a) => t && a.indexOf(t) === i)
  const shareText = [headline, hook, 'From Machines That Conquered:'].filter(Boolean).join(' ')

  return {
    id,
    name,
    color: con.color,
    country,
    fullName: descriptionById.get(id)?.full_name ?? '',
    story: descriptionById.get(id)?.story ?? '',
    span,
    years,
    seasons: years.length,
    yearsLabel: formatYears(years, { maxSegments: 3 }),
    strip,
    firstYear: MIN_YEAR,
    lastYear: CURRENT_YEAR,
    titles: titleYears.length,
    titleYears,
    titleYearsLabel: formatYears(titleYears, { maxSegments: 6, overflow: 'more' }),
    titlesRank: rankText(titlesRank),
    wins,
    winsRank: rankText(winsRank),
    races,
    winRate: formatPct(pct(wins, races)),
    riderTitles: riderTitleYears.length,
    riderCount: riders.length,
    bestSeason,
    streak,
    rivals: rivals.slice(0, 5),
    champions,
    topRiders,
    facts,
    share: { text: shareText, url: shareUrl, tags, title: `${name} · Machines That Conquered` },
  }
}

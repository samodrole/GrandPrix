/**
 * Explorer graph tooltips: a rider card and a constructor card with the same structure.
 *   header      name, career span
 *   scope       which seasons the figures cover (the range in view, or the career)
 *   stat tiles  four headline numbers, each with the career figure when the scope is narrower
 *   table       per-constructor (rider) or top riders (constructor)
 *   titles      title seasons, riders' and constructors' kept apart
 * "Title" alone always means the constructors' title in this project, so riders' titles are named.
 */
import { constructors } from '../data/constructors.js'
import { brandColorById } from '../data/constructorColors.js'
import { riderRecord, riderRows, constructorRecord, formatYears } from '../data/careerIndex.js'
import { formatRange } from '../data/riderPaths.js'

const byId = new Map(constructors.map((c) => [c.id, c]))
const conName = (id) => byId.get(id)?.name ?? id
const conColor = (id) => brandColorById(id) ?? byId.get(id)?.color ?? 'rgba(255,255,255,0.6)'

const COUNTRY = { UK: 'Great Britain', ITA: 'Italy', GER: 'Germany', JPN: 'Japan', AUT: 'Austria', SWE: 'Sweden', USA: 'USA', ESP: 'Spain', FRA: 'France' }

const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch])
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

function rate(wins, races) {
  if (!races) return '–'
  const p = (wins / races) * 100
  if (p === 0) return '0%'
  return p < 10 ? `${p.toFixed(1)}%` : `${Math.round(p)}%`
}

function spanOf(years) {
  return years.length ? formatRange([years[0], years.at(-1)]) : ''
}

const swatch = (id) => `<span class="tt-sw" style="background:${conColor(id)}"></span>`
const maker = (id) => `<span class="tt-maker">${swatch(id)}${esc(conName(id))}</span>`

function tile(label, value, { note = '', tone = '' } = {}) {
  return (
    `<div class="tt-tile${tone ? ` ${tone}` : ''}">` +
      `<div class="tt-tile-v">${value}</div>` +
      `<div class="tt-tile-k">${label}</div>` +
      (note ? `<div class="tt-tile-note">${note}</div>` : '') +
    `</div>`
  )
}

/** Scope caption: what the figures cover. */
function scopeLabel(scope, { full, selectedOnly }) {
  const what = selectedOnly ? 'Selected constructors' : full ? 'Career' : 'In view'
  const when = scope.playYear != null ? `up to ${scope.playYear}` : full && !selectedOnly ? '' : `${scope.from}–${scope.to}`
  return `<div class="tt-scope"><span>${what}</span>${when ? `<span>${when}</span>` : ''}</div>`
}

const moreRow = (n, label, cols) => `<tr class="tt-more"><td colspan="${cols}">+${n} more ${label}</td></tr>`

/**
 * @param {object} node graph node (rider)
 * @param {{ from: number, to: number, playYear?: number|null, selected?: Set<string>|null, highlightId?: string }} scope
 */
export function riderTooltip(node, scope) {
  const rec = riderRecord(node.id, { from: scope.from, to: scope.to, onlyConstructors: scope.selected })
  if (!rec) return null
  const { career } = rec
  const s = rec.scope
  const selectedOnly = !!scope.selected
  const full = !selectedOnly && s.years.length === career.years.length
  const careerNote = (scoped, all) => (full || scoped === all ? '' : `${all} career`)

  const rowClass = (id) => (scope.highlightId ? (id === scope.highlightId ? 'tooltip-highlight' : 'tooltip-dim') : '')
  const MAX_ROWS = 7
  const cons = s.constructors
  const rows = cons.slice(0, MAX_ROWS).map((c) => {
    const titles = c.riderTitleYears.length
    return (
      `<tr class="${rowClass(c.id)}">` +
        `<td>${maker(c.id)}${titles ? ` <span class="tt-star" title="Riders' titles">★${titles > 1 ? titles : ''}</span>` : ''}</td>` +
        `<td class="tt-yr">${formatYears(c.years)}</td>` +
        `<td class="n">${c.races}</td>` +
        `<td class="n${c.wins ? '' : ' zero'}">${c.wins ?? 0}</td>` +
      `</tr>`
    )
  })
  if (cons.length > MAX_ROWS) rows.push(moreRow(cons.length - MAX_ROWS, 'constructors', 4))

  const titleLine = (list, key) =>
    list
      .filter((c) => c[key].length)
      .map((c) => `<span class="tt-ty">${formatYears(c[key], { maxSegments: 3, overflow: 'more' })}</span> ${esc(conName(c.id))}`)
      .join('<span class="tt-sep"> · </span>')
  const riderTitles = titleLine(cons, 'riderTitleYears')
  const conTitles = titleLine(cons, 'conTitleYears')

  const nCons = career.constructors.length
  const html =
    `<div class="tt-card">` +
      `<div class="tt-head">` +
        `<div class="tt-name">${esc(node.label ?? rec.name)}</div>` +
        `<div class="tt-meta">${spanOf(career.years)} · ${plural(career.years.length, 'season')} · ${plural(nCons, 'constructor')}</div>` +
      `</div>` +
      scopeLabel(scope, { full, selectedOnly }) +
      (s.years.length
        ? `<div class="tt-tiles">` +
            tile("Riders' titles", s.titleYears.length, { note: careerNote(s.titleYears.length, career.titleYears.length), tone: s.titleYears.length ? 'gold' : '' }) +
            tile('Wins', s.wins, { note: careerNote(s.wins, career.wins) }) +
            tile('Races', s.races, { note: careerNote(s.races, career.races) }) +
            tile('Win rate', rate(s.wins, s.races), { note: careerNote(rate(s.wins, s.races), rate(career.wins, career.races)) }) +
          `</div>` +
          `<div class="tt-block">` +
            `<table class="tt-table">` +
              `<thead><tr><th>Constructor</th><th>Seasons</th><th class="n">Races</th><th class="n">Wins</th></tr></thead>` +
              `<tbody>${rows.join('')}</tbody>` +
            `</table>` +
          `</div>` +
          (riderTitles || conTitles
            ? `<div class="tt-block tt-titles">` +
                `<div class="tt-block-title">Title seasons</div>` +
                (riderTitles ? `<div class="tt-kv2"><span class="tt-k2 gold">★ Riders'</span><span>${riderTitles}</span></div>` : '') +
                (conTitles ? `<div class="tt-kv2"><span class="tt-k2">Constructors'</span><span>${conTitles}</span></div>` : '') +
              `</div>`
            : '')
        : `<div class="tt-empty">No seasons in this range yet.</div>`) +
      (nCons > 1 ? `<div class="tt-hint">Click to follow their career from constructor to constructor.</div>` : `<div class="tt-hint">Click to select: their constructor lights up.</div>`) +
    `</div>`

  const titlesAll = career.titleYears.length
  return {
    html,
    kind: 'rider',
    accent: titlesAll > 0 ? '#ffcc00' : 'var(--accent)',
    badge: titlesAll > 0 ? `${titlesAll}× riders' champion` : '',
  }
}

/**
 * @param {object} node graph node (constructor)
 * @param {{ from: number, to: number, playYear?: number|null, currentYear: number }} scope
 */
export function constructorTooltip(node, scope) {
  const rec = constructorRecord(node.id, { from: scope.from, to: scope.to })
  if (!rec) return null
  const { career } = rec
  const s = rec.scope
  const full = s.years.length === career.years.length
  const careerNote = (scoped, all) => (full || scoped === all ? '' : `${all} career`)
  const con = byId.get(node.id)
  const country = COUNTRY[con?.country] ?? ''

  const MAX_ROWS = 6
  const rows = s.riders.slice(0, MAX_ROWS).map((r) => {
    const titles = r.titleYears.length
    return (
      `<tr>` +
        `<td>${esc(r.name)}${titles ? ` <span class="tt-star" title="Riders' titles">★${titles > 1 ? titles : ''}</span>` : ''}</td>` +
        `<td class="tt-yr">${formatYears(r.years)}</td>` +
        `<td class="n${r.wins ? '' : ' zero'}">${r.wins ?? 0}</td>` +
      `</tr>`
    )
  })
  if (s.riders.length > MAX_ROWS) rows.push(moreRow(s.riders.length - MAX_ROWS, 'riders', 3))

  const riderTitleYears = s.riderTitles.map((t) => t.year)
  const html =
    `<div class="tt-card">` +
      `<div class="tt-head">` +
        `<div class="tt-name">${swatch(node.id)}${esc(node.label ?? con?.name ?? node.id)}</div>` +
        `<div class="tt-meta">${country ? `${esc(country)} · ` : ''}${formatYears(career.years, { maxSegments: 3 })} · ${plural(career.years.length, 'season')}</div>` +
      `</div>` +
      scopeLabel(scope, { full, selectedOnly: false }) +
      (s.years.length
        ? `<div class="tt-tiles">` +
            tile("Constructors' titles", s.titleYears.length, { note: careerNote(s.titleYears.length, career.titleYears.length), tone: s.titleYears.length ? 'gold' : '' }) +
            tile('Wins', s.wins, { note: careerNote(s.wins, career.wins) }) +
            tile('Races', s.races, { note: careerNote(s.races, career.races) }) +
            tile('Win rate', rate(s.wins, s.races), { note: careerNote(rate(s.wins, s.races), rate(career.wins, career.races)) }) +
          `</div>` +
          (s.titleYears.length || riderTitleYears.length
            ? `<div class="tt-block tt-titles">` +
                `<div class="tt-block-title">Title seasons</div>` +
                (s.titleYears.length ? `<div class="tt-kv2"><span class="tt-k2 gold">Constructors'</span><span class="tt-ty">${formatYears(s.titleYears, { maxSegments: 5, overflow: 'more' })}</span></div>` : '') +
                (riderTitleYears.length ? `<div class="tt-kv2"><span class="tt-k2">★ Riders'</span><span class="tt-ty">${formatYears(riderTitleYears, { maxSegments: 5, overflow: 'more' })}</span></div>` : '') +
              `</div>`
            : '') +
          (rows.length
            ? `<div class="tt-block">` +
                `<table class="tt-table">` +
                  `<thead><tr><th>Top riders</th><th>Seasons</th><th class="n">Wins</th></tr></thead>` +
                  `<tbody>${rows.join('')}</tbody>` +
                `</table>` +
              `</div>`
            : '')
        : `<div class="tt-empty">No seasons in this range yet.</div>`) +
      `<div class="tt-hint">Click to select: its riders light up and its card opens, with the full profile.</div>` +
    `</div>`

  const active = career.years.at(-1) >= scope.currentYear
  return { html, kind: 'constructor', accent: conColor(node.id), badge: active ? 'Active' : `Last raced ${career.years.at(-1)}` }
}

/**
 * What a link's line style says, in words, as the legend puts it (styles from network.js; the
 * dataset has no podiums, so every partnership without a win is drawn dotted).
 */
const LINE_MEANING = {
  solid: (c) => `Solid line: won races together, and ${c} took the constructors' title in a season they shared.`,
  wavy: (c) => `Wavy line: won races together, but ${c} never took the constructors' title in their seasons.`,
  dashed: () => 'Dotted line: no race wins together.',
  dotted: () => 'Dotted line: no race wins together.',
}

/**
 * Card for a link between a rider and a constructor: what they did together in the seasons in
 * view (and over the whole partnership when that is longer), and what the line's style means.
 * @param {{ id: string, label?: string }} rider
 * @param {{ id: string }} constructor
 * @param {{ from: number, to: number, playYear?: number|null }} scope
 * @param {{ lineStyle?: string }} [link]
 */
export function linkTooltip(rider, constructor, scope, link = {}) {
  const only = new Set([constructor.id])
  const rec = riderRecord(rider.id, { from: scope.from, to: scope.to, onlyConstructors: only })
  if (!rec) return null
  const all = riderRecord(rider.id, { onlyConstructors: only })
  const s = rec.scope.constructors[0]
  const c = all?.scope.constructors[0]
  if (!c) return null
  const full = !!s && s.years.length === c.years.length
  const note = (scoped, total) => (full || scoped === total ? '' : `${total} all told`)
  const sTitles = s?.riderTitleYears.length ?? 0
  const cTitles = c.riderTitleYears.length
  const name = conName(constructor.id)
  const riderWins = rec.scope.wins
  const share = s && riderWins && s.wins && s.wins !== riderWins ? `${Math.round((s.wins / riderWins) * 100)}% of ${esc(rider.label ?? rec.name)}'s wins in view` : ''
  const conTitles = s?.conTitleYears.length ? formatYears(s.conTitleYears, { maxSegments: 3, overflow: 'more' }) : ''
  const meaning = LINE_MEANING[link.lineStyle]?.(esc(name)) ?? ''
  const html =
    `<div class="tt-card">` +
      `<div class="tt-head">` +
        `<div class="tt-name">${esc(rider.label ?? rec.name)} <span class="tt-on">on</span> ${maker(constructor.id)}</div>` +
        `<div class="tt-meta">Together ${formatYears(c.years)} · ${plural(c.years.length, 'season')}</div>` +
      `</div>` +
      (full ? `<div class="tt-scope"><span>All their seasons together</span></div>` : scopeLabel(scope, { full, selectedOnly: false })) +
      (s
        ? `<div class="tt-tiles">` +
            tile("Riders' titles", sTitles, { note: note(sTitles, cTitles), tone: sTitles ? 'gold' : '' }) +
            tile('Wins', s.wins, { note: note(s.wins, c.wins) }) +
            tile('Races', s.races, { note: note(s.races, c.races) }) +
            tile('Win rate', rate(s.wins, s.races), { note: note(rate(s.wins, s.races), rate(c.wins, c.races)) }) +
          `</div>` +
          (share || conTitles || sTitles
            ? `<div class="tt-block tt-titles">` +
                (sTitles ? `<div class="tt-kv2"><span class="tt-k2 gold">★ Riders'</span><span>${formatYears(s.riderTitleYears, { maxSegments: 3, overflow: 'more' })}</span></div>` : '') +
                (conTitles ? `<div class="tt-kv2"><span class="tt-k2">Constructors'</span><span>${conTitles}</span></div>` : '') +
                (share ? `<div class="tt-line">${share}</div>` : '') +
              `</div>`
            : '')
        : `<div class="tt-empty">Not together in this range.</div>`) +
      (meaning ? `<div class="tt-line tt-legend-line">${meaning} Thicker lines mean more wins.</div>` : '') +
    `</div>`
  return { html, kind: 'link', accent: conColor(constructor.id), badge: '' }
}

/**
 * Card for a move on a rider's career path: the spell before and the spell after, side by side.
 * @param {{ id: string, name: string }} path
 * @param {{ constructorId: string, ranges: number[][] }} fromStop
 * @param {{ constructorId: string, ranges: number[][] }} toStop
 * @param {string} when "2010 → 2011"
 */
export function moveTooltip(path, fromStop, toStop, when) {
  const rows = riderRows(path.id)
  const spell = (stop) => {
    const inSpell = (y) => stop.ranges.some(([a, b]) => y >= a && y <= b)
    const list = rows.filter((r) => r.cid === stop.constructorId && inSpell(r.year))
    const races = list.reduce((n, r) => n + r.races, 0)
    const wins = list.reduce((n, r) => n + r.wins, 0)
    const titles = list.filter((r) => r.riderTitle).length
    return { id: stop.constructorId, years: stop.ranges.map(formatRange).join(', '), races, wins, titles }
  }
  const a = spell(fromStop)
  const b = spell(toStop)
  const row = (label, sp) =>
    `<tr>` +
      `<td><span class="tt-k2">${label}</span> ${maker(sp.id)}${sp.titles ? ` <span class="tt-star" title="Riders' titles">★${sp.titles > 1 ? sp.titles : ''}</span>` : ''}</td>` +
      `<td class="tt-yr">${sp.years}</td>` +
      `<td class="n">${sp.races}</td>` +
      `<td class="n${sp.wins ? '' : ' zero'}">${sp.wins ?? 0}</td>` +
      `<td class="n">${rate(sp.wins, sp.races)}</td>` +
    `</tr>`
  const html =
    `<div class="tt-card">` +
      `<div class="tt-head">` +
        `<div class="tt-name">${esc(path.name)}</div>` +
        `<div class="tt-meta">${esc(conName(a.id))} → ${esc(conName(b.id))} · ${esc(when)}</div>` +
      `</div>` +
      `<div class="tt-block">` +
        `<table class="tt-table">` +
          `<thead><tr><th>Spell</th><th>Seasons</th><th class="n">Races</th><th class="n">Wins</th><th class="n">Rate</th></tr></thead>` +
          `<tbody>${row('Before', a)}${row('After', b)}</tbody>` +
        `</table>` +
      `</div>` +
      `<div class="tt-line tt-legend-line">The arrow follows the move from one constructor to the next in the rider's career.</div>` +
    `</div>`
  return { html, kind: 'move', accent: conColor(b.id), badge: '' }
}

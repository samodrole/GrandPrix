/**
 * Share pages and card images, written into dist/ after `vite build` (npm run build runs this).
 *
 * For every constructor, notable rider, explorer question and story chapter (see
 * src/data/sharePages.js), plus the explorer and the home page:
 *   - dist/<path>/index.html: the built index.html with its own title, description, canonical URL,
 *     Open Graph / X card tags, JSON-LD and a static summary for crawlers and readers without
 *     JavaScript. The app boots on it and maps the path to its view.
 *   - dist/og/<kind>/<slug>.png: a 1200×630 card image, rendered with satori and resvg.
 * Plus dist/sitemap.xml and dist/apple-touch-icon.png.
 *
 * Card images are cached in node_modules/.cache/og by a hash of their content, so a rebuild only
 * renders the cards whose data changed.
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { createServer } from 'vite'
import satori from 'satori'
import { Resvg } from '@resvg/resvg-js'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const DIST = path.join(ROOT, 'dist')
const CACHE = path.join(ROOT, 'node_modules/.cache/og')
const SITE = 'https://samodrole.com'
const BASE = '/projects/machines-that-conquered/'
const HOME = SITE + BASE
const W = 1200
const H = 630
const TODAY = new Date().toISOString().slice(0, 10)
/** SHARE_ONLY=constructor/honda,rider/ renders just the matching pages (for working on the cards). */
const ONLY = process.env.SHARE_ONLY?.split(',').filter(Boolean) ?? null
const wanted = (p) => !ONLY || ONLY.some((o) => p.includes(o))
const BRAND = 'Machines That Conquered'

// ---------------------------------------------------------------------------------------------
// Data, through Vite so the app's modules (JSON imports, import.meta.env) load as they do in the app

const vite = await createServer({
  root: ROOT,
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
  logLevel: 'error',
  // Its own cache: sharing node_modules/.vite left a dev server running meanwhile serving
  // outdated optimized dependencies ("504 Outdated Optimize Dep").
  cacheDir: 'node_modules/.cache/vite-share-pages',
  // No browser here: skip the dependency scan, which errors ("Failed to scan for dependencies")
  // when the server closes.
  optimizeDeps: { noDiscovery: true, entries: [] },
})
const load = (p) => vite.ssrLoadModule(p)
const data = await load('/src/data/index.js')
const { championSeasons } = await load('/src/data/championSeasons.js')
const { getRiderPath } = await load('/src/data/riderPaths.js')
const { riderRows } = await load('/src/data/careerIndex.js')
const { EXPLORER_PRESETS, CHAPTER_PRESETS } = await load('/src/data/explorerPresets.js')
const { STORY_CHAPTERS, CHAPTER_STORY } = await load('/src/data/storyChapters.js')
const { constructorProfile } = await load('/src/data/constructorProfile.js')
const { brandColorById, OTHER_COLOR } = await load('/src/data/constructorColors.js')
const share = await load('/src/data/sharePages.js')
await vite.close()

const { constructors, riders, MIN_YEAR, CURRENT_YEAR } = data
const SEASONS = CURRENT_YEAR - MIN_YEAR + 1
const constructorById = new Map(constructors.map((c) => [c.id, c]))
const riderById = new Map(riders.map((r) => [r.id, r]))
const colorOf = (cid) => brandColorById(cid) ?? constructorById.get(cid)?.color ?? OTHER_COLOR
const nameOf = (cid) => constructorById.get(cid)?.name ?? cid
const fmt = (n) => n.toLocaleString('en-US')
const plural = (n, one, many = `${one}s`) => `${fmt(n)} ${n === 1 ? one : many}`
const shortRange = (a, b) => (a === b ? `${a}` : `${a}–${b}`)

// ---------------------------------------------------------------------------------------------
// Card images

const fontFile = (pkg, file) => readFile(path.join(ROOT, 'node_modules/@fontsource', pkg, 'files', file))
const FONTS = [
  { name: 'DM Serif Display', data: await fontFile('dm-serif-display', 'dm-serif-display-latin-400-normal.woff'), weight: 400, style: 'normal' },
  { name: 'Space Mono', data: await fontFile('space-mono', 'space-mono-latin-400-normal.woff'), weight: 400, style: 'normal' },
  { name: 'Space Mono', data: await fontFile('space-mono', 'space-mono-latin-700-normal.woff'), weight: 700, style: 'normal' },
]
const LOGO = `data:image/svg+xml;base64,${(await readFile(path.join(ROOT, 'public/favicon.svg'))).toString('base64')}`

const BG = '#050505'
const TEXT = '#f0f0f0'
const MUTED = 'rgba(255,255,255,0.62)'
const EMPTY = '#161616'
const PAD_X = 64
const INNER_W = W - PAD_X * 2

/** A satori element; every box is a flex box (satori needs that for more than one child). */
function el(type, style = {}, ...children) {
  const kids = children.flat(Infinity).filter((c) => c != null && c !== false && c !== '')
  return { type, props: { style: { display: 'flex', ...style }, children: kids } }
}

/** Title size that keeps a one-line name inside the card (DM Serif averages ~0.5em per glyph). */
const titleSize = (text, max = 118, min = 60) => Math.round(Math.max(min, Math.min(max, INNER_W / (text.length * 0.52))))

/**
 * Seasons 1949–latest as a strip of cells grouped by chapter, the story's signature graphic.
 * cell(year) -> { color, opacity?, mark? } (mark: a white tick above the cell).
 */
function seasonStrip(cell, { height = 46, chapterLabels = false, sub = null } = {}) {
  const groups = STORY_CHAPTERS.map((ch) => {
    const years = []
    for (let y = ch.from; y <= Math.min(ch.to, CURRENT_YEAR); y++) years.push(y)
    return { ch, years }
  })
  const anyMark = groups.some((g) => g.years.some((y) => cell(y).mark))
  // Satori does not size this nest of flex rows reliably, so the strip states its own height.
  const total = (anyMark ? 14 : 0) + height + (sub ? 11 : 0) + (chapterLabels ? 47 : 32)
  return el(
    'div',
    { flexDirection: 'column', width: INNER_W, height: total, flexShrink: 0 },
    el(
      'div',
      { gap: 8, width: INNER_W },
      groups.map(({ ch, years }) =>
        el(
          'div',
          { flexDirection: 'column', flexGrow: years.length, flexBasis: 0 },
          anyMark &&
            el('div', { gap: 2, height: 10, marginBottom: 4 }, years.map((y) =>
              el('div', { flexGrow: 1, flexBasis: 0, height: '100%', borderRadius: 1, background: cell(y).mark ? TEXT : 'transparent' })
            )),
          el('div', { gap: 2, height }, years.map((y) => {
            const c = cell(y)
            return el('div', { flexGrow: 1, flexBasis: 0, height: '100%', borderRadius: 2, background: c.color, opacity: c.opacity ?? 1 })
          })),
          sub &&
            el('div', { gap: 2, height: 6, marginTop: 5 }, years.map((y) =>
              el('div', { flexGrow: 1, flexBasis: 0, height: '100%', background: sub(y) ?? 'transparent' })
            )),
          chapterLabels &&
            el('div', { marginTop: 10, paddingTop: 8, borderTop: '1px solid rgba(255,255,255,0.35)', fontSize: 18, color: MUTED, gap: 10 },
              el('div', { color: TEXT }, ch.numeral),
              years.length > 14 ? ch.title.toUpperCase() : '')
        )
      )
    ),
    !chapterLabels &&
      el('div', { justifyContent: 'space-between', marginTop: 10, fontSize: 18, color: MUTED }, el('div', {}, String(MIN_YEAR)), el('div', {}, String(CURRENT_YEAR)))
  )
}

const championCell = (lit) => (y) => {
  const s = championSeasons.find((x) => x.year === y)
  if (!s) return { color: EMPTY }
  return { color: s.color, opacity: lit(y, s) ? 1 : 0.16 }
}

function stat(value, label) {
  return el('div', { flexDirection: 'column', marginRight: 64 },
    el('div', { fontSize: 60, fontWeight: 700, lineHeight: 1 }, value),
    el('div', { fontSize: 20, color: MUTED, marginTop: 10, letterSpacing: 1 }, label))
}

/** The card: kicker and brand along the top, the subject in the middle, the season strip below. */
function card({ kicker, title, size, subtitle, body, stats, strip, accent }) {
  // Satori sizes boxes without box-sizing: border-box, so the margins come from an inset box
  // rather than padding on the card (which would push the content off the canvas).
  return el(
    'div',
    { width: W, height: H, background: BG, color: TEXT, fontFamily: 'Space Mono', position: 'relative' },
    accent && el('div', { position: 'absolute', left: 0, top: 0, bottom: 0, width: 12, background: accent }),
    el('div', { position: 'absolute', top: 52, left: PAD_X, right: PAD_X, bottom: 44, flexDirection: 'column' },
    el('div', { justifyContent: 'space-between', alignItems: 'center', fontSize: 21, color: MUTED, height: 34, flexShrink: 0 },
      el('div', { letterSpacing: 3 }, kicker.toUpperCase()),
      el('div', { alignItems: 'center', color: TEXT },
        { type: 'img', props: { src: LOGO, width: 34, height: 34, style: { borderRadius: 6, marginRight: 14 } } },
        BRAND)),
    el('div', { flexDirection: 'column', flexGrow: 1, flexShrink: 1, minHeight: 0, justifyContent: 'center' },
      el('div', { fontFamily: 'DM Serif Display', fontSize: size ?? titleSize(title), lineHeight: 1.05, maxWidth: INNER_W }, title),
      subtitle && el('div', { fontSize: 26, color: MUTED, marginTop: 18 }, subtitle),
      body && el('div', { fontSize: 25, lineHeight: 1.45, color: 'rgba(255,255,255,0.82)', marginTop: 22, maxWidth: INNER_W }, body),
      stats && el('div', { marginTop: 34 }, stats)),
    strip)
  )
}

let rendered = 0
let cached = 0
/** Render a card to dist/og/<file>, through the cache. Returns the image's public URL. */
async function renderCard(file, element) {
  const key = createHash('sha1').update(JSON.stringify(element)).update('v1').digest('hex')
  const cacheFile = path.join(CACHE, `${key}.png`)
  let png
  if (existsSync(cacheFile)) {
    png = await readFile(cacheFile)
    cached++
  } else {
    const svg = await satori(element, { width: W, height: H, fonts: FONTS })
    png = new Resvg(svg, { fitTo: { mode: 'width', value: W } }).render().asPng()
    await mkdir(CACHE, { recursive: true })
    await writeFile(cacheFile, png)
    rendered++
  }
  const out = path.join(DIST, 'og', file)
  await mkdir(path.dirname(out), { recursive: true })
  await writeFile(out, png)
  return `${HOME}og/${file}`
}

// ---------------------------------------------------------------------------------------------
// Pages

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const stripTags = (t) => String(t ?? '').replace(/<[^>]+>/g, '')
const clip = (t, n = 158) => (t.length <= n ? t : `${t.slice(0, n - 1).replace(/\s+\S*$/, '')}…`)
/** Whole sentences up to n characters (falls back to clip when the first sentence is longer). */
function sentences(t, n) {
  if (t.length <= n) return t
  const cut = t.slice(0, n + 1).match(/^[\s\S]*[.!?](?=\s)/)
  return cut ? cut[0] : clip(t, n)
}

// The built index.html, with the home page's summary taken out again if this already ran on it.
const PRERENDER = /<div class="prerender">[\s\S]*?<\/div><!--\/prerender-->/
const template = (await readFile(path.join(DIST, 'index.html'), 'utf8')).replace(PRERENDER, '<!--prerender-->')
const prerender = (body) => `<div class="prerender">${body}</div><!--/prerender-->`

/** Replace one tag's attribute value or content; fails the build if the tag is not there once. */
function setOnce(html, re, replacement, what) {
  const matches = html.match(new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g'))
  if (!matches || matches.length !== 1) throw new Error(`index.html: expected one ${what}, found ${matches?.length ?? 0}`)
  return html.replace(re, replacement)
}

function pageHtml({ url, title, ogTitle, description, image, imageAlt, jsonLd, body }) {
  let html = template
  const attr = (name, value) => (m) => m.replace(/content="[^"]*"/, `content="${esc(value)}"`)
  html = setOnce(html, /<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`, 'title')
  html = setOnce(html, /<meta name="description"[^>]*>/, attr('description', description), 'description')
  html = setOnce(html, /<link rel="canonical"[^>]*>/, `<link rel="canonical" href="${esc(url)}">`, 'canonical')
  html = setOnce(html, /<meta property="og:title"[^>]*>/, attr('og:title', ogTitle), 'og:title')
  html = setOnce(html, /<meta property="og:description"[^>]*>/, attr('og:description', description), 'og:description')
  html = setOnce(html, /<meta property="og:url"[^>]*>/, attr('og:url', url), 'og:url')
  html = setOnce(html, /<meta property="og:image"[^>]*>/, attr('og:image', image), 'og:image')
  html = setOnce(html, /<meta property="og:image:alt"[^>]*>/, attr('og:image:alt', imageAlt), 'og:image:alt')
  html = setOnce(html, /<meta name="twitter:title"[^>]*>/, attr('twitter:title', ogTitle), 'twitter:title')
  html = setOnce(html, /<meta name="twitter:description"[^>]*>/, attr('twitter:description', description), 'twitter:description')
  html = setOnce(html, /<meta name="twitter:image"[^>]*>/, attr('twitter:image', image), 'twitter:image')
  html = setOnce(html, /<meta name="twitter:image:alt"[^>]*>/, attr('twitter:image:alt', imageAlt), 'twitter:image:alt')
  html = setOnce(
    html,
    /<script type="application\/ld\+json" id="structured-data">[\s\S]*?<\/script>/,
    `<script type="application/ld+json" id="structured-data">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>`,
    'JSON-LD block'
  )
  html = setOnce(html, /<!--prerender-->/, prerender(body), 'prerender placeholder')
  return html
}

const PERSON = { '@type': 'Person', '@id': `${SITE}/#person`, name: 'Samo Drole', url: `${SITE}/`, sameAs: ['https://x.com/samodrole'] }
const WEBSITE = { '@type': 'WebSite', '@id': `${HOME}#website`, url: HOME, name: BRAND, inLanguage: 'en', publisher: { '@id': PERSON['@id'] } }

function jsonLdFor({ url, name, description, image, about }) {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      WEBSITE,
      PERSON,
      {
        '@type': 'WebPage',
        '@id': `${url}#page`,
        url,
        name,
        description,
        inLanguage: 'en',
        isPartOf: { '@id': WEBSITE['@id'] },
        primaryImageOfPage: { '@type': 'ImageObject', url: image, width: W, height: H },
        ...(about ? { about } : {}),
        breadcrumb: {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: BRAND, item: HOME },
            { '@type': 'ListItem', position: 2, name, item: url },
          ],
        },
      },
    ],
  }
}

const link = (p, text) => `<a href="${BASE}${p}">${esc(text)}</a>`
const footer = `<p class="prerender-nav"><a href="${BASE}">Read the story</a> · <a href="${BASE}explorer/">Open the explorer</a></p>`

const pages = []
async function addPage(p) {
  if (!wanted(p.path)) return
  const url = HOME + p.path
  const image = await renderCard(p.image, p.card)
  const jsonLd = p.jsonLd ?? jsonLdFor({ url, name: p.ogTitle, description: p.description, image, about: p.about })
  const html = pageHtml({ ...p, url, image, jsonLd })
  const out = path.join(DIST, p.path, 'index.html')
  await mkdir(path.dirname(out), { recursive: true })
  await writeFile(out, html)
  pages.push({ url, image, priority: p.priority ?? 0.5 })
}

// Constructors -------------------------------------------------------------------------------

for (const c of constructors) {
  const p = constructorProfile(c.id, { shareUrl: '' })
  if (!p) continue
  const slug = share.readableSlug(c.name)
  const color = colorOf(c.id)
  const titleSet = new Set(p.titleYears)
  const active = new Set(p.years)
  const headline = p.titles
    ? `${p.name}: ${plural(p.titles, "constructors' title")} and ${plural(p.wins, 'Grand Prix win')}, ${p.span}`
    : `${p.name} in Grand Prix racing, ${p.span}: ${plural(p.wins, 'win')} in ${plural(p.races, 'race')}`
  const description = clip(stripTags(p.share.text).replace(/\s*From Machines That Conquered:?\s*$/, '') + ` ${p.seasons} seasons in the premier class, season by season.`)
  await addPage({
    path: `constructor/${slug}/`,
    image: `constructor/${slug}.png`,
    title: `${p.titles ? `${p.name}: ${p.titles} ${p.titles === 1 ? 'title' : 'titles'}, ${fmt(p.wins)} wins` : `${p.name} in Grand Prix racing`}, ${p.span} — ${BRAND}`,
    ogTitle: `${p.name} · ${p.span}`,
    description,
    imageAlt: `${headline}. A strip of every season since ${MIN_YEAR}, with ${p.name}'s title seasons lit.`,
    about: { '@type': 'Organization', name: p.fullName || p.name, ...(p.country ? { location: p.country } : {}) },
    priority: p.titles ? 0.8 : 0.5,
    card: card({
      kicker: `Constructor${p.country ? ` · ${p.country}` : ''}`,
      title: p.name,
      subtitle: `${p.span} · ${plural(p.seasons, 'season')} · ${plural(p.races, 'race')}`,
      stats: [
        stat(fmt(p.titles), "constructors' titles"),
        stat(fmt(p.wins), 'Grand Prix wins'),
        stat(fmt(p.riderTitles ?? 0), "riders' titles"),
      ],
      strip: seasonStrip(championCell((y) => titleSet.has(y)), { sub: (y) => (active.has(y) ? color : null) }),
      accent: color,
    }),
    body: [
      `<h1>${esc(p.name)}</h1>`,
      `<p>${esc(headline)}.</p>`,
      p.story ? `<p>${esc(p.story)}</p>` : '',
      p.facts?.length ? `<ul>${p.facts.map((f) => `<li>${f}</li>`).join('')}</ul>` : '',
      p.topRiders?.length
        ? `<h2>Riders</h2><ul>${p.topRiders
            .slice(0, 8)
            .map((r) => `<li>${share.notableRiderIds().has(r.id) ? link(`rider/${share.riderSlug(r.id)}/`, r.name) : esc(r.name)}${r.wins ? `: ${plural(r.wins, 'win')}` : ''}</li>`)
            .join('')}</ul>`
        : '',
      footer,
    ].join(''),
  })
}

// Riders -------------------------------------------------------------------------------------

for (const id of share.notableRiderIds()) {
  const r = riderById.get(id)
  const path_ = getRiderPath(id)
  if (!r || !path_) continue
  const slug = share.riderSlug(id)
  const rows = riderRows(id)
  // The constructor each season was mostly raced for.
  const bySeason = new Map()
  for (const row of rows) {
    const cur = bySeason.get(row.year)
    if (!cur || row.races > cur.races) bySeason.set(row.year, row)
  }
  const titleYears = new Set(rows.filter((row) => row.riderTitle).map((row) => row.year))
  const seasons = bySeason.size
  const makers = [...new Set(path_.stops.map((s) => s.name))]
  const route = path_.stops
    .map((s) => `${s.name} (${s.ranges.map(([a, b]) => shortRange(a, b)).join(', ')}${s.wins ? `, ${plural(s.wins, 'win')}` : ''})`)
    .join(', ')
  const span = shortRange(path_.from, path_.to)
  const titlesPart = r.champs ? `, ${plural(r.champs, "riders' title")}` : ''
  const description = clip(`${r.label}'s premier-class career, ${span}: ${plural(r.wins, 'Grand Prix win')}${titlesPart}. ${route}.`)
  const accent = colorOf(path_.stops.at(-1)?.constructorId ?? path_.stops[0]?.constructorId)
  await addPage({
    path: `rider/${slug}/`,
    image: `rider/${slug}.png`,
    title: `${r.label}: ${plural(r.wins, 'premier-class win')}${titlesPart}, ${span} — ${BRAND}`,
    ogTitle: `${r.label} · ${span}`,
    description,
    imageAlt: `${r.label}, ${span}: ${plural(r.wins, 'win')}${titlesPart}, for ${makers.join(', ')}. A strip of every season since ${MIN_YEAR}, his seasons in his bikes' colours.`,
    about: { '@type': 'Person', name: r.label },
    priority: r.champs ? 0.7 : 0.4,
    card: card({
      kicker: `Rider · ${makers.length > 3 ? `${makers.slice(0, 3).join(' · ')} +${makers.length - 3}` : makers.join(' · ')}`,
      title: r.label,
      subtitle: `${span} · ${plural(seasons, 'season')} in the premier class`,
      stats: [
        stat(fmt(r.wins), 'Grand Prix wins'),
        stat(fmt(r.champs ?? 0), "riders' titles"),
        stat(fmt(makers.length), makers.length === 1 ? 'constructor' : 'constructors'),
      ],
      strip: seasonStrip((y) => {
        const row = bySeason.get(y)
        return row ? { color: colorOf(row.cid), mark: titleYears.has(y) } : { color: EMPTY }
      }),
      accent,
    }),
    body: [
      `<h1>${esc(r.label)}</h1>`,
      `<p>${esc(description)}</p>`,
      `<ol>${path_.stops
        .map((s) => `<li>${link(`constructor/${share.readableSlug(s.name)}/`, s.name)}: ${s.ranges.map(([a, b]) => shortRange(a, b)).join(', ')}${s.wins ? `, ${plural(s.wins, 'win')}` : ''}</li>`)
        .join('')}</ol>`,
      footer,
    ].join(''),
  })
}

// Explorer questions (Chapter V) and chapter entries to the explorer ------------------------------

for (const q of [...EXPLORER_PRESETS, ...CHAPTER_PRESETS]) {
  const chapter = q.kind === 'chapter' ? STORY_CHAPTERS.find((c) => c.id === q.chapterId) : null
  const { from, to } = q.view
  // A question that lists seasons (the titles that split) lights just those on its card.
  const listed = q.seasons?.length ? new Set(q.seasons.map((s) => s.year)) : null
  const lit = listed ? (y) => listed.has(y) : (y) => y >= from && y <= to
  const span = listed ? `${listed.size} seasons` : shortRange(from, to)
  const title = chapter ? `Chapter ${chapter.numeral}: ${chapter.title}` : q.question
  const description = clip(stripTags(chapter ? q.answer : `${q.teaser} ${q.answer}`))
  await addPage({
    path: `question/${q.id}/`,
    image: `question/${q.id}.png`,
    title: `${title} — ${BRAND} explorer`,
    ogTitle: chapter ? `${title}, in the explorer` : q.question,
    description,
    imageAlt: listed
      ? `${title}. The ${listed.size} seasons it is about lit on a strip of every constructors' champion since ${MIN_YEAR}.`
      : `${title}. Seasons ${shortRange(from, to)} lit on a strip of every constructors' champion since ${MIN_YEAR}.`,
    card: card({
      kicker: chapter ? `Explorer · Chapter ${chapter.numeral} · ${span}` : `A question for the explorer · ${span}`,
      title: chapter ? chapter.title : q.question,
      size: chapter ? titleSize(chapter.title) : q.question.length > 70 ? 52 : 60,
      body: chapter ? sentences(stripTags(q.answer), 180) : q.teaser,
      strip: seasonStrip(championCell(lit)),
    }),
    body: [`<h1>${esc(title)}</h1>`, chapter ? '' : `<p>${esc(q.teaser)}</p>`, `<p>${esc(stripTags(q.answer))}</p>`, footer].join(''),
  })
}

// Story chapters -----------------------------------------------------------------------------

for (const ch of STORY_CHAPTERS) {
  const slug = share.chapterSlug(ch)
  const story = CHAPTER_STORY[ch.id]
  const range = shortRange(ch.from, ch.to)
  const description = clip(story?.summary ?? `Chapter ${ch.numeral} of ${BRAND}, ${range}.`)
  await addPage({
    path: `chapter/${slug}/`,
    image: `chapter/${slug}.png`,
    title: `Chapter ${ch.numeral}: ${ch.title}, ${range} — ${BRAND}`,
    ogTitle: `Chapter ${ch.numeral}: ${ch.title}`,
    description,
    imageAlt: `Chapter ${ch.numeral}, ${ch.title}, ${range}: its seasons lit on a strip of every constructors' champion since ${MIN_YEAR}.`,
    priority: 0.9,
    card: card({
      kicker: `Chapter ${ch.numeral} · ${range}`,
      title: ch.title,
      body: story ? sentences(story.summary, 180) : null,
      strip: seasonStrip(championCell((y) => y >= ch.from && y <= ch.to), { chapterLabels: true }),
    }),
    body: [
      `<h1>Chapter ${ch.numeral}: ${esc(ch.title)}</h1>`,
      `<p>${range}</p>`,
      story ? `<p>${esc(story.summary)}</p>` : '',
      story?.focus?.length
        ? `<ul>${story.focus
            .map((f) => {
              const c = constructorById.get(f.id)
              const label = c ? link(`constructor/${share.readableSlug(c.name)}/`, c.name) : esc(riderById.get(f.id)?.label ?? f.id)
              return `<li>${label}: ${esc(f.note)}</li>`
            })
            .join('')}</ul>`
        : '',
      footer,
    ].join(''),
  })
}

// Explorer -----------------------------------------------------------------------------------

const explorerDescription = `Every constructor and rider of ${SEASONS} seasons of Grand Prix motorcycle racing as one network: ${fmt(constructors.length)} constructors, ${fmt(riders.length)} riders, ${MIN_YEAR}–${CURRENT_YEAR}.`
await addPage({
  path: 'explorer/',
  image: 'explorer.png',
  title: `Explorer: every constructor and rider, ${MIN_YEAR}–${CURRENT_YEAR} — ${BRAND}`,
  ogTitle: `The explorer: every constructor and rider, ${MIN_YEAR}–${CURRENT_YEAR}`,
  description: clip(explorerDescription),
  imageAlt: `${BRAND} explorer. A strip of every constructors' champion since ${MIN_YEAR}.`,
  priority: 0.9,
  card: card({
    kicker: 'Explorer',
    title: 'Every constructor, every rider',
    size: 84,
    body: `${fmt(constructors.length)} constructors and ${fmt(riders.length)} riders across ${SEASONS} seasons, as one network you can explore.`,
    strip: seasonStrip(championCell(() => true)),
  }),
  body: [
    `<h1>Explorer</h1>`,
    `<p>${esc(explorerDescription)}</p>`,
    `<h2>Questions to bring to it</h2><ul>${EXPLORER_PRESETS.map((q) => `<li>${link(`question/${q.id}/`, q.question)}</li>`).join('')}</ul>`,
    footer,
  ].join(''),
})

// Home ---------------------------------------------------------------------------------------

const homeImage = !wanted('home') ? null : await renderCard(
  'home.png',
  card({
    kicker: `Grand Prix motorcycle racing · ${MIN_YEAR}–${CURRENT_YEAR}`,
    title: BRAND,
    size: 104,
    body: 'Seventy-eight seasons, told through the machines that won them.',
    strip: seasonStrip(championCell(() => true), { chapterLabels: true }),
  })
)
if (homeImage) {
  const champions = constructors.filter((c) => c.champs > 0).sort((a, b) => b.champs - a.champs || a.name.localeCompare(b.name))
  const winners = riders.filter((r) => r.champs > 0).sort((a, b) => b.champs - a.champs || b.wins - a.wins)
  const body = [
    `<h1>${BRAND}</h1>`,
    `<p>Seventy-eight seasons of Grand Prix motorcycle racing, told through the machines that won them.</p>`,
    `<h2>The story</h2><ol>${STORY_CHAPTERS.map(
      (ch) => `<li>${link(`chapter/${share.chapterSlug(ch)}/`, `Chapter ${ch.numeral}: ${ch.title}`)}, ${shortRange(ch.from, ch.to)}. ${esc(CHAPTER_STORY[ch.id]?.summary ?? '')}</li>`
    ).join('')}</ol>`,
    `<h2>Constructors' champions</h2><ul>${champions.map((c) => `<li>${link(`constructor/${share.readableSlug(c.name)}/`, c.name)}: ${plural(c.champs, 'title')}, ${plural(c.wins, 'win')}</li>`).join('')}</ul>`,
    `<h2>Riders' champions</h2><ul>${winners.map((r) => `<li>${link(`rider/${share.riderSlug(r.id)}/`, r.label)}: ${plural(r.champs, 'title')}, ${plural(r.wins, 'win')}</li>`).join('')}</ul>`,
    `<p class="prerender-nav"><a href="${BASE}explorer/">Open the explorer</a></p>`,
  ].join('')
  // index.html already names og/home.png as its card image.
  let html = template
  html = setOnce(html, /<!--prerender-->/, prerender(body), 'prerender placeholder')
  await writeFile(path.join(DIST, 'index.html'), html)
  pages.unshift({ url: HOME, image: homeImage, priority: 1 })
}

// Sitemap and touch icon -----------------------------------------------------------------------

const sitemap = ONLY ? null : [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">',
  ...pages.map(
    (p) =>
      `  <url><loc>${esc(p.url)}</loc><lastmod>${TODAY}</lastmod><priority>${p.priority.toFixed(1)}</priority><image:image><image:loc>${esc(p.image)}</image:loc></image:image></url>`
  ),
  '</urlset>',
  '',
].join('\n')
if (sitemap) await writeFile(path.join(DIST, 'sitemap.xml'), sitemap)

const favicon = await readFile(path.join(ROOT, 'public/favicon.svg'), 'utf8')
const touchIcon = new Resvg(favicon, { fitTo: { mode: 'width', value: 180 }, background: '#0E0E0E' }).render().asPng()
await writeFile(path.join(DIST, 'apple-touch-icon.png'), touchIcon)

console.log(`share pages: ${pages.length} pages, ${rendered} cards rendered, ${cached} from cache`)

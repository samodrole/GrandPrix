/**
 * URL state: keeps the page (story / explorer) and the explorer's view in the address bar,
 * so explorer views can be linked and the browser's back button returns to the story.
 *
 *   ?view=explorer&from=1955&to=1965&constructor=mv-agusta&rider=geoff-duke
 *   ?view=explorer&focus=gilera
 *
 * - from / to: season range (omitted when it is the full range)
 * - constructor: constructor whose riders panel is open
 * - rider / focus: node the graph is isolated on (a rider, or a constructor)
 *
 * The story has no params. Its scroll position is kept in history.state, so going back
 * from the explorer lands at the same place in the story.
 *
 * The explorer never opens on all seventy-eight seasons by default. Entering it from the story
 * picks the era of the chapter being read (Chapter V: the season in its network chart); a bare
 * ?view=explorer opens on the latest season, and a rider or constructor link without a range
 * opens on that rider's or constructor's seasons. from/to are therefore always written.
 */
import { get } from 'svelte/store'
import { constructors, riders, getRiderSeasonsWithConstructor, MIN_YEAR, CURRENT_YEAR } from '../data/index.js'
import { STORY_CHAPTERS } from '../data/storyChapters.js'
import { currentPage, yearMin, yearMax, explorerConstructor, explorerFocus, explorerPreset, seenPresets } from './stores/ui.js'
import { presetById, chapterPresetFor } from '../data/explorerPresets.js'
import { readableSlug, riderSlug, chapterSlug } from '../data/sharePages.js'

const BASE = import.meta.env.BASE_URL

/** Same as TimelineBrush MIN_SPAN: the narrowest range the brush allows, in seasons (one season). */
const MIN_SPAN = 1
const REPLACE_DEBOUNCE_MS = 250
const SCROLL_SAVE_DEBOUNCE_MS = 200
const RESTORE_MAX_MS = 1200
const OWN_KEYS = ['view', 'from', 'to', 'constructor', 'rider', 'focus', 'preset']

const constructorById = new Map(constructors.map((c) => [c.id, c]))
const constructorByReadable = new Map(constructors.map((c) => [readableSlug(c.name), c]))
const riderById = new Map(riders.map((r) => [r.id, r]))

function constructorToParam(id) {
  const c = constructorById.get(id)
  return c ? readableSlug(c.name) : id
}

function constructorFromParam(value) {
  if (!value) return null
  const v = value.trim().toLowerCase()
  const c = constructorByReadable.get(v) || constructorById.get(v)
  return c ? c.id : null
}

const riderToParam = riderSlug

/** 'geoff-duke' -> 'r_geoff_duke' (null if no such rider) */
function riderFromParam(value) {
  if (!value) return null
  const id = 'r_' + value.trim().toLowerCase().replace(/-/g, '_').replace(/[^a-z0-9_]/g, '')
  return riderById.has(id) ? id : null
}

function parseYear(value) {
  if (value == null || value === '') return null
  const n = Number.parseInt(value, 10)
  return Number.isFinite(n) ? n : null
}

/** Clamp a range to the dataset and to the brush's minimum span (MIN_SPAN seasons, inclusive). */
function clampRange(from, to) {
  let lo = Math.max(MIN_YEAR, Math.min(CURRENT_YEAR, from ?? MIN_YEAR))
  let hi = Math.max(MIN_YEAR, Math.min(CURRENT_YEAR, to ?? CURRENT_YEAR))
  if (lo > hi) [lo, hi] = [hi, lo]
  if (hi - lo + 1 < MIN_SPAN) {
    hi = Math.min(CURRENT_YEAR, lo + MIN_SPAN - 1)
    lo = Math.max(MIN_YEAR, hi - MIN_SPAN + 1)
  }
  return [lo, hi]
}

/** Default explorer range: the latest season on its own. */
function latestSeasonRange() {
  return clampRange(CURRENT_YEAR - MIN_SPAN + 1, CURRENT_YEAR)
}

/** Seasons a rider or constructor was active, as a clamped range (null if unknown). */
function entitySpan(id) {
  if (!id) return null
  let lo = Infinity
  let hi = -Infinity
  const rider = riderById.get(id)
  if (rider) {
    for (const cid of Object.keys(rider.racesByConstructor || {})) {
      for (const y of getRiderSeasonsWithConstructor(rider.label, cid)) {
        lo = Math.min(lo, y)
        hi = Math.max(hi, y)
      }
    }
  } else {
    for (const [a, b] of constructorById.get(id)?.segments || []) {
      lo = Math.min(lo, a)
      hi = Math.max(hi, b)
    }
  }
  return Number.isFinite(lo) ? clampRange(lo, hi) : null
}

/** Range for an explorer view that names no seasons: the selection's seasons, else the latest season. */
function defaultRange(focus, constructor) {
  return entitySpan(focus) ?? entitySpan(constructor) ?? latestSeasonRange()
}

/** Read app state from a query string. */
export function parseSearch(search) {
  const p = new URLSearchParams(search)
  const view = p.get('view') === 'explorer' ? 'explorer' : 'story'
  const constructor = constructorFromParam(p.get('constructor'))
  const focus = riderFromParam(p.get('rider')) ?? constructorFromParam(p.get('focus'))
  const hasRange = p.has('from') || p.has('to')
  const [from, to] = view === 'explorer' && !hasRange
    ? defaultRange(focus, constructor)
    : clampRange(parseYear(p.get('from')), parseYear(p.get('to')))
  const preset = view === 'explorer' && presetById.has(p.get('preset')) ? p.get('preset') : null
  return { view, from, to, constructor, focus, preset }
}

/** Current app state from the stores. */
function readState() {
  return {
    view: get(currentPage) === 'explorer' ? 'explorer' : 'story',
    from: get(yearMin) ?? MIN_YEAR,
    to: get(yearMax) ?? CURRENT_YEAR,
    constructor: get(explorerConstructor),
    focus: get(explorerFocus),
    preset: get(explorerPreset),
  }
}

/** Our query params for a state (none for the story). */
function ownParams(state) {
  const p = new URLSearchParams()
  if (state.view === 'explorer') {
    p.set('view', 'explorer')
    // Always explicit: a URL without a range means the curated default, not all seasons.
    p.set('from', String(state.from))
    p.set('to', String(state.to))
    if (state.constructor) p.set('constructor', constructorToParam(state.constructor))
    if (state.focus) {
      if (state.focus.startsWith('r_')) p.set('rider', riderToParam(state.focus))
      else p.set('focus', constructorToParam(state.focus))
    }
    if (state.preset) p.set('preset', state.preset)
  }
  return p
}

/** `search` without our params, with `own` appended: other params (utm_* and the like) survive. */
function mergeSearch(search, own) {
  const p = new URLSearchParams(search)
  for (const k of OWN_KEYS) p.delete(k)
  for (const [k, v] of own) p.set(k, v)
  return p.toString()
}

/** Build the URL for a state, keeping any query params and hash that are not ours. */
export function buildUrl(state) {
  const qs = mergeSearch(window.location.search, ownParams(state))
  return window.location.pathname + (qs ? '?' + qs : '') + window.location.hash
}

/** Scroll position of the story (inner scroller and window). */
function readStoryScroll() {
  const el = document.querySelector('.story-scroll')
  return { storyScroll: el ? el.scrollTop : 0, windowScroll: window.scrollY || 0 }
}

let applying = false
let restoreToken = 0
/** Set by openExplorer(): the next story -> explorer switch keeps the state it was given. */
let explicitEntry = false

/**
 * The era the reader is in when leaving the story: the last story section whose top is at or
 * above the middle of the viewport. Chapters I-IV give their seasons; Chapter V (and the footer
 * after it) gives the season shown in its network chart; the intro gives the latest season.
 */
function readerEra() {
  const mid = window.innerHeight / 2
  let active = null
  for (const el of document.querySelectorAll('.story-section[id]')) {
    if (el.getBoundingClientRect().top <= mid) active = el
  }
  const chapter = active && STORY_CHAPTERS.find((c) => c.id === active.id)
  if (chapter) return [...clampRange(chapter.from, chapter.to), chapterPresetFor(chapter.id)]
  if (active?.id === 'story-5') {
    const season = parseYear(active.querySelector('[data-season]')?.getAttribute('data-season'))
    if (season != null) return clampRange(season - 1, season)
  }
  return latestSeasonRange()
}

/**
 * Put the story back at a saved scroll position once it has mounted.
 * The story is rebuilt from scratch and its charts settle over a few frames, so keep
 * re-applying the position until it holds, the time runs out, or the reader scrolls.
 */
function restoreStoryScroll(saved) {
  if (!saved) return
  const target = saved.storyScroll || 0
  const targetWindow = saved.windowScroll || 0
  const token = ++restoreToken
  const start = performance.now()
  let stableFrames = 0
  let userScrolled = false
  const stop = () => { userScrolled = true }
  const opts = { passive: true, capture: true }
  window.addEventListener('wheel', stop, opts)
  window.addEventListener('touchstart', stop, opts)
  window.addEventListener('keydown', stop, opts)
  const cleanup = () => {
    window.removeEventListener('wheel', stop, opts)
    window.removeEventListener('touchstart', stop, opts)
    window.removeEventListener('keydown', stop, opts)
  }
  const step = () => {
    if (token !== restoreToken || userScrolled || get(currentPage) !== 'story') return cleanup()
    const el = document.querySelector('.story-scroll')
    if (el) {
      const innerOk = Math.abs(el.scrollTop - target) <= 1
      const windowOk = Math.abs(window.scrollY - targetWindow) <= 1
      if (innerOk && windowOk) {
        stableFrames++
      } else {
        if (!innerOk) el.scrollTop = target
        if (!windowOk) window.scrollTo(0, targetWindow)
        stableFrames = 0
      }
    }
    if (stableFrames >= 6 || performance.now() - start > RESTORE_MAX_MS) return cleanup()
    requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
}

/** Set the stores from a state without writing history. */
function applyState(state) {
  applying = true
  try {
    yearMin.set(state.from)
    yearMax.set(state.to)
    explorerConstructor.set(state.constructor)
    explorerFocus.set(state.focus)
    explorerPreset.set(state.preset ?? null)
    if (state.preset) seenPresets.update((s) => (s.has(state.preset) ? s : new Set([...s, state.preset])))
    currentPage.set(state.view)
  } finally {
    applying = false
  }
}

let replaceTimer = null
let sharedTitle = false

function resetSharedTitle() {
  if (!sharedTitle) return
  sharedTitle = false
  document.title = document.querySelector('meta[property="og:site_name"]')?.getAttribute('content') || document.title
}

function replaceNow() {
  clearTimeout(replaceTimer)
  replaceTimer = null
  const url = buildUrl(readState())
  if (url !== window.location.pathname + window.location.search + window.location.hash) {
    resetSharedTitle()
    history.replaceState(history.state, '', url)
  }
}

function scheduleReplace() {
  clearTimeout(replaceTimer)
  replaceTimer = setTimeout(replaceNow, REPLACE_DEBOUNCE_MS)
}

/** Save the story's scroll in the current history entry (debounced while reading). */
let scrollSaveTimer = null
function saveStoryScrollNow() {
  clearTimeout(scrollSaveTimer)
  scrollSaveTimer = null
  if (get(currentPage) !== 'story') return
  history.replaceState({ ...(history.state || {}), ...readStoryScroll() }, '')
}

/**
 * Read a view object by its own keys only: destructuring `{ constructor = null }` from an object
 * without that key would pick up Object.prototype.constructor (a function), not null.
 */
function normalizeView(view) {
  const own = (k) => (view && Object.hasOwn(view, k) ? view[k] : undefined)
  return {
    from: own('from'),
    to: own('to'),
    constructor: typeof own('constructor') === 'string' ? own('constructor') : null,
    focus: typeof own('focus') === 'string' ? own('focus') : null,
    preset: typeof own('preset') === 'string' && presetById.has(own('preset')) ? own('preset') : null,
  }
}

/**
 * Open the explorer on a given view (for links from the story). Leave from/to out to use the
 * selection's seasons, or the latest season when nothing is selected.
 * @param {{ from?: number, to?: number, constructor?: string | null, focus?: string | null }} [view]
 */
export function openExplorer(view = {}) {
  const { from, to, constructor, focus, preset } = normalizeView(view)
  const [lo, hi] = from != null || to != null ? clampRange(from, to) : defaultRange(focus, constructor)
  if (get(currentPage) === 'explorer') {
    applyState({ view: 'explorer', from: lo, to: hi, constructor, focus, preset })
    replaceNow()
    return
  }
  applyState({ view: 'story', from: lo, to: hi, constructor, focus, preset })
  explicitEntry = true
  currentPage.set('explorer')
}

/**
 * The URL openExplorer() would show, for real <a href> links (copy link, open in new tab).
 * @param {{ from?: number, to?: number, constructor?: string | null, focus?: string | null }} [view]
 */
export function explorerHref(view = {}) {
  const { from, to, constructor, focus, preset } = normalizeView(view)
  const [lo, hi] = from != null || to != null ? clampRange(from, to) : defaultRange(focus, constructor)
  return buildUrl({ view: 'explorer', from: lo, to: hi, constructor, focus, preset })
}

/**
 * The query string (no '?') that opens the explorer on a view, as explorerHref() would. Needs no
 * window, so the share-page build can use it too.
 */
export function explorerSearch(view = {}) {
  const { from, to, constructor, focus, preset } = normalizeView(view)
  const [lo, hi] = from != null || to != null ? clampRange(from, to) : defaultRange(focus, constructor)
  return ownParams({ view: 'explorer', from: lo, to: hi, constructor, focus, preset }).toString()
}

const SHARE_PATH = /^(constructor|rider|question|chapter|explorer)\/(?:([a-z0-9-]+)\/?)?(?:index\.html)?$/

/**
 * The view a share-page path stands for ('constructor/honda/' and the like, see sharePages.js),
 * as { search, hash }, or null when the path is not one.
 */
export function resolveSharePath(pathname) {
  if (!pathname.startsWith(BASE)) return null
  const m = pathname.slice(BASE.length).match(SHARE_PATH)
  if (!m) return null
  const [, kind, slug] = m
  if (kind === 'explorer') return slug ? null : { search: explorerSearch({}), hash: '' }
  if (!slug) return null
  if (kind === 'constructor') {
    const id = constructorFromParam(slug)
    return id ? { search: explorerSearch({ constructor: id }), hash: '' } : null
  }
  if (kind === 'rider') {
    const id = riderFromParam(slug)
    return id ? { search: explorerSearch({ focus: id }), hash: '' } : null
  }
  if (kind === 'question') {
    const p = presetById.get(slug)
    return p ? { search: explorerSearch({ ...p.view, preset: slug }), hash: '' } : null
  }
  const ch = STORY_CHAPTERS.find((c) => chapterSlug(c) === slug)
  return ch ? { search: '', hash: `#${ch.id}` } : null
}

/** Open one of Chapter V's question presets: its view, with the answer card shown. */
export function openPreset(id) {
  const p = presetById.get(id)
  if (p) openExplorer({ ...p.view, preset: id })
}

/** href for a preset, for real links. */
export function presetHref(id) {
  const p = presetById.get(id)
  return p ? explorerHref({ ...p.view, preset: id }) : '#'
}

/**
 * Leave the explorer for the story. When the explorer was opened from the story, go back in
 * history so the story returns at the reader's place; otherwise open the story at the top.
 */
export function backToStory() {
  if (get(currentPage) === 'explorer' && history.state?.fromStory) history.back()
  else currentPage.set('story')
}

export function initUrlState() {
  if (typeof window === 'undefined') return
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual'

  // A share page (constructor/honda/ …) boots the app on the view it stands for, at the app's root.
  const shared = resolveSharePath(window.location.pathname)
  if (shared) {
    const qs = mergeSearch(window.location.search, new URLSearchParams(shared.search))
    history.replaceState(history.state, '', BASE + (qs ? '?' + qs : '') + (shared.hash || window.location.hash))
  }
  // A share page (by path, or served for an explorer link) is titled for what was shared
  // ("Honda: 25 titles …"); once the reader moves on, fall back to the site's name.
  const canonical = document.querySelector('link[rel="canonical"]')?.getAttribute('href') ?? ''
  sharedTitle = !!shared || (canonical !== '' && !canonical.endsWith(BASE))

  const initial = parseSearch(window.location.search)
  applyState(initial)
  history.replaceState({ ...(history.state || {}) }, '', buildUrl(readState()))
  const saved = history.state
  if (initial.view === 'story' && (saved?.storyScroll || saved?.windowScroll)) restoreStoryScroll(saved)

  let lastPage = get(currentPage)
  currentPage.subscribe((page) => {
    if (page === lastPage) return
    const prev = lastPage
    lastPage = page
    if (applying) return
    // Leaving the story: remember where the reader was (the story DOM is still mounted here),
    // and open the explorer on the era they were reading about.
    if (prev === 'story') {
      clearTimeout(scrollSaveTimer)
      history.replaceState({ ...(history.state || {}), ...readStoryScroll() }, '')
      if (page === 'explorer') {
        if (explicitEntry) {
          explicitEntry = false
        } else {
          // Entering from a chapter shows that chapter's card and highlights in the explorer.
          const [from, to, preset = null] = readerEra()
          applyState({ view: 'explorer', from, to, constructor: null, focus: null, preset })
        }
      }
    } else if (replaceTimer) {
      // Leaving the explorer with an update still pending: write it first.
      replaceNow()
    }
    resetSharedTitle()
    // fromStory: this explorer entry sits right after a story entry, so "Back to story" can go back.
    history.pushState(prev === 'story' ? { fromStory: true } : {}, '', buildUrl(readState()))
  })

  const onExplorerChange = () => {
    if (applying || get(currentPage) !== 'explorer') return
    scheduleReplace()
  }
  yearMin.subscribe(onExplorerChange)
  yearMax.subscribe(onExplorerChange)
  explorerConstructor.subscribe(onExplorerChange)
  explorerFocus.subscribe(onExplorerChange)
  explorerPreset.subscribe(onExplorerChange)

  // Keep the story's scroll in history while reading, so a reload or a later back lands there too.
  // The story scrolls the window in the normal layout and .story-scroll when it is boxed in.
  document.addEventListener('scroll', (e) => {
    const t = e.target
    const isStoryScroller = t === document || (t instanceof Element && t.classList.contains('story-scroll'))
    if (!isStoryScroller || get(currentPage) !== 'story') return
    clearTimeout(scrollSaveTimer)
    scrollSaveTimer = setTimeout(saveStoryScrollNow, SCROLL_SAVE_DEBOUNCE_MS)
  }, { capture: true, passive: true })

  window.addEventListener('popstate', (e) => {
    clearTimeout(replaceTimer)
    replaceTimer = null
    clearTimeout(scrollSaveTimer)
    scrollSaveTimer = null
    const state = parseSearch(window.location.search)
    applyState(state)
    lastPage = state.view
    if (state.view === 'story') restoreStoryScroll(e.state)
  })
}

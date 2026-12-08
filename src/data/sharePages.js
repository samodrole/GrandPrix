/**
 * Share pages: short path URLs with their own title, description and card image, one per
 * constructor, notable rider, explorer question and story chapter, plus the explorer itself.
 *
 *   constructor/honda/    -> explorer, Honda's profile open
 *   rider/geoff-duke/     -> explorer, isolated on Geoff Duke
 *   question/<preset id>/ -> explorer, that question's view and answer card
 *   chapter/the-long-reign/ -> the story, at that chapter
 *   explorer/             -> explorer, latest season
 *
 * scripts/build-share-pages.js writes a static HTML page and card image for each at build time;
 * the app maps the path to its view on load (urlState.js), so the paths also work without them.
 */
import { constructors, riders } from './index.js'
import { getCrossers } from './riderPaths.js'
import { STORY_CHAPTERS } from './storyChapters.js'
import { presetById } from './explorerPresets.js'

/** URL-friendly name: 'MV Agusta' -> 'mv-agusta' (the explorer's ?constructor= value too). */
export function readableSlug(name) {
  return (name || '').trim().toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '')
}

/** 'r_geoff_duke' -> 'geoff-duke' */
export function riderSlug(id) {
  return id.replace(/^r_/, '').replace(/_/g, '-')
}

/** 'The Long Reign' -> 'the-long-reign' */
export const chapterSlug = (chapter) => readableSlug(chapter.title)

const constructorById = new Map(constructors.map((c) => [c.id, c]))

let notable = null
/** Riders with a share page: premier-class race winners, and riders who crossed between factories. */
export function notableRiderIds() {
  if (!notable) {
    notable = new Set([...riders.filter((r) => r.wins > 0).map((r) => r.id), ...getCrossers().map((p) => p.id)])
  }
  return notable
}

/**
 * Path of the share page for a view, relative to the app's base ('constructor/honda/'), or null
 * when the view has none. A constructor profile wins over a focus; a focus over a question.
 * @param {{ constructor?: string | null, focus?: string | null, preset?: string | null, chapter?: string | null }} view
 */
export function sharePath({ constructor = null, focus = null, preset = null, chapter = null } = {}) {
  if (chapter) {
    const ch = STORY_CHAPTERS.find((c) => c.id === chapter)
    return ch ? `chapter/${chapterSlug(ch)}/` : null
  }
  if (constructor) {
    const c = constructorById.get(constructor)
    return c ? `constructor/${readableSlug(c.name)}/` : null
  }
  if (focus?.startsWith('r_')) return notableRiderIds().has(focus) ? `rider/${riderSlug(focus)}/` : null
  if (focus) return null
  if (preset) return presetById.has(preset) ? `question/${preset}/` : null
  return null
}

import { writable } from 'svelte/store'

/** Current page: 'story' (scrolling dataviz) or 'explorer' (rider network) */
export const currentPage = writable('story')

/** Nav overlay open (menu Story/Explorer); can be opened from AppNav or NetworkGraph */
export const navMenuOpen = writable(false)

/** Active filter on the Cards view */
export const cardFilter = writable('all')

/** Year range filter — applied globally; timeline brush and views use this */
export const yearMin = writable(null) // set on init to MIN_YEAR
export const yearMax = writable(null) // set on init to CURRENT_YEAR

/** Incremented when timeline "Reset Time" is used; NetworkGraph resets its sliders to full range. */
export const timeRangeResetTrigger = writable(0)

/** Timeline play mode: when active, graph uses full range data and only display year changes for show/hide. */
export const timelinePlay = writable({
  active: false,
  year: null,
  rangeStart: null,
  rangeEnd: null
})

/** Tooltip state */
export const tooltip = writable({
  visible: false,
  x: 0,
  y: 0,
  html: '',
  kind: '',
  accent: '',
  badge: '', // optional label shown next to kind title (e.g. "Active" for constructor)
  bounds: null, // { left, top, right, bottom } in client px (optional)
  avoidSegments: null, // [{ x1,y1,x2,y2 }] in client px (optional)
  avoidRects: null, // [{ left, top, right, bottom }] in client px (optional)
})

/**
 * Show tooltip at anchor position.
 * @param {string} html - HTML content for the tooltip
 * @param {MouseEvent} [event] - Optional event for clientX/clientY
 * @param {{ kind?: string, type?: string, accent?: string, anchorX?: number, anchorY?: number, bounds?: { left, top, right, bottom }, avoidSegments?: Array<{x1,y1,x2,y2}>, avoidRects?: Array<{left,top,right,bottom}> }} [opts]
 */
export function showTooltip(html, event, opts = {}) {
  const kind = opts.kind || opts.type || ''
  const accent = opts.accent || ''
  const badge = opts.badge ?? ''
  const x = Number.isFinite(opts.anchorX) ? opts.anchorX : (event?.clientX ?? 0)
  const y = Number.isFinite(opts.anchorY) ? opts.anchorY : (event?.clientY ?? 0)
  const bounds = opts.bounds || null
  const avoidSegments = opts.avoidSegments || null
  const avoidRects = opts.avoidRects || null
  tooltip.set({ visible: true, x, y, html, kind, accent, badge, bounds, avoidSegments, avoidRects })
}

/** Helper to hide tooltip */
export function hideTooltip() {
  tooltip.update(t => ({ ...t, visible: false }))
}

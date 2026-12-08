<script>
  import { tooltip } from '../stores/ui.js'

  let el = $state(null)
  let tipW = $state(0)
  let tipH = $state(0)

  // Measure as soon as the new content is in the DOM (effects run before the browser paints), so
  // the first frame already uses the right size. Measuring a frame later made the card appear at
  // a spot sized for the previous tooltip, then jump.
  $effect(() => {
    if (!$tooltip.visible || !el) return
    void $tooltip.html
    tipW = el.offsetWidth
    tipH = el.offsetHeight
  })

  const VIEWPORT_FALLBACK = () => ({
    left: 0,
    top: 0,
    right: typeof window !== 'undefined' ? window.innerWidth : 0,
    bottom: typeof window !== 'undefined' ? window.innerHeight : 0,
  })

  const clamp = (v, min, max) => Math.min(max, Math.max(min, v))

  const pointInRect = (x, y, r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom

  const rectsOverlap = (a, b) =>
    !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom)

  const segIntersectsRect = (seg, rect) => {
    // Fast reject with bounding boxes
    const minX = Math.min(seg.x1, seg.x2)
    const maxX = Math.max(seg.x1, seg.x2)
    const minY = Math.min(seg.y1, seg.y2)
    const maxY = Math.max(seg.y1, seg.y2)
    if (maxX < rect.left || minX > rect.right || maxY < rect.top || minY > rect.bottom) return false

    // If either end is inside, we intersect
    if (pointInRect(seg.x1, seg.y1, rect) || pointInRect(seg.x2, seg.y2, rect)) return true

    // Otherwise, check intersection with each rect edge
    const edges = [
      { x1: rect.left, y1: rect.top, x2: rect.right, y2: rect.top },
      { x1: rect.right, y1: rect.top, x2: rect.right, y2: rect.bottom },
      { x1: rect.right, y1: rect.bottom, x2: rect.left, y2: rect.bottom },
      { x1: rect.left, y1: rect.bottom, x2: rect.left, y2: rect.top },
    ]

    const ccw = (ax, ay, bx, by, cx, cy) => (cy - ay) * (bx - ax) > (by - ay) * (cx - ax)
    const intersect = (a, b) =>
      ccw(a.x1, a.y1, b.x1, b.y1, b.x2, b.y2) !== ccw(a.x2, a.y2, b.x1, b.y1, b.x2, b.y2) &&
      ccw(a.x1, a.y1, a.x2, a.y2, b.x1, b.y1) !== ccw(a.x1, a.y1, a.x2, a.y2, b.x2, b.y2)

    const a = { x1: seg.x1, y1: seg.y1, x2: seg.x2, y2: seg.y2 }
    for (const e of edges) if (intersect(a, e)) return true
    return false
  }

  const computePlacementOrder = (anchor, bounds) => {
    const bw = Math.max(1, bounds.right - bounds.left)
    const bh = Math.max(1, bounds.bottom - bounds.top)
    const xr = (anchor.x - bounds.left) / bw
    const yr = (anchor.y - bounds.top) / bh
    if (yr > 0.66) return ['top', 'left', 'right', 'bottom']
    if (yr < 0.34) return ['bottom', 'left', 'right', 'top']
    if (xr > 0.66) return ['left', 'top', 'bottom', 'right']
    if (xr < 0.34) return ['right', 'top', 'bottom', 'left']
    return ['right', 'left', 'top', 'bottom']
  }

  const computeBestPos = (anchor, bounds, size, avoidSegments, avoidPlacements = [], avoidRects = [], around = null) => {
    const margin = 10
    const offset = 14
    // Given a box (the node), the spots sit round the box itself, so none starts on top of it.
    const gap = 8
    const mid = around ? { x: (around.left + around.right) / 2, y: (around.top + around.bottom) / 2 } : null
    const candidates = around ? {
      right: { left: around.right + gap, top: mid.y - size.h / 2 },
      left: { left: around.left - gap - size.w, top: mid.y - size.h / 2 },
      bottom: { left: mid.x - size.w / 2, top: around.bottom + gap },
      top: { left: mid.x - size.w / 2, top: around.top - gap - size.h },
      topRight: { left: around.right + gap, top: around.top - gap - size.h },
      topLeft: { left: around.left - gap - size.w, top: around.top - gap - size.h },
      bottomRight: { left: around.right + gap, top: around.bottom + gap },
      bottomLeft: { left: around.left - gap - size.w, top: around.bottom + gap },
    } : {
      right: { left: anchor.x + offset, top: anchor.y - size.h / 2 },
      left: { left: anchor.x - offset - size.w, top: anchor.y - size.h / 2 },
      bottom: { left: anchor.x - size.w / 2, top: anchor.y + offset },
      top: { left: anchor.x - size.w / 2, top: anchor.y - offset - size.h },
      // Diagonals help dodge dense connection fans
      topRight: { left: anchor.x + offset, top: anchor.y - offset - size.h },
      topLeft: { left: anchor.x - offset - size.w, top: anchor.y - offset - size.h },
      bottomRight: { left: anchor.x + offset, top: anchor.y + offset },
      bottomLeft: { left: anchor.x - offset - size.w, top: anchor.y + offset },
    }

    const tooltipRectAt = (pos) => ({
      left: pos.left - 6,
      top: pos.top - 6,
      right: pos.left + size.w + 6,
      bottom: pos.top + size.h + 6,
    })

    const overlapsNode = (pos) =>
      avoidRects?.length && avoidRects.some((r) => rectsOverlap(tooltipRectAt(pos), r))

    const penalty = (pos) => {
      const oL = Math.max((bounds.left + margin) - pos.left, 0)
      const oT = Math.max((bounds.top + margin) - pos.top, 0)
      const oR = Math.max((pos.left + size.w) - (bounds.right - margin), 0)
      const oB = Math.max((pos.top + size.h) - (bounds.bottom - margin), 0)
      let p = oL + oT + oR + oB

      const tooltipRect = tooltipRectAt(pos)

      // Avoid overlapping connection lines (canvas segments) when possible
      if (avoidSegments && avoidSegments.length) {
        const hits = avoidSegments.reduce((n, s) => n + (segIntersectsRect(s, tooltipRect) ? 1 : 0), 0)
        p += hits * 5000
      }

      // Never show over the node: disqualify placements that overlap avoidRects
      if (avoidRects && avoidRects.length) {
        if (avoidRects.some((r) => rectsOverlap(tooltipRect, r))) return Infinity
      }

      return p
    }

    // Prefer right, then top, bottom, left (so when right is blocked we move to sides/above/below, not over node)
    const order = computePlacementOrder(mid ?? anchor, bounds)
    let fullOrder = [
      ...order,
      'topRight', 'topLeft', 'bottomRight', 'bottomLeft',
    ]
    // Sides to avoid; beside a box they stay as a last resort, ahead of covering it.
    const lastResort = around ? fullOrder.filter((p) => avoidPlacements.includes(p)) : []
    if (avoidPlacements.length) {
      fullOrder = fullOrder.filter((p) => !avoidPlacements.includes(p))
    }
    if (fullOrder.length === 0) fullOrder = ['right', 'top', 'bottom']

    const withPenalty = fullOrder.map((key) => {
      const pos = { placement: key, ...candidates[key] }
      return { ...pos, p: penalty(pos) }
    })
    withPenalty.sort((a, b) => a.p - b.p)

    for (const best of withPenalty) {
      const clampedLeft = clamp(best.left, bounds.left + margin, bounds.right - margin - size.w)
      const clampedTop = clamp(best.top, bounds.top + margin, bounds.bottom - margin - size.h)
      const clamped = { left: clampedLeft, top: clampedTop }
      if (!overlapsNode(clamped)) {
        return { left: clampedLeft, top: clampedTop, placement: best.placement }
      }
    }

    if (around) {
      // Nothing clears every box: of the spots (the avoided sides too) that keep off the node
      // itself, take the one covering least of the other boxes (the selected node).
      const others = (avoidRects || []).filter((r) => r !== around)
      const overlapArea = (a, b) =>
        Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
        Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))
      let pick = null
      for (const best of [...withPenalty, ...lastResort.map((key) => ({ placement: key, ...candidates[key] }))]) {
        const clamped = {
          left: clamp(best.left, bounds.left + margin, bounds.right - margin - size.w),
          top: clamp(best.top, bounds.top + margin, bounds.bottom - margin - size.h),
        }
        const r = tooltipRectAt(clamped)
        if (rectsOverlap(r, around)) continue
        const cover = others.reduce((sum, o) => sum + overlapArea(r, o), 0)
        if (!pick || cover < pick.cover) pick = { ...clamped, placement: best.placement, cover }
      }
      if (pick) return { left: pick.left, top: pick.top, placement: pick.placement }
    }

    const fallback = withPenalty[0]
    const clampedLeft = clamp(fallback.left, bounds.left + margin, bounds.right - margin - size.w)
    const clampedTop = clamp(fallback.top, bounds.top + margin, bounds.bottom - margin - size.h)
    return { left: clampedLeft, top: clampedTop, placement: fallback.placement }
  }
</script>

{#if $tooltip.visible}
  {@const bounds = $tooltip.bounds || VIEWPORT_FALLBACK()}
  {@const anchor = { x: $tooltip.x, y: $tooltip.y }}
  {@const size = { w: tipW || 220, h: tipH || 120 }}
  {@const avoidLeft = $tooltip.kind === 'constructor' ? ['left', 'topLeft', 'bottomLeft'] : []}
  {@const pos = computeBestPos(anchor, bounds, size, $tooltip.avoidSegments, avoidLeft, $tooltip.avoidRects || [], $tooltip.around)}
  <div
    class="tooltip"
    class:constructor={$tooltip.kind === 'constructor'}
    bind:this={el}
    role="status"
    aria-live="polite"
    aria-atomic="true"
    style="left: {pos.left}px; top: {pos.top}px; --tooltip-accent: {$tooltip.accent || 'var(--accent)'}"
  >
    <div class="tooltip-kind {$tooltip.kind || ''}">
      <span>{#if $tooltip.kind === 'constructor'}Constructor{:else if $tooltip.kind === 'rider'}Rider{:else if $tooltip.kind === 'season'}Season{:else if $tooltip.kind === 'link'}Rider and constructor{:else if $tooltip.kind === 'move'}Move{:else}Data{/if}</span>
      {#if $tooltip.badge}
        <span class="tooltip-kind-badge {$tooltip.kind || ''}">{$tooltip.badge}</span>
      {/if}
    </div>
    {@html $tooltip.html}
  </div>
{/if}

<style>
  .tooltip {
    position: fixed;
    background: var(--panel2);
    border: 1px solid var(--border2);
    border-left: 3px solid var(--tooltip-accent);
    padding: 0.7rem 1rem;
    font-family: var(--font-mono);
    font-size: 0.8125rem;
    pointer-events: none;
    z-index: 1000;
    line-height: 1.5;
    min-width: 200px;
    animation: fadein 0.08s ease;
  }

  .tooltip-kind {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    font-size: 0.75rem;
    color: var(--muted);
    letter-spacing: 0.16em;
    margin-bottom: 0.35rem;
    text-transform: uppercase;
  }
  .tooltip-kind-badge {
    font-size: 0.75rem;
    letter-spacing: 0.08em;
    color: var(--green);
    flex-shrink: 0;
  }
  .tooltip-kind-badge.rider { color: #ffcc00; }

  @keyframes fadein {
    from { opacity: 0; transform: translateY(4px); }
    to   { opacity: 1; transform: translateY(0); }
  }

  :global(.tooltip strong) { display: block; font-size: 0.875rem; color: var(--tooltip-accent); letter-spacing: 0.06em; }
  :global(.tooltip .gold)  { color: var(--gold); }
  :global(.tooltip .green) { color: var(--green); }
  :global(.tooltip .tooltip-highlight) { color: var(--accent); font-weight: 600; }
  :global(.tooltip .tooltip-dim) { opacity: 0.5; color: var(--muted2); }

  /* New tooltip layout helpers (NetworkGraph) */
  :global(.tooltip .tt-name) {
    display: block;
    font-size: 0.875rem;
    color: var(--tooltip-accent);
    letter-spacing: 0.04em;
    font-weight: 650;
    line-height: 1.35;
  }
  :global(.tooltip.constructor .tt-name) {
    color: white;
  }
  :global(.tooltip .tt-sub) {
    margin-top: 0.2rem;
    margin-bottom: 0.2rem;
    line-height: 1.4;
  }
  :global(.tooltip .tt-rider-section) {
    padding-bottom: 0.5rem;
    margin-bottom: 0.1rem;
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  }
  :global(.tooltip .tt-section) { margin-top: 0.55rem; }
  :global(.tooltip .tt-section-totals) {
    padding-bottom: 0.5rem;
    margin-bottom: 0.1rem;
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  }
  :global(.tooltip .tt-totals-rows) {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }
  :global(.tooltip .tt-total-row) {
    display: flex;
    flex-direction: column;
    gap: 0.12rem;
  }
  :global(.tooltip .tt-total-kv) {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 0.12rem 0.9rem;
  }
  :global(.tooltip .tt-stacked-bar) {
    display: flex;
    height: 5px;
    min-width: 80px;
    border-radius: 2px;
    overflow: hidden;
    background: rgba(255, 255, 255, 0.06);
  }
  :global(.tooltip .tt-stacked-bar-empty) {
    background: rgba(255, 255, 255, 0.08);
  }
  :global(.tooltip .tt-stacked-segment) {
    display: block;
    height: 100%;
    min-width: 2px;
    transition: opacity 0.1s ease;
  }
  :global(.tooltip .tt-stacked-segment + .tt-stacked-segment) {
    border-left: 2px solid var(--panel2);
  }
  :global(.tooltip .tt-stacked-segment:hover) {
    opacity: 0.85;
  }
  :global(.tooltip .tt-section-title) {
    font-size: 0.75rem;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: var(--muted);
    margin-bottom: 0.2rem;
  }
  :global(.tooltip .tt-kv) { display: grid; grid-template-columns: 1fr auto; gap: 0.12rem 0.9rem; }
  :global(.tooltip .tt-k) { color: var(--muted2); }
  :global(.tooltip .tt-v) { color: rgba(255,255,255,0.92); }
  :global(.tooltip .tt-parens) { opacity: 0.55; color: var(--muted2); }
  :global(.tooltip .tt-list) { display: flex; flex-direction: column; gap: 0.14rem; }
  :global(.tooltip .tt-row) { display: grid; grid-template-columns: 1fr auto; gap: 0.3rem 0.9rem; }
  :global(.tooltip .tt-manu) { color: rgba(255,255,255,0.85); }

  /* Explorer graph cards (graphTooltips.js) */
  :global(.tooltip .tt-card) { line-height: 1.4; min-width: 320px; max-width: 420px; }
  :global(.tooltip .tt-card .tt-name) { display: flex; align-items: center; gap: 0.5rem; font-size: 1rem; }
  :global(.tooltip .tt-card .tt-name .tt-sw) { width: 10px; height: 10px; }
  :global(.tooltip .tt-head) { margin-bottom: 0.55rem; }
  :global(.tooltip .tt-meta) { margin-top: 0.15rem; color: var(--muted); font-size: 0.8125rem; letter-spacing: 0.02em; }
  :global(.tooltip .tt-scope) {
    display: flex;
    justify-content: space-between;
    gap: 0.75rem;
    padding-top: 0.45rem;
    border-top: 1px solid rgba(255, 255, 255, 0.1);
    font-size: 0.75rem;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--muted);
  }
  :global(.tooltip .tt-scope span:last-child) { color: var(--text); letter-spacing: 0.04em; }
  :global(.tooltip .tt-tiles) {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 4px;
    margin-top: 0.35rem;
  }
  :global(.tooltip .tt-tile) {
    padding: 0.4rem 0.5rem 0.35rem;
    background: rgba(255, 255, 255, 0.05);
    border-radius: 3px;
    min-width: 0;
  }
  :global(.tooltip .tt-tile-v) { font-size: 1.125rem; font-weight: 650; color: var(--text); line-height: 1.15; }
  :global(.tooltip .tt-tile.gold .tt-tile-v) { color: #ffcc00; }
  :global(.tooltip .tt-tile-k) {
    margin-top: 0.15rem;
    font-size: 0.75rem;
    color: var(--muted);
    line-height: 1.25;
  }
  :global(.tooltip .tt-tile-note) { margin-top: 0.1rem; font-size: 0.75rem; color: rgba(255, 255, 255, 0.55); white-space: nowrap; }
  :global(.tooltip .tt-block) { margin-top: 0.6rem; }
  :global(.tooltip .tt-block-title) {
    font-size: 0.75rem;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--muted);
    margin-bottom: 0.25rem;
  }
  :global(.tooltip .tt-table) { width: 100%; border-collapse: collapse; font-size: 0.8125rem; }
  :global(.tooltip .tt-table th) {
    padding: 0 0 0.2rem;
    font-weight: 400;
    font-size: 0.75rem;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--muted);
    text-align: left;
    border-bottom: 1px solid rgba(255, 255, 255, 0.1);
  }
  :global(.tooltip .tt-table td) { padding: 0.2rem 0 0; vertical-align: baseline; color: var(--text); white-space: nowrap; }
  :global(.tooltip .tt-table th + th),
  :global(.tooltip .tt-table td + td) { padding-left: 0.7rem; }
  :global(.tooltip .tt-table .n) { text-align: right; font-variant-numeric: tabular-nums; }
  :global(.tooltip .tt-table .zero) { color: rgba(255, 255, 255, 0.4); }
  :global(.tooltip .tt-table .tt-yr) { color: var(--muted); }
  :global(.tooltip .tt-table .tt-more td) { color: var(--muted); font-size: 0.75rem; padding-top: 0.25rem; }
  :global(.tooltip .tt-maker) { display: inline-flex; align-items: center; gap: 0.4rem; }
  :global(.tooltip .tt-sw) { display: inline-block; width: 8px; height: 8px; border-radius: 1px; flex-shrink: 0; }
  :global(.tooltip .tt-star) { color: #ffcc00; font-size: 0.75rem; }
  :global(.tooltip .tt-kv2) { display: grid; grid-template-columns: 7.4rem 1fr; gap: 0.6rem; font-size: 0.8125rem; color: var(--text); }
  :global(.tooltip .tt-kv2 + .tt-kv2) { margin-top: 0.15rem; }
  :global(.tooltip .tt-k2) { color: var(--muted); }
  :global(.tooltip .tt-k2.gold) { color: #ffcc00; }
  :global(.tooltip .tt-ty) { color: var(--text); }
  :global(.tooltip .tt-sep) { color: rgba(255, 255, 255, 0.35); }
  :global(.tooltip .tt-empty) { margin-top: 0.4rem; color: var(--muted); }
  :global(.tooltip .tt-table tr.tooltip-dim td) { opacity: 0.45; }
  :global(.tooltip .tt-hint) { margin-top: 0.55rem; font-size: 0.75rem; color: var(--muted); }
  /* Link and move cards */
  :global(.tooltip .tt-on) { font-weight: 400; color: var(--muted); }
  :global(.tooltip .tt-name .tt-maker) { gap: 0.35rem; }
  :global(.tooltip .tt-line) { margin-top: 0.3rem; font-size: 0.8125rem; color: var(--muted2, var(--muted)); line-height: 1.45; }
  :global(.tooltip .tt-legend-line) {
    margin-top: 0.6rem;
    padding-top: 0.45rem;
    border-top: 1px solid rgba(255, 255, 255, 0.1);
    font-size: 0.75rem;
    color: var(--muted);
    white-space: normal;
  }

  /* Season card (story title ribbon) */
  :global(.tooltip .tt-season) { line-height: 1.45; min-width: 260px; }
  :global(.tooltip .tt-season-head) { display: flex; align-items: baseline; gap: 0.55rem; margin-bottom: 0.4rem; }
  :global(.tooltip .tt-season-year) { font-size: 1.125rem; font-weight: 650; color: var(--text); letter-spacing: 0.04em; }
  :global(.tooltip .tt-season-maker) { font-size: 1rem; font-weight: 650; letter-spacing: 0.04em; }
  :global(.tooltip .tt-season-row) { display: grid; grid-template-columns: auto 1fr; gap: 0.9rem; justify-content: space-between; }
  :global(.tooltip .tt-season-row > span:last-child) { text-align: right; color: var(--text); }
  :global(.tooltip .tt-season-k) { color: var(--muted); }
  :global(.tooltip .tt-season-dim) { color: var(--muted); }
  :global(.tooltip .tt-season-hint) {
    margin-top: 0.45rem;
    padding-top: 0.4rem;
    border-top: 1px solid rgba(255, 255, 255, 0.1);
    color: var(--muted);
    font-size: 0.75rem;
    letter-spacing: 0.02em;
  }
</style>

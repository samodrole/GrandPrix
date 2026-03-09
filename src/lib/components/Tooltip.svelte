<script>
  import { tooltip } from '../stores/ui.js'

  let el = $state(null)
  let tipW = $state(0)
  let tipH = $state(0)

  $effect(() => {
    if (!$tooltip.visible) return
    // Measure after DOM paints
    requestAnimationFrame(() => {
      tipW = el?.offsetWidth ?? 0
      tipH = el?.offsetHeight ?? 0
    })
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

  const computeBestPos = (anchor, bounds, size, avoidSegments, avoidPlacements = [], avoidRects = []) => {
    const margin = 10
    const offset = 14
    const candidates = {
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
    const order = computePlacementOrder(anchor, bounds)
    let fullOrder = [
      ...order,
      'topRight', 'topLeft', 'bottomRight', 'bottomLeft',
    ]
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
  {@const pos = computeBestPos(anchor, bounds, size, $tooltip.avoidSegments, avoidLeft, $tooltip.avoidRects || [])}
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
      {#if $tooltip.kind === 'constructor'}
        <span>Constructor</span>
        {#if $tooltip.badge}
          <span class="tooltip-kind-badge">{$tooltip.badge}</span>
        {/if}
      {:else if $tooltip.kind === 'rider'}Rider{:else}Data{/if}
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
    font-size: 0.65rem;
    pointer-events: none;
    z-index: 500;
    line-height: 1.9;
    min-width: 180px;
    animation: fadein 0.08s ease;
  }

  .tooltip-kind {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    font-size: 0.48rem;
    color: var(--muted);
    letter-spacing: 0.22em;
    margin-bottom: 0.35rem;
    text-transform: uppercase;
  }
  .tooltip-kind-badge {
    font-size: 0.45rem;
    letter-spacing: 0.12em;
    color: var(--green);
    flex-shrink: 0;
  }

  @keyframes fadein {
    from { opacity: 0; transform: translateY(4px); }
    to   { opacity: 1; transform: translateY(0); }
  }

  :global(.tooltip strong) { display: block; font-size: 0.78rem; color: var(--tooltip-accent); letter-spacing: 0.06em; }
  :global(.tooltip .gold)  { color: var(--gold); }
  :global(.tooltip .green) { color: var(--green); }
  :global(.tooltip .tooltip-highlight) { color: var(--accent); font-weight: 600; }
  :global(.tooltip .tooltip-dim) { opacity: 0.5; color: var(--muted2); }

  /* New tooltip layout helpers (NetworkGraph) */
  :global(.tooltip .tt-name) {
    display: block;
    font-size: 0.78rem;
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
    font-size: 0.52rem;
    letter-spacing: 0.18em;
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
</style>

<script>
  /**
   * Chapter-end snapshot: two seasons of the premier-class grid side by side, drawn as small
   * networks. Constructors keep the same place in both panels, so a reader can see who left,
   * who shrank and who took over. Filled hexagon = factory team, outline = privateer entries,
   * ring = constructors' champion; dots are riders, sized up when they won a race.
   */
  import * as d3 from 'd3'
  import { getSeasonSnapshot } from '../../../data/seasonSnapshot.js'
  import { showTooltip, hideTooltip } from '../../stores/ui.js'
  import ExplorerLink from './ExplorerLink.svelte'
  import { whenNear } from '../../whenNear.js'

  /**
   * @type {{ years: [number, number], linkLabel?: string, highlight?: string, focus?: string[], note?: string }}
   * highlight: a rider id to ring and label in both panels. focus: the constructor ids the chapter
   * is about; everything else is dimmed. note: one line on what to look at. preset: the chapter
   * preset the explorer link opens with (its card and highlights).
   */
  let { years, linkLabel, highlight, focus = [], note, preset = null } = $props()
  const focusSet = $derived(new Set(focus))
  const isDim = (id) => focusSet.size > 0 && !focusSet.has(id)

  /**
   * The two seasons stack, each panel the full width of the text column, and draw at real pixel
   * size (no viewBox scaling), so labels stay at a readable size on every screen. Wide panels
   * are short, so both seasons fit on screen together; narrow ones get taller.
   */
  let width = $state(560)
  const PANEL_INSET = 18 // panel padding + border, both sides
  const W = $derived(Math.max(260, Math.round(width - PANEL_INSET)))
  const H = $derived(W >= 480 ? Math.round(Math.min(300, Math.max(220, W * 0.42))) : Math.round(W * 0.8))
  const PAD = 14
  const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5))
  /** Advance of one 11px monospace glyph, for keeping labels clear of each other. */
  const CH = 6.6
  const LABEL_SIZE = 11

  const hexR = (wins) => 5 + 3.2 * Math.sqrt(wins)
  const cloudR = (riders) => 9 + 3.6 * Math.sqrt(riders)

  function hexPath(r) {
    const pts = d3.range(6).map((k) => {
      const a = (Math.PI / 3) * k - Math.PI / 2
      return [r * Math.cos(a), r * Math.sin(a)]
    })
    return 'M' + pts.map((p) => p.join(',')).join('L') + 'Z'
  }

  const seasons = $derived(years.map((y) => getSeasonSnapshot(y)).filter(Boolean))

  /**
   * Laid out and drawn once near the screen (the text above each panel is there from the start):
   * four of these sit down the story, and laying them all out at page load, at a guessed width
   * and again at the measured one, held up the page's first second.
   */
  let snapshotEl = $state()
  let near = $state(false)
  $effect(() => {
    if (!snapshotEl || near) return
    return whenNear(snapshotEl, () => (near = true))
  })

  /**
   * Shared constructor anchors for both panels: packed by their larger rider cloud, then scaled
   * (positions and node sizes, not text) to fill the panel. Returns { byId, k }.
   */
  const layout = $derived.by(() => {
    if (!near) return { byId: new Map(), k: 1 }
    const byId = new Map()
    for (const s of seasons) {
      for (const c of s.constructors) {
        const prev = byId.get(c.id)
        const r = cloudR(c.riderCount) + 6
        if (!prev) byId.set(c.id, { id: c.id, name: c.name, color: c.color, r })
        else prev.r = Math.max(prev.r, r)
      }
    }
    const nodes = Array.from(byId.values()).sort((a, b) => b.r - a.r)
    // Wide, short panels: pull harder vertically so the cluster spreads sideways.
    const aspect = W / H
    const sim = d3
      .forceSimulation(nodes)
      .force('x', d3.forceX(W / 2).strength(0.1 / Math.max(1, aspect / 1.2)))
      .force('y', d3.forceY(H / 2).strength(0.15))
      .force('collide', d3.forceCollide((d) => d.r).iterations(4))
      .stop()
    for (let i = 0; i < 320; i++) sim.tick()
    const x0 = d3.min(nodes, (d) => d.x - d.r)
    const x1 = d3.max(nodes, (d) => d.x + d.r)
    const y0 = d3.min(nodes, (d) => d.y - d.r)
    const y1 = d3.max(nodes, (d) => d.y + d.r)
    // Room below for the constructor labels under the bottom row of clouds.
    const kx = (W - 2 * PAD) / (x1 - x0)
    const ky = (H - 2 * PAD - LABEL_SIZE) / (y1 - y0)
    const k = Math.min(2.2, kx, ky)
    // Positions may stretch further than the nodes grow (spreading a cluster into a wide panel);
    // every distance still grows at least as much as the nodes, so nothing new overlaps.
    const px = Math.min(kx, k * 2)
    const py = Math.min(ky, k * 1.3)
    const cx = (x0 + x1) / 2
    const cy = (y0 + y1) / 2
    const placed = new Map(nodes.map((d) => [d.id, { ...d, x: (d.x - cx) * px + W / 2, y: (d.y - cy) * py + (H - LABEL_SIZE) / 2 }]))
    return { byId: placed, k }
  })
  const anchors = $derived(layout.byId)

  /** Per-season drawing: constructors at their anchors, riders in a sunflower around them. */
  const panels = $derived(
    seasons.map((s) => {
      const present = new Set(s.constructors.map((c) => c.id))
      const cons = s.constructors.map((c) => {
        const a = anchors.get(c.id) ?? { x: W / 2, y: H / 2 }
        return { ...c, x: a.x, y: a.y, r: hexR(c.wins) * layout.k, cloud: cloudR(c.riderCount) * layout.k }
      })
      const conById = new Map(cons.map((c) => [c.id, c]))
      const ghosts = Array.from(anchors.values()).filter((a) => !present.has(a.id))

      // Riders with one constructor sit in that constructor's cloud; riders with two or more
      // sit between their constructors (those are the riders who crossed within the season).
      const counters = new Map()
      const singleCount = new Map()
      for (const r of s.riders) {
        if (r.constructorIds.length === 1) singleCount.set(r.constructorIds[0], (singleCount.get(r.constructorIds[0]) || 0) + 1)
      }
      let shared = 0
      const riders = s.riders.map((r) => {
        const owners = r.constructorIds.map((id) => conById.get(id)).filter(Boolean)
        let x
        let y
        if (owners.length === 1) {
          const c = owners[0]
          const k = counters.get(c.id) || 0
          counters.set(c.id, k + 1)
          const n = singleCount.get(c.id) || 1
          const inner = c.r + 4
          const rr = Math.sqrt(inner * inner + (c.cloud * c.cloud - inner * inner) * ((k + 0.5) / n))
          x = c.x + rr * Math.cos(k * GOLDEN_ANGLE)
          y = c.y + rr * Math.sin(k * GOLDEN_ANGLE)
        } else {
          const mx = d3.mean(owners, (c) => c.x)
          const my = d3.mean(owners, (c) => c.y)
          const off = 4 * shared++
          x = mx + off * Math.cos(shared * GOLDEN_ANGLE)
          y = my + off * Math.sin(shared * GOLDEN_ANGLE)
        }
        return { ...r, x, y, owners }
      })
      const factories = cons.filter((c) => c.type === 'factory')
      const champion = cons.find((c) => c.champion)
      const riderChampion = riders.find((r) => r.champion)
      // Highlighted rider: try four label positions and keep the one farthest from other
      // constructors (so the name never reads as belonging to the wrong team).
      let hl = null
      const hr = highlight ? riders.find((r) => r.id === highlight) : null
      if (hr) {
        const surname = hr.name.split(' ').slice(-1)[0]
        const halfW = (surname.length * CH) / 2
        const own = new Set(hr.owners.map((c) => c.id))
        const others = cons.filter((c) => !own.has(c.id))
        const candidates = [
          { dx: 0, dy: -10, anchor: 'middle', cx: 0 },
          { dx: 0, dy: 18, anchor: 'middle', cx: 0 },
          { dx: 9, dy: 4, anchor: 'start', cx: 9 + halfW },
          { dx: -9, dy: 4, anchor: 'end', cx: -9 - halfW },
        ]
        let best = candidates[0]
        let bestScore = -Infinity
        for (const cand of candidates) {
          const lx = hr.x + cand.cx
          const ly = hr.y + cand.dy - 3
          const clear = others.length ? Math.min(...others.map((c) => Math.hypot(c.x - lx, c.y - ly) - c.r)) : 999
          const ownClear = Math.min(...hr.owners.map((c) => Math.hypot(c.x - lx, c.y - ly) - c.r))
          // Constructor name labels sit under each cloud; keep clear of those too (own team's included).
          const labelClear = Math.min(
            ...cons.map((c) => {
              const ly2 = c.y + c.cloud + 8
              const ddx = Math.max(0, Math.abs(c.x - lx) - (c.name.length * CH) / 2 - halfW)
              const ddy = Math.max(0, Math.abs(ly2 - ly) - LABEL_SIZE)
              return Math.hypot(ddx, ddy) * 2
            })
          )
          const score = Math.min(clear, ownClear + 12, labelClear)
          if (score > bestScore) {
            bestScore = score
            best = cand
          }
        }
        hl = { ...hr, surname, lx: hr.x + best.dx, ly: hr.y + best.dy, anchor: best.anchor }
      }
      // Crowded panels drop the labels of minor privateer entries (hover still names them).
      const crowded = cons.length + ghosts.length > 10
      for (const c of cons) {
        c.dim = isDim(c.id)
        c.showLabel = !c.dim || !(crowded && c.type === 'privateer' && c.riderCount <= 2 && c.wins === 0)
        if (focusSet.has(c.id)) c.showLabel = true
      }
      for (const r of riders) r.dim = focusSet.size > 0 && r.id !== highlight && !r.owners.some((c) => focusSet.has(c.id))
      for (const gh of ghosts) gh.dim = isDim(gh.id)
      return { ...s, cons, ghosts, riders, factories, champion, riderChampion, hl }
    })
  )

  function typeLabel(type) {
    if (type === 'factory') return 'factory team'
    if (type === 'semi-factory') return 'semi-factory'
    return 'privateer entries'
  }

  function conTooltip(e, c, year) {
    const parts = [`${typeLabel(c.type)}`, `${c.riderCount} rider${c.riderCount === 1 ? '' : 's'}`, `${c.wins} win${c.wins === 1 ? '' : 's'}`]
    const champ = c.champion ? "<br/>Constructors' champion" : ''
    showTooltip(`<strong>${c.name}, ${year}</strong><br/>${parts.join(' · ')}${champ}`, e)
  }

  function riderTooltip(e, r, year) {
    const names = r.owners.map((c) => c.name).join(' and ')
    const wins = r.wins ? `<br/>${r.wins} win${r.wins === 1 ? '' : 's'}` : ''
    const champ = r.champion ? "<br/>Riders' champion" : ''
    showTooltip(`<strong>${r.name}</strong><br/>${year}: ${names}${wins}${champ}`, e)
  }

  function ariaFor(p) {
    const f = p.factories.map((c) => c.name).join(', ') || 'none'
    return `${p.year}: ${p.cons.length} constructors, ${p.factories.length} factory team${p.factories.length === 1 ? '' : 's'} (${f}), ${p.riders.length} riders. Constructors' champion: ${p.champion?.name ?? 'none'}.`
  }

  const span = $derived([Math.min(...years), Math.max(...years)])
</script>

<div class="snapshot" bind:clientWidth={width} bind:this={snapshotEl}>
  {#if note}
    <div class="snapshot-note">
      <p class="snapshot-note-label">What to look for</p>
      <p class="snapshot-note-text">{note}</p>
    </div>
  {/if}
  <div class="pair">
    {#each panels as p (p.year)}
      <div class="panel">
        <div class="panel-head">
          <span class="panel-year">{p.year}</span>
          <span class="panel-stats">{p.factories.length} factory team{p.factories.length === 1 ? '' : 's'} · {p.riders.length} riders</span>
        </div>
        <div class="panel-titles">
          Titles: <span class="panel-champ">{p.champion?.name ?? '—'}</span>{#if p.riderChampion}{' · '}{p.riderChampion.name}{/if}
        </div>
        <svg width={W} height={H} viewBox="0 0 {W} {H}" class="panel-svg" role="img" aria-label={ariaFor(p)}>
          {#if near}
          {#each p.ghosts as gh (gh.id)}
            <g
              class="ghost"
              class:dim={gh.dim}
              transform="translate({gh.x},{gh.y})"
              role="presentation"
              onmouseenter={(e) => showTooltip(`<strong>${gh.name}</strong><br/>No entry in ${p.year}`, e)}
              onmouseleave={hideTooltip}
            >
              <path d={hexPath(5)} />
            </g>
          {/each}
          <g class="links">
            {#each p.riders as r (r.id)}
              {#each r.owners as c (c.id)}
                <line x1={r.x} y1={r.y} x2={c.x} y2={c.y} stroke={c.color} class:crossing={r.owners.length > 1} class:dim={isDim(c.id)} />
              {/each}
            {/each}
          </g>
          <g class="riders">
            {#each p.riders as r (r.id)}
              <circle
                cx={r.x}
                cy={r.y}
                r={r.wins ? 3.5 : 2}
                class:winner={r.wins > 0}
                class:dim={r.dim}
                role="presentation"
                onmouseenter={(e) => riderTooltip(e, r, p.year)}
                onmouseleave={hideTooltip}
              />
            {/each}
          </g>
          {#each p.cons as c (c.id)}
            <g
              class="con"
              class:dim={c.dim}
              transform="translate({c.x},{c.y})"
              role="presentation"
              onmouseenter={(e) => conTooltip(e, c, p.year)}
              onmouseleave={hideTooltip}
            >
              {#if c.champion}<circle class="champ-ring" r={c.r + 3.5} />{/if}
              <path
                d={hexPath(c.r)}
                fill={c.type === 'privateer' ? 'var(--bg)' : c.color}
                fill-opacity={c.type === 'semi-factory' ? 0.45 : 1}
                stroke={c.color}
                stroke-width={c.type === 'factory' ? 0 : 1.5}
              />
              {#if c.showLabel}<text class="con-label" class:focus={focusSet.has(c.id)} y={c.cloud + 12} text-anchor="middle">{c.name}</text>{/if}
            </g>
          {/each}
          {#if p.hl}
            <g class="hl" role="presentation" onmouseenter={(e) => riderTooltip(e, p.hl, p.year)} onmouseleave={hideTooltip}>
              <circle class="hl-ring" cx={p.hl.x} cy={p.hl.y} r="6" />
              <text class="hl-label" x={p.hl.lx} y={p.hl.ly} text-anchor={p.hl.anchor}>{p.hl.surname}</text>
            </g>
          {/if}
          {/if}
        </svg>
      </div>
    {/each}
  </div>
  <p class="snapshot-key">
    <span class="key-item"><svg viewBox="-6 -6 12 12" aria-hidden="true"><path d={hexPath(5)} class="key-factory" /></svg>factory team</span>
    <span class="key-item"><svg viewBox="-6 -6 12 12" aria-hidden="true"><path d={hexPath(4.5)} class="key-privateer" /></svg>privateers only</span>
    <span class="key-item"><svg viewBox="-7 -7 14 14" aria-hidden="true"><circle r="6" class="key-ring" /></svg>constructors' champion</span>
    <span class="key-item"><svg viewBox="-4 -4 8 8" aria-hidden="true"><circle r="2.6" class="key-winner" /></svg>race winner</span>
    {#if panels.some((p) => p.ghosts.length)}
      <span class="key-item"><svg viewBox="-6 -6 12 12" aria-hidden="true"><path d={hexPath(4.5)} class="key-ghost" /></svg>not entered that season</span>
    {/if}
  </p>
  <p class="snapshot-link">
    <ExplorerLink from={span[0]} to={span[1]} {preset}>{linkLabel ?? `Open ${span[0]}–${span[1]} in the explorer`} →</ExplorerLink>
  </p>
</div>

<style>
  .snapshot {
    width: 100%;
  }
  /* One season above the other, each the full column width; constructors keep their places,
     so the eye reads the change straight down. */
  .pair {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    margin-top: 0.75rem;
  }
  .panel {
    border: 1px solid var(--border);
    padding: 0.55rem 8px 0.35rem;
  }
  .panel-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.5rem;
    font-family: var(--font-mono);
  }
  .panel-year {
    font-size: 1.05rem;
    color: var(--text);
  }
  .panel-stats {
    font-size: 0.7rem;
    color: var(--muted2);
    letter-spacing: 0.04em;
  }
  .panel-svg {
    display: block;
    overflow: visible;
  }
  .links line {
    stroke-width: 0.8;
    stroke-opacity: 0.4;
  }
  /* Outside the chapter's focus: kept for context, but quieter. */
  .links line.dim,
  .links line.crossing.dim {
    stroke-opacity: 0.12;
  }
  .riders circle.dim,
  .con.dim,
  .ghost.dim {
    opacity: 0.45;
  }
  /* "What to look for": a label on its own line, then the sentence. */
  .snapshot-note {
    margin: 0.75rem 0 0;
    max-width: 60ch;
    font-family: var(--font-mono);
  }
  .snapshot-note-label {
    margin: 0 0 0.2rem;
    font-size: 0.65rem;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--muted);
  }
  .snapshot-note-text {
    margin: 0;
    font-size: 0.8rem;
    line-height: 1.6;
    color: var(--text2);
  }
  .links line.crossing {
    stroke-opacity: 0.85;
    stroke-width: 1.2;
  }
  .riders circle {
    fill: rgba(255, 255, 255, 0.65);
  }
  .riders circle.winner {
    fill: #fff;
  }
  .con {
    cursor: default;
  }
  .champ-ring {
    fill: none;
    stroke: #fff;
    stroke-width: 1;
  }
  .con-label {
    fill: var(--muted2);
    font-family: var(--font-mono);
    font-size: 11px;
    pointer-events: none;
    paint-order: stroke;
    stroke: var(--bg);
    stroke-width: 3px;
    stroke-linejoin: round;
  }
  .con-label.focus {
    fill: var(--text);
  }
  .hl-ring {
    fill: none;
    stroke: var(--accent);
    stroke-width: 1.5;
  }
  .hl-label {
    fill: var(--accent);
    font-family: var(--font-mono);
    font-size: 12px;
    paint-order: stroke;
    stroke: var(--bg);
    stroke-width: 3px;
    stroke-linejoin: round;
  }
  .panel-titles {
    font-family: var(--font-mono);
    font-size: 0.7rem;
    color: var(--muted2);
    letter-spacing: 0.04em;
    margin-top: 0.15rem;
  }
  .panel-champ {
    color: var(--text);
  }
  .ghost path {
    fill: none;
    stroke: var(--muted);
    stroke-dasharray: 2 2;
  }
  .snapshot-key {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem 1rem;
    margin: 0.6rem 0 0;
    font-family: var(--font-mono);
    font-size: 0.7rem;
    color: var(--muted2);
  }
  .key-item {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
  }
  .key-item svg {
    width: 12px;
    height: 12px;
  }
  .key-factory {
    fill: var(--muted2);
  }
  .key-privateer {
    fill: none;
    stroke: var(--muted2);
    stroke-width: 1.5;
  }
  .key-ring {
    fill: none;
    stroke: #fff;
    stroke-width: 1;
  }
  .key-ghost {
    fill: none;
    stroke: var(--muted);
    stroke-dasharray: 2 2;
  }
  .key-winner {
    fill: #fff;
  }
  .snapshot-link {
    margin: 0.75rem 0 0;
    font-family: var(--font-mono);
    font-size: 0.7rem;
    letter-spacing: 0.04em;
  }
</style>

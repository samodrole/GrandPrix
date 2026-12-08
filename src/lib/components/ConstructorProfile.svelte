<script>
  /**
   * Constructor profile: a drawer on the right of the explorer's chart, beside the graph (which
   * stays visible and live: a click on another constructor shows its profile, a click on empty
   * space or Escape closes it). Opened from the selected constructor's card. A season-by-season strip leads, then headline numbers with all-time ranks, generated
   * facts, champions, top riders and title rivals, and a ready-made post to share.
   */
  import { tick } from 'svelte'
  import { constructorProfile } from '../../data/constructorProfile.js'
  import { sharePath } from '../../data/sharePages.js'
  import { shareLinks as buildShareLinks, canNativeShare } from '../shareLinks.js'
  import { showTooltip, hideTooltip } from '../stores/ui.js'
  import { constructors as allConstructors } from '../../data/constructors.js'

  let { open = false, constructor = null, onClose = () => {} } = $props()

  const shareUrl = $derived(
    open && constructor?.id && typeof window !== 'undefined'
      ? // The constructor's share page: its own title and card image, and it opens this profile.
        new URL(import.meta.env.BASE_URL + sharePath({ constructor: constructor.id }), window.location.origin).href
      : ''
  )
  const p = $derived(open && constructor?.id ? constructorProfile(constructor.id, { shareUrl }) : null)

  let closeBtn = $state(null)
  let bodyEl = $state(null)
  let shareEl = $state(null)
  $effect(() => {
    if (p) tick().then(() => {
      closeBtn?.focus({ preventScroll: true })
      if (bodyEl) bodyEl.scrollTop = 0
    })
  })

  function close() {
    hideTooltip()
    onClose()
  }

  function onKeydown(e) {
    if (open && e.key === 'Escape') {
      e.stopPropagation()
      close()
    }
  }

  // ---- Season strip -------------------------------------------------------------------------
  let stripW = $state(0)
  const STRIP_H = 190
  const SM = { top: 40, right: 4, bottom: 26, left: 4 }

  const strip = $derived.by(() => {
    if (!p || stripW <= 0) return null
    const n = p.strip.length
    const innerW = stripW - SM.left - SM.right
    const step = innerW / n
    const barW = Math.max(2, step - (step > 7 ? 3 : 1))
    const innerH = STRIP_H - SM.top - SM.bottom
    const maxWins = Math.max(1, ...p.strip.map((s) => s.wins))
    const left = (i) => SM.left + i * step + (step - barW) / 2
    const center = (i) => SM.left + i * step + step / 2
    const h = (w) => (w / maxWins) * (innerH - 12)
    const base = SM.top + innerH
    const ticks = p.strip.map((s, i) => ({ s, i })).filter(({ s }) => s.year % 10 === 0)
    const indexOf = (year) => p.strip.findIndex((s) => s.year === year)
    // One annotation: the longest title streak, or failing that the best season.
    let note = null
    if (p.streak && p.streak.length >= 2) {
      const a = indexOf(p.streak.from)
      const z = indexOf(p.streak.to)
      note = { kind: 'streak', x0: left(a), x1: left(z) + barW, text: `${p.streak.length} titles in a row` }
    } else if (p.bestSeason) {
      const i = indexOf(p.bestSeason.year)
      note = { kind: 'best', x: center(i), y: base - h(p.bestSeason.wins) - (p.strip[i].title ? 16 : 8), text: `Best: ${p.bestSeason.year}, ${p.bestSeason.wins} win${p.bestSeason.wins === 1 ? '' : 's'}` }
    }
    if (note?.kind === 'streak') {
      const mid = (note.x0 + note.x1) / 2
      note.anchor = mid < 90 ? 'start' : mid > stripW - 90 ? 'end' : 'middle'
      note.tx = note.anchor === 'start' ? note.x0 : note.anchor === 'end' ? note.x1 : mid
    } else if (note) {
      note.anchor = note.x < 80 ? 'start' : note.x > stripW - 80 ? 'end' : 'middle'
    }
    return { step, barW, innerH, maxWins, left, center, h, base, ticks, note, dot: Math.max(2.5, Math.min(4, barW / 2)) }
  })

  let hoverYear = $state(null)
  const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch])

  function seasonTip(event, s) {
    hoverYear = s.year
    const rows = []
    if (s.active) {
      rows.push(['Wins', `${s.wins} of ${s.races} races`])
      if (s.topRider && s.wins > 0) rows.push(['Top rider', `${esc(s.topRider.name)} (${s.topRider.wins})`])
      rows.push(["Constructors' champion", s.title ? `<span style="color:#ffcc00">${esc(p.name)}</span>` : esc(nameOf(s.champion))])
      if (s.riderChampion) rows.push(["Riders' champion", `<span style="color:#ffcc00">★ ${esc(s.riderChampion)}</span>`])
    } else {
      rows.push(['', `${esc(p.name)} did not race`])
      if (s.champion) rows.push(["Constructors' champion", esc(nameOf(s.champion))])
    }
    const html =
      `<div class="tt-season">` +
        `<div class="tt-season-head"><span class="tt-season-year">${s.year}</span><span class="tt-season-maker" style="color:${p.color}">${esc(p.name)}</span></div>` +
        rows.map(([k, v]) => `<div class="tt-season-row"><span class="tt-season-k">${k}</span><span>${v}</span></div>`).join('') +
      `</div>`
    const r = event.currentTarget.getBoundingClientRect()
    const host = event.currentTarget.ownerSVGElement?.getBoundingClientRect() ?? r
    showTooltip(html, event, {
      kind: 'season',
      accent: s.title ? '#ffcc00' : p.color,
      anchorX: r.left + r.width / 2,
      anchorY: host.top + SM.top - 6,
      avoidRects: [{ left: r.left - 2, right: r.right + 2, top: host.top + SM.top - 8, bottom: host.bottom }],
    })
  }
  function seasonLeave() {
    hoverYear = null
    hideTooltip()
  }

  const nameById = new Map(allConstructors.map((c) => [c.id, c.name]))
  const nameOf = (id) => (id ? nameById.get(id) ?? id : '—')

  // ---- Story text ---------------------------------------------------------------------------
  let storyOpen = $state(false)
  $effect(() => {
    if (constructor?.id) storyOpen = false
  })

  // ---- Sharing ------------------------------------------------------------------------------
  const hashtags = $derived(p ? p.share.tags.map((t) => `#${t}`).join(' ') : '')
  const shareLinks = $derived(p ? buildShareLinks(p.share) : [])
  let copied = $state(false)
  let copyTimer = null

  async function copyPost() {
    if (!p) return
    try {
      await navigator.clipboard.writeText(`${p.share.text} ${p.share.url} ${hashtags}`)
      copied = true
      clearTimeout(copyTimer)
      copyTimer = setTimeout(() => (copied = false), 1800)
    } catch {
      copied = false
    }
  }

  async function nativeShare() {
    if (!p) return
    if (canNativeShare) {
      try {
        await navigator.share({ title: p.share.title, text: `${p.share.text} ${hashtags}`, url: p.share.url })
        return
      } catch {
        /* dismissed: fall through to the share section */
      }
    }
    shareEl?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }

  const riderWinsMax = $derived(p ? Math.max(1, ...p.topRiders.map((r) => r.wins)) : 1)

  // Top riders: click a column header to sort by it, click again to flip the order.
  const RIDER_SORTS = {
    rider: { label: 'Rider', first: 'asc', cmp: (a, b) => a.name.localeCompare(b.name) },
    seasons: {
      label: 'Seasons',
      first: 'asc',
      cmp: (a, b) => a.years[0] - b.years[0] || a.years.at(-1) - b.years.at(-1) || a.name.localeCompare(b.name),
    },
    wins: {
      label: 'Wins',
      first: 'desc',
      cmp: (a, b) => a.wins - b.wins || a.titleYears.length - b.titleYears.length || b.name.localeCompare(a.name),
    },
  }
  let riderSort = $state({ key: 'wins', dir: 'desc' })
  function sortRidersBy(key) {
    riderSort = riderSort.key === key
      ? { key, dir: riderSort.dir === 'asc' ? 'desc' : 'asc' }
      : { key, dir: RIDER_SORTS[key].first }
  }
  const sortedTopRiders = $derived.by(() => {
    if (!p) return []
    const { cmp } = RIDER_SORTS[riderSort.key]
    const sign = riderSort.dir === 'asc' ? 1 : -1
    return [...p.topRiders].sort((a, b) => sign * cmp(a, b))
  })
  const rivalMax = $derived(p ? Math.max(1, ...p.rivals.map((r) => r.count)) : 1)
</script>

<svelte:window onkeydown={onKeydown} />

{#if open && p}
  <div class="cp-overlay" role="dialog" aria-modal="false" aria-labelledby="cp-title" style="--brand: {p.color}">
    <header class="cp-head">
      <div class="cp-head-main">
        <p class="cp-kicker">Constructor{p.fullName && p.fullName !== p.name ? ` · ${p.fullName}` : ''}</p>
        <h2 id="cp-title" class="cp-title"><span class="cp-swatch" aria-hidden="true"></span>{p.name}</h2>
        <p class="cp-meta">{p.country ? `${p.country} · ` : ''}{p.yearsLabel} · {p.seasons} season{p.seasons === 1 ? '' : 's'} · {p.riderCount} rider{p.riderCount === 1 ? '' : 's'}</p>
      </div>
      <div class="cp-head-actions">
        <button type="button" class="cp-btn cp-btn-primary" onclick={nativeShare}>Share</button>
        <button type="button" class="cp-btn cp-close" bind:this={closeBtn} onclick={close} aria-label="Close">
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M1 1l12 12M13 1L1 13" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" /></svg>
        </button>
      </div>
    </header>

    <div class="cp-body" bind:this={bodyEl}>
      <!-- Season strip -->
      <section class="cp-strip" aria-label="Every season, {p.firstYear}–{p.lastYear}">
        <div class="cp-section-row">
          <h3 class="cp-section-title">Every season, {p.firstYear}–{p.lastYear}</h3>
          <ul class="cp-legend" aria-hidden="true">
            <li><span class="lg-bar"></span>Race wins{strip ? ` (tallest bar: ${strip.maxWins})` : ''}</li>
            <li><span class="lg-dot"></span>Constructors' title</li>
            <li><span class="lg-stub"></span>Raced, no wins</li>
          </ul>
        </div>
        <div class="cp-strip-chart" bind:clientWidth={stripW}>
          {#if strip}
            <svg width={stripW} height={STRIP_H} role="img" aria-label="{p.name}: race wins per season, constructors' titles marked in gold">
              <line class="baseline" x1={SM.left} x2={stripW - SM.right} y1={strip.base + 0.5} y2={strip.base + 0.5} />
              {#each p.strip as s, i (s.year)}
                {@const hgt = strip.h(s.wins)}
                <g class="season" class:hover={hoverYear === s.year} class:inactive={!s.active}>
                  {#if s.active && s.wins > 0}
                    <rect class="bar" x={strip.left(i)} y={strip.base - hgt} width={strip.barW} height={hgt} rx={Math.min(2, strip.barW / 3)} />
                  {:else if s.active}
                    <rect class="stub" x={strip.left(i)} y={strip.base - 3} width={strip.barW} height="3" />
                  {/if}
                  {#if s.title}
                    <circle class="title-dot" cx={strip.center(i)} cy={strip.base - hgt - strip.dot - 4} r={strip.dot} />
                  {/if}
                  <rect
                    class="hit"
                    x={SM.left + i * strip.step}
                    y={SM.top - 10}
                    width={strip.step}
                    height={STRIP_H - SM.top + 10}
                    role="presentation"
                    onmouseenter={(e) => seasonTip(e, s)}
                    onmouseleave={seasonLeave}
                  />
                </g>
              {/each}
              {#if strip.note?.kind === 'streak'}
                <g class="note" aria-hidden="true">
                  <path d="M{strip.note.x0},{SM.top - 8} v-5 H{strip.note.x1} v5" />
                  <text x={strip.note.tx} y={SM.top - 18} text-anchor={strip.note.anchor}>{strip.note.text}, {p.streak.from}–{String(p.streak.to).slice(-2)}</text>
                </g>
              {:else if strip.note?.kind === 'best'}
                <text class="note-text" x={strip.note.x} y={strip.note.y} text-anchor={strip.note.anchor}>{strip.note.text}</text>
              {/if}
              {#each strip.ticks as { s, i } (s.year)}
                <text class="tick" x={strip.center(i)} y={STRIP_H - 6} text-anchor="middle">{s.year}</text>
              {/each}
            </svg>
          {/if}
        </div>
      </section>

      <!-- Headline numbers -->
      <section class="cp-tiles" aria-label="Headline numbers">
        <div class="cp-tile" class:gold={p.titles > 0}>
          <span class="v">{p.titles}</span>
          <span class="k">Constructors' titles</span>
          <span class="n">{p.titles ? `${p.titlesRank} all time · ${p.titleYearsLabel}` : 'None yet'}</span>
        </div>
        <div class="cp-tile">
          <span class="v">{p.wins}</span>
          <span class="k">Grand Prix wins</span>
          <span class="n">{p.winsRank ? `${p.winsRank} all time` : 'No wins yet'}</span>
        </div>
        <div class="cp-tile">
          <span class="v">{p.winRate}</span>
          <span class="k">Win rate</span>
          <span class="n">{p.wins} of {p.races} races</span>
        </div>
        <div class="cp-tile">
          <span class="v">{p.seasons}</span>
          <span class="k">Seasons</span>
          <span class="n">{p.span}</span>
        </div>
        <div class="cp-tile" class:gold={p.riderTitles > 0}>
          <span class="v">{p.riderTitles}</span>
          <span class="k">Riders' titles won on it</span>
          <span class="n">{p.champions.length ? `${p.champions.length} champion${p.champions.length === 1 ? '' : 's'}` : 'None'}</span>
        </div>
      </section>

      <div class="cp-grid">
        <div class="cp-col">
          {#if p.facts.length}
            <section class="cp-card" aria-labelledby="cp-facts">
              <h3 id="cp-facts" class="cp-section-title">The story in numbers</h3>
              <ol class="cp-facts">
                {#each p.facts as fact, i (i)}
                  <li>{@html fact}</li>
                {/each}
              </ol>
            </section>
          {/if}
          {#if p.story}
            <section class="cp-card" aria-labelledby="cp-about">
              <h3 id="cp-about" class="cp-section-title">About</h3>
              <p class="cp-story" class:open={storyOpen}>{p.story}</p>
              <button type="button" class="cp-link" onclick={() => (storyOpen = !storyOpen)} aria-expanded={storyOpen}>
                {storyOpen ? 'Show less' : 'Read the full story'}
              </button>
            </section>
          {/if}
        </div>

        <div class="cp-col">
          {#if p.champions.length}
            <section class="cp-card" aria-labelledby="cp-champs">
              <h3 id="cp-champs" class="cp-section-title">Riders' champions on a {p.name}</h3>
              <ul class="cp-champs">
                {#each p.champions as c (c.name)}
                  <li><span class="star" aria-hidden="true">★</span><span class="nm">{c.name}</span><span class="yr">{c.label}</span></li>
                {/each}
              </ul>
            </section>
          {/if}

          {#if p.topRiders.length}
            <section class="cp-card" aria-labelledby="cp-riders">
              <h3 id="cp-riders" class="cp-section-title">Top riders</h3>
              <table class="cp-table">
                <thead>
                  <tr>
                    {#each Object.entries(RIDER_SORTS) as [key, col] (key)}
                      {@const on = riderSort.key === key}
                      <th class:num={key === 'wins'} aria-sort={on ? (riderSort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                        <button type="button" class="th-sort" class:on onclick={() => sortRidersBy(key)}>
                          {col.label}<span class="th-arrow" aria-hidden="true">{on ? (riderSort.dir === 'asc' ? '↑' : '↓') : '↕'}</span>
                        </button>
                      </th>
                    {/each}
                  </tr>
                </thead>
                <tbody>
                  {#each sortedTopRiders as r (r.name)}
                    <tr>
                      <td>{r.name}{#if r.titleYears.length}<span class="star" title="Riders' titles"> ★{r.titleYears.length > 1 ? r.titleYears.length : ''}</span>{/if}</td>
                      <td class="muted">{r.seasons}</td>
                      <td class="num">
                        <span class="wins-bar" style="width: {(r.wins / riderWinsMax) * 48}px" aria-hidden="true"></span>{r.wins ?? 0}
                      </td>
                    </tr>
                  {/each}
                </tbody>
              </table>
              {#if p.riderCount > p.topRiders.length}
                <p class="cp-foot">and {p.riderCount - p.topRiders.length} more riders</p>
              {/if}
            </section>
          {/if}

          {#if p.rivals.length}
            <section class="cp-card" aria-labelledby="cp-rivals">
              <h3 id="cp-rivals" class="cp-section-title">Who beat them to the title</h3>
              <ul class="cp-rivals">
                {#each p.rivals as r (r.id)}
                  <li>
                    <span class="nm"><span class="sw" style="background:{r.color}"></span>{r.name}</span>
                    <span class="track"><span class="fill" style="width:{(r.count / rivalMax) * 100}%; background:{r.color}"></span></span>
                    <span class="ct">{r.count}×</span>
                  </li>
                {/each}
              </ul>
              <p class="cp-foot">Seasons {p.name} raced in but another maker won the constructors' title.</p>
            </section>
          {/if}
        </div>
      </div>

      <!-- Share -->
      <section class="cp-share" bind:this={shareEl} aria-labelledby="cp-share-title">
        <div class="cp-share-text">
          <h3 id="cp-share-title" class="cp-section-title">Share {p.name}'s story</h3>
          <blockquote class="cp-post">
            <p>{p.share.text}</p>
            <p class="cp-post-link">{p.share.url}</p>
            <p class="cp-post-tags">{hashtags}</p>
          </blockquote>
        </div>
        <div class="cp-share-buttons">
          {#each shareLinks as s (s.id)}
            <a class="cp-btn cp-share-btn" href={s.href} target="_blank" rel="noopener noreferrer">{s.label}</a>
          {/each}
          <button type="button" class="cp-btn cp-share-btn" onclick={copyPost}>{copied ? 'Copied' : 'Copy post'}</button>
          {#if canNativeShare}
            <button type="button" class="cp-btn cp-share-btn" onclick={nativeShare}>More…</button>
          {/if}
        </div>
      </section>
    </div>
  </div>
{/if}

<style>
  /* A drawer in the chart area, clear of its edges; its layout follows its own width. */
  .cp-overlay {
    position: absolute;
    top: 3.75rem;
    right: 1rem;
    bottom: 0.75rem;
    width: min(44rem, calc(100% - 2rem));
    z-index: 30;
    container-type: inline-size;
    display: flex;
    flex-direction: column;
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 10px;
    box-shadow: -18px 0 48px rgba(0, 0, 0, 0.5);
    overflow: hidden;
    animation: cp-slide 0.24s ease-out;
    font-family: var(--font-mono);
    color: var(--text);
  }
  @keyframes cp-slide { from { opacity: 0; transform: translateX(24px); } to { opacity: 1; transform: none; } }

  .cp-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 1.5rem;
    padding: 1.4rem 1.75rem 1.1rem;
    border-bottom: 1px solid var(--border);
    background: linear-gradient(90deg, color-mix(in srgb, var(--brand) 16%, transparent), transparent 55%);
  }
  .cp-kicker {
    margin: 0 0 0.3rem;
    font-size: 0.75rem;
    letter-spacing: 0.16em;
    text-transform: uppercase;
    color: var(--muted);
  }
  .cp-title {
    display: flex;
    align-items: center;
    gap: 0.7rem;
    margin: 0;
    font-family: var(--font-story-title, var(--font-mono));
    font-size: clamp(1.6rem, 3vw, 2.3rem);
    font-weight: 700;
    letter-spacing: 0.04em;
    line-height: 1.1;
  }
  .cp-swatch {
    width: 14px;
    height: 14px;
    border-radius: 3px;
    background: var(--brand);
    flex-shrink: 0;
  }
  .cp-meta {
    margin: 0.45rem 0 0;
    font-size: 0.875rem;
    color: var(--muted);
  }
  .cp-head-actions {
    display: flex;
    gap: 0.5rem;
    flex-shrink: 0;
  }
  .cp-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.4rem;
    min-height: 36px;
    padding: 0 0.9rem;
    border: 1px solid var(--border2);
    border-radius: 6px;
    background: transparent;
    color: var(--text);
    font: inherit;
    font-size: 0.8125rem;
    letter-spacing: 0.04em;
    text-decoration: none;
    cursor: pointer;
    transition: background 0.15s ease, border-color 0.15s ease;
  }
  .cp-btn:hover,
  .cp-btn:focus-visible {
    background: rgba(255, 255, 255, 0.08);
    border-color: var(--text);
    outline: none;
  }
  .cp-btn-primary {
    background: var(--text);
    color: #050505;
    border-color: var(--text);
    font-weight: 700;
  }
  .cp-btn-primary:hover,
  .cp-btn-primary:focus-visible { background: #fff; color: #050505; }
  .cp-close { width: 36px; padding: 0; }

  .cp-body {
    flex: 1;
    overflow-y: auto;
    padding: 1.4rem 1.75rem 1.75rem;
    display: flex;
    flex-direction: column;
    gap: 1.4rem;
  }

  .cp-section-row {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.5rem 1.5rem;
  }
  .cp-section-title {
    margin: 0 0 0.7rem;
    font-size: 0.75rem;
    font-weight: 400;
    letter-spacing: 0.16em;
    text-transform: uppercase;
    color: var(--muted);
  }
  .cp-legend {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem 1.1rem;
    margin: 0;
    padding: 0;
    list-style: none;
    font-size: 0.75rem;
    color: var(--muted);
  }
  .cp-legend li { display: inline-flex; align-items: center; gap: 0.4rem; }
  .lg-bar { width: 8px; height: 12px; border-radius: 1px; background: var(--brand); }
  .lg-dot { width: 8px; height: 8px; border-radius: 50%; background: #ffcc00; }
  .lg-stub { width: 8px; height: 3px; background: var(--brand); opacity: 0.45; }

  .cp-strip-chart { width: 100%; min-height: 190px; }
  .cp-strip-chart svg { display: block; overflow: visible; }
  .baseline { stroke: rgba(255, 255, 255, 0.18); stroke-width: 1; }
  .bar { fill: var(--brand); transition: opacity 0.12s ease; }
  .stub { fill: var(--brand); opacity: 0.45; }
  .title-dot { fill: #ffcc00; }
  .season.hover .bar,
  .season.hover .stub { opacity: 1; stroke: #fff; stroke-width: 1.5; }
  .hit { fill: transparent; cursor: default; }
  .season.inactive.hover .hit { fill: rgba(255, 255, 255, 0.04); }
  .tick,
  .axis-max {
    fill: var(--muted);
    font-size: 12px;
    font-family: var(--font-mono);
  }
  .note path { fill: none; stroke: #ffcc00; stroke-width: 1.2; }
  .note text,
  .note-text {
    fill: var(--text);
    font-size: 13px;
    font-family: var(--font-mono);
  }

  .cp-tiles {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 0.6rem;
  }
  .cp-tile {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    padding: 0.85rem 1rem;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: rgba(255, 255, 255, 0.02);
    min-width: 0;
  }
  .cp-tile .v { font-size: 1.75rem; font-weight: 700; line-height: 1.1; }
  .cp-tile.gold .v { color: #ffcc00; }
  .cp-tile .k { font-size: 0.8125rem; color: var(--text); }
  .cp-tile .n { font-size: 0.75rem; color: var(--muted); line-height: 1.35; }

  .cp-grid {
    display: grid;
    grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
    gap: 1rem;
    align-items: start;
  }
  .cp-col { display: flex; flex-direction: column; gap: 1rem; min-width: 0; }
  .cp-card {
    padding: 1.1rem 1.2rem;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: rgba(255, 255, 255, 0.015);
  }

  .cp-facts {
    margin: 0;
    padding: 0;
    list-style: none;
    counter-reset: fact;
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }
  .cp-facts li {
    position: relative;
    padding-left: 2rem;
    font-size: 0.875rem;
    line-height: 1.55;
    counter-increment: fact;
  }
  .cp-facts li::before {
    content: counter(fact, decimal-leading-zero);
    position: absolute;
    left: 0;
    top: 0.1rem;
    font-size: 0.75rem;
    color: var(--brand);
  }
  .cp-facts :global(strong) { color: #fff; font-weight: 700; }

  .cp-story {
    margin: 0;
    font-size: 0.875rem;
    line-height: 1.65;
    color: var(--muted2);
    display: -webkit-box;
    -webkit-line-clamp: 6;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .cp-story.open { display: block; -webkit-line-clamp: unset; }
  .cp-link {
    margin-top: 0.6rem;
    padding: 0;
    border: none;
    background: none;
    color: var(--text);
    font: inherit;
    font-size: 0.8125rem;
    text-decoration: underline;
    text-underline-offset: 3px;
    cursor: pointer;
  }

  .cp-champs { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 0.4rem; }
  .cp-champs li { display: grid; grid-template-columns: auto 1fr auto; gap: 0.6rem; font-size: 0.875rem; align-items: baseline; }
  .star { color: #ffcc00; }
  .cp-champs .yr { color: var(--muted); font-size: 0.8125rem; }

  .cp-table { width: 100%; border-collapse: collapse; font-size: 0.8125rem; }
  .cp-table th {
    padding: 0 0 0.35rem;
    font-weight: 400;
    font-size: 0.75rem;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--muted);
    text-align: left;
    border-bottom: 1px solid var(--border);
  }
  .cp-table td { padding: 0.4rem 0 0; vertical-align: baseline; white-space: nowrap; }
  .cp-table td:first-child { white-space: normal; }
  .cp-table th + th,
  .cp-table td + td { padding-left: 0.9rem; }
  .cp-table .num { text-align: right; font-variant-numeric: tabular-nums; }
  .th-sort {
    display: inline-flex;
    align-items: baseline;
    gap: 0.35em;
    padding: 0;
    border: 0;
    background: none;
    font: inherit;
    letter-spacing: inherit;
    text-transform: inherit;
    color: inherit;
    cursor: pointer;
  }
  .th-sort:hover,
  .th-sort.on { color: var(--text); }
  .th-sort:focus-visible { outline: 1px solid var(--text); outline-offset: 2px; }
  .th-arrow { font-size: 0.9em; opacity: 0.45; letter-spacing: 0; }
  .th-sort.on .th-arrow { opacity: 1; }
  .cp-table .muted { color: var(--muted); }
  .wins-bar {
    display: inline-block;
    height: 6px;
    margin-right: 0.5rem;
    border-radius: 1px;
    background: var(--brand);
    opacity: 0.7;
    vertical-align: middle;
  }
  .cp-foot { margin: 0.6rem 0 0; font-size: 0.75rem; color: var(--muted); }

  .cp-rivals { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 0.45rem; }
  .cp-rivals li { display: grid; grid-template-columns: 9rem 1fr 2.5rem; gap: 0.7rem; align-items: center; font-size: 0.8125rem; }
  .cp-rivals .nm { display: inline-flex; align-items: center; gap: 0.45rem; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .cp-rivals .sw { width: 8px; height: 8px; border-radius: 2px; flex-shrink: 0; }
  .cp-rivals .track { height: 6px; border-radius: 3px; background: rgba(255, 255, 255, 0.06); overflow: hidden; }
  .cp-rivals .fill { display: block; height: 100%; border-radius: 3px; opacity: 0.85; }
  .cp-rivals .ct { text-align: right; color: var(--muted2); font-variant-numeric: tabular-nums; }

  .cp-share {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 1.25rem;
    padding: 1.2rem;
    border: 1px solid var(--border2);
    border-radius: 10px;
    background: color-mix(in srgb, var(--brand) 7%, transparent);
  }
  .cp-post {
    margin: 0;
    padding: 0.85rem 1rem;
    border-left: 3px solid var(--brand);
    background: rgba(0, 0, 0, 0.35);
    border-radius: 0 6px 6px 0;
    font-size: 0.875rem;
    line-height: 1.55;
  }
  .cp-post p { margin: 0; }
  .cp-post-link { margin-top: 0.4rem !important; color: var(--muted2); font-size: 0.8125rem; word-break: break-all; }
  .cp-post-tags { margin-top: 0.25rem !important; color: var(--muted); font-size: 0.8125rem; }
  .cp-share-buttons {
    display: flex;
    flex-wrap: wrap;
    align-content: flex-start;
    gap: 0.5rem;
    padding-top: 1.6rem;
  }
  .cp-share-btn { flex: 1 1 7.5rem; }

  @container (max-width: 1100px) {
    .cp-tiles { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  }
  @container (max-width: 860px) {
    .cp-grid,
    .cp-share { grid-template-columns: 1fr; }
    .cp-share-buttons { padding-top: 0; }
  }
  @container (max-width: 600px) {
    .cp-head { padding: 1rem 1.1rem 0.9rem; }
    .cp-body { padding: 1rem 1.1rem 1.25rem; }
    .cp-tiles { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
  /* Phones: the drawer takes the chart area. */
  @media (max-width: 640px) {
    .cp-overlay { top: 3.5rem; right: 0.5rem; bottom: 0.5rem; width: calc(100% - 1rem); }
  }
</style>

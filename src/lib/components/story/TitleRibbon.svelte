<script>
  /**
   * Every constructors' champion, 1949 to the latest season, one cell per season in the maker's
   * brand colour, grouped by story chapter. It doubles as navigation: a cell or a chapter label
   * scrolls to that chapter. Hovering a cell picks out all of that maker's titles.
   * The sticky bar's thin version is StoryChapterBar.
   */
  import { constructors, riderChampionByYear } from '../../../data/constructors.js'
  import { STORY_CHAPTERS } from '../../../data/storyChapters.js'
  import { championSeasons as seasons } from '../../../data/championSeasons.js'
  import { showTooltip, hideTooltip } from '../../stores/ui.js'

  /** @type {{ scrollContainer?: HTMLElement | null }} */
  let { scrollContainer = null } = $props()

  const byId = new Map(constructors.map((c) => [c.id, c]))
  const firstYear = seasons[0]?.year
  const lastYear = seasons.at(-1)?.year

  /** Turning points the story hangs on; 1974 is the year Agostini's move and the two-strokes won. */
  const EVENTS = [
    { year: 1957, label: 'Italian exit', title: 'End of 1957: Gilera and Moto Guzzi withdraw' },
    { year: 1966, label: 'Honda', title: '1966: Honda takes the title from MV Agusta, with Hailwood' },
    { year: 1974, label: 'Two-strokes', title: '1974: Agostini joins Yamaha; a two-stroke wins the title' },
    { year: 2007, label: 'Ducati', title: '2007: Ducati wins the first Italian title since 1973' },
  ]

  const GLYPH_PX = 5.6 // 9px monospace advance
  const CHAPTER_GAP_PX = 6
  let width = $state(0)
  const cellPx = $derived(width ? (width - CHAPTER_GAP_PX * (STORY_CHAPTERS.length - 1)) / Math.max(1, seasons.length) : 0)

  /** Runs of consecutive titles by one maker, within a chapter, with a label that fits. */
  function runsOf(list) {
    const runs = []
    list.forEach((s, i) => {
      const last = runs.at(-1)
      if (last && last.id === s.id) last.len += 1
      else runs.push({ id: s.id, name: s.name, start: i, len: 1, from: s.year })
    })
    return runs
  }

  const chapters = $derived(
    STORY_CHAPTERS.map((ch) => {
      const list = seasons.filter((s) => s.year >= ch.from && s.year <= ch.to)
      const runs = runsOf(list).map((r) => {
        const room = r.len * cellPx - 4
        const abbrev = r.name.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase()
        const text = [r.name, abbrev].find((t) => t.length * GLYPH_PX <= room) ?? ''
        return { ...r, text }
      })
      const events = EVENTS.filter((e) => e.year >= ch.from && e.year <= ch.to).map((e) => {
        const at = (list.findIndex((s) => s.year === e.year) + 0.5) / list.length
        // Near a chapter edge the label runs inwards from its tick, so neighbours don't collide.
        return { ...e, at, align: at < 0.2 ? 'start' : at > 0.8 ? 'end' : 'middle' }
      })
      // Chapter label: numeral and seasons always; the title only where it fits whole.
      const LABEL_CHAR_PX = 6.7 // 0.6rem monospace plus letter-spacing
      const showTitle = (ch.numeral.length + ch.title.length + 9) * LABEL_CHAR_PX <= list.length * cellPx
      // Spoken version of the cells, for the chapter button: "AJS 1949; Norton 1950–1951; …"
      const summary = runs
        .map((r) => `${r.name} ${r.len > 1 ? `${r.from}–${r.from + r.len - 1}` : r.from}`)
        .join('; ')
      return { ...ch, list, runs, events, showTitle, summary }
    })
  )

  let hoverId = $state(null)
  let hoverYear = $state(null)
  let rootEl = $state(null)

  /** Title count and running number per maker, for "title 3 of 25". */
  const titleNumber = new Map()
  const titleTotal = new Map()
  for (const s of seasons) {
    const n = (titleTotal.get(s.id) ?? 0) + 1
    titleTotal.set(s.id, n)
    titleNumber.set(s.year, n)
  }
  const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch])

  function chapterOf(year) {
    return STORY_CHAPTERS.find((ch) => year >= ch.from && year <= ch.to)
  }

  function goTo(sectionId) {
    hideTooltip()
    const root = scrollContainer ?? document
    root.querySelector(`#${sectionId}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  function onCellEnter(event, s) {
    if (hoverYear === s.year) return
    hoverId = s.id
    hoverYear = s.year
    const ch = chapterOf(s.year)
    const rider = riderChampionByYear.get(s.year)
    const riderBike = rider && rider.constructorId !== s.id ? ` <span class="tt-season-dim">(${esc(byId.get(rider.constructorId)?.name ?? rider.constructorId)})</span>` : ''
    const html =
      `<div class="tt-season">` +
        `<div class="tt-season-head"><span class="tt-season-year">${s.year}</span><span class="tt-season-maker" style="color:${s.color}">${esc(s.name)}</span></div>` +
        `<div class="tt-season-row"><span class="tt-season-k">Constructors' title</span><span>${titleNumber.get(s.year)} of ${titleTotal.get(s.id)}</span></div>` +
        (rider ? `<div class="tt-season-row"><span class="tt-season-k">Riders' champion</span><span>${esc(rider.name)}${riderBike}</span></div>` : '') +
        (ch ? `<div class="tt-season-hint">Click to read Chapter ${ch.numeral} · ${esc(ch.title)}</div>` : '') +
      `</div>`
    // Anchor above the whole ribbon and keep the tooltip off the cells.
    const cellRect = event.currentTarget.getBoundingClientRect()
    const cellsRect = event.currentTarget.parentElement.getBoundingClientRect()
    const rootRect = rootEl?.getBoundingClientRect() ?? cellsRect
    const avoid = { left: rootRect.left, right: rootRect.right, top: rootRect.top - 4, bottom: cellsRect.bottom + 4 }
    showTooltip(html, event, {
      kind: 'season',
      accent: s.color,
      anchorX: cellRect.left + cellRect.width / 2,
      anchorY: rootRect.top - 2,
      avoidRects: [avoid],
    })
  }

  function onCellLeave() {
    hoverId = null
    hoverYear = null
    hideTooltip()
  }

  const shortRange = (ch) => `${ch.from}–${String(ch.to).slice(-2)}`
</script>

<div
  class="title-ribbon"
  class:hovering={hoverId != null}
  role="group"
  aria-label="Constructors' champions {firstYear}–{lastYear}, by chapter"
  bind:clientWidth={width}
  bind:this={rootEl}
>
  {#each chapters as ch (ch.id)}
    <div class="chapter" style="flex: {ch.list.length} 1 0">
      <div class="events" aria-hidden="true">
        {#each ch.events as e (e.year)}
          <span class="event {e.align}" style="left: {e.at * 100}%" title={e.title}>
            <span class="event-label">{e.year} {e.label}</span>
          </span>
        {/each}
      </div>
      <div class="cells">
        {#each ch.list as s (s.year)}
          <!-- Pointer only: keyboard and screen-reader users get the same seasons from the chapter button below. -->
          <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
          <span
            class="cell"
            class:match={hoverId === s.id}
            class:current={hoverYear === s.year}
            aria-hidden="true"
            style="--c: {s.color}"
            onmouseenter={(e) => onCellEnter(e, s)}
            onmouseleave={onCellLeave}
            onclick={() => goTo(ch.id)}
          ></span>
        {/each}
        {#each ch.events as e (e.year)}
          <span class="event-tick" style="left: {e.at * 100}%" aria-hidden="true"></span>
        {/each}
      </div>
      <div class="runs" aria-hidden="true">
        {#each ch.runs as r (r.start)}
          {#if r.text}
            <span class="run" class:match={hoverId === r.id} style="left: {(r.start / ch.list.length) * 100}%; width: {(r.len / ch.list.length) * 100}%">{r.text}</span>
          {/if}
        {/each}
      </div>
      <!-- The visible text is the name; the hidden parts add what the cells show. -->
      <button type="button" class="chapter-btn" onclick={() => goTo(ch.id)}>
        <span class="sr-only">Chapter</span>
        <span class="numeral">{ch.numeral}</span>
        {#if ch.showTitle}<span class="ch-title">{ch.title}</span>{:else}<span class="sr-only">{ch.title}</span>{/if}
        <span class="ch-range">{shortRange(ch)}</span>
        <span class="sr-only">. Constructors' champions: {ch.summary}</span>
      </button>
    </div>
  {/each}
</div>

<style>
  .title-ribbon {
    display: flex;
    gap: 6px;
    width: 100%;
    font-family: var(--font-mono);
  }
  .chapter {
    position: relative;
    min-width: 0;
    display: flex;
    flex-direction: column;
    transition: opacity 0.25s ease;
  }
  .cells {
    position: relative;
    display: flex;
    gap: 2px;
    height: 34px;
  }
  /* The cell is the hit area (full row height, gaps included); the colour bar sits inside it. */
  .cell {
    position: relative;
    display: block;
    flex: 1 1 0;
    min-width: 0;
    margin: 0 -1px;
    cursor: pointer;
  }
  .cell::before {
    content: '';
    position: absolute;
    inset: 0 1px;
    border-radius: 2px;
    background: var(--c);
    /* At rest the bars sit back (the hero image stays the focus); hovering lights them. */
    opacity: 0.3;
    transition: opacity 0.15s ease, transform 0.15s ease, box-shadow 0.15s ease;
  }
  /* Hovering: the season under the pointer at full colour, its maker's other titles nearly so. */
  .hovering .cell::before { opacity: 0.2; }
  .hovering .cell.match::before { opacity: 0.85; }
  .cell.current { z-index: 2; }
  .title-ribbon .cell.current::before {
    opacity: 1;
    transform: translateY(-5px);
    box-shadow: 0 0 0 2px var(--text), 0 6px 14px rgba(0, 0, 0, 0.6);
    z-index: 1;
  }

  .events {
    position: relative;
    height: 26px;
  }
  .event {
    position: absolute;
    bottom: 0;
    transform: translateX(-50%);
  }
  .event.start { transform: translateX(-2px); }
  .event.end { transform: translateX(calc(-100% + 2px)); text-align: right; }
  .event-label {
    display: block;
    white-space: nowrap;
    font-size: 9px;
    line-height: 1.2;
    color: var(--muted2);
    padding-bottom: 3px;
  }
  .event-tick {
    position: absolute;
    top: -4px;
    bottom: -4px;
    width: 1px;
    background: var(--text);
    transform: translateX(-0.5px);
    pointer-events: none;
  }
  .runs {
    position: relative;
    height: 15px;
  }
  .run {
    position: absolute;
    top: 3px;
    text-align: center;
    font-size: 9px;
    line-height: 1;
    color: var(--muted);
    white-space: nowrap;
    overflow: hidden;
  }
  .run.match { color: var(--text); }
  .chapter-btn {
    display: flex;
    align-items: baseline;
    gap: 0.4rem;
    margin-top: 4px;
    padding: 4px 0 0;
    border: none;
    border-top: 1px solid var(--muted);
    background: none;
    color: var(--muted2);
    font: inherit;
    font-size: 0.6rem;
    letter-spacing: 0.08em;
    text-align: left;
    cursor: pointer;
    min-width: 0;
  }
  .chapter-btn:hover,
  .chapter-btn:focus-visible { color: var(--text); border-top-color: var(--text); }
  .numeral { color: var(--text); }
  .ch-title,
  .ch-range { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .ch-title { text-transform: uppercase; min-width: 0; }
  .ch-range { color: var(--muted); margin-left: auto; }
  .ch-title + .ch-range { margin-left: auto; }

  /* Hide chapter titles and early event labels where they cannot fit. */
  @media (max-width: 720px) {
    .ch-title { display: none; }
    .ch-range { margin-left: 0; }
    .event-label { font-size: 8px; }
  }
  @media (max-width: 480px) {
    .ch-range { display: none; }
    .event-label { max-width: 4.5em; white-space: normal; text-align: center; }
  }
</style>

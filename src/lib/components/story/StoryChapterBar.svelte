<script>
  /**
   * Section navigation for the story's sticky bar. The middle is the constructors' title strip,
   * one cell per season, split into the four chapters; each chapter is one button. Dots at either
   * end stand for the introduction and Chapter V. Hovering a part names the section it leads to;
   * clicking scrolls there. The section being read stays lit.
   */
  import { STORY_CHAPTERS } from '../../../data/storyChapters.js'
  import { championSeasons } from '../../../data/championSeasons.js'

  /** @type {{ scrollContainer?: HTMLElement | null, activeId?: string | null }} */
  let { scrollContainer = null, activeId = null } = $props()

  const firstYear = championSeasons[0]?.year
  const lastYear = championSeasons.at(-1)?.year

  const INTRO = { id: 'hero', kicker: 'Intro', title: 'Machines That Conquered' }
  const OUTRO = { id: 'story-5', kicker: 'Chapter V', title: 'Your story' }

  const chapters = STORY_CHAPTERS.map((ch) => ({
    ...ch,
    kicker: `Chapter ${ch.numeral}`,
    range: `${ch.from}–${ch.to}`,
    list: championSeasons.filter((s) => s.year >= ch.from && s.year <= ch.to),
  }))

  let hoverId = $state(null)

  function goTo(id) {
    hoverId = null
    const root = scrollContainer ?? document
    root.querySelector(`#${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const label = (s) => [s.kicker, s.title, s.range].filter(Boolean).join(', ')
</script>

{#snippet tag(s, align)}
  <span class="tag {align}" aria-hidden="true">
    <span class="tag-kicker">{s.kicker}</span>
    <span class="tag-title">{s.title}</span>
    {#if s.range}<span class="tag-range">{s.range}</span>{/if}
  </span>
{/snippet}

<nav
  class="chapter-bar"
  class:hovering={hoverId != null}
  aria-label="Story sections, with every constructors' champion {firstYear}–{lastYear}"
  onmouseleave={() => (hoverId = null)}
>
  <button
    type="button"
    class="cap"
    class:active={activeId === INTRO.id}
    class:hover={hoverId === INTRO.id}
    aria-label={label(INTRO)}
    aria-current={activeId === INTRO.id ? 'location' : undefined}
    onmouseenter={() => (hoverId = INTRO.id)}
    onfocus={() => (hoverId = INTRO.id)}
    onblur={() => (hoverId = null)}
    onclick={() => goTo(INTRO.id)}
  >
    <span class="dot" aria-hidden="true"></span>
    {@render tag(INTRO, 'start')}
  </button>

  <div class="segments">
    {#each chapters as ch (ch.id)}
      <button
        type="button"
        class="seg"
        class:active={activeId === ch.id}
        class:hover={hoverId === ch.id}
        style="flex: {ch.list.length} 1 0"
        aria-label={label(ch)}
        aria-current={activeId === ch.id ? 'location' : undefined}
        onmouseenter={() => (hoverId = ch.id)}
        onfocus={() => (hoverId = ch.id)}
        onblur={() => (hoverId = null)}
        onclick={() => goTo(ch.id)}
      >
        <span class="cells" aria-hidden="true">
          {#each ch.list as s (s.year)}<span class="cell" style="--c: {s.color}"></span>{/each}
        </span>
        {@render tag(ch, 'middle')}
      </button>
    {/each}
  </div>

  <button
    type="button"
    class="cap"
    class:active={activeId === OUTRO.id}
    class:hover={hoverId === OUTRO.id}
    aria-label={label(OUTRO)}
    aria-current={activeId === OUTRO.id ? 'location' : undefined}
    onmouseenter={() => (hoverId = OUTRO.id)}
    onfocus={() => (hoverId = OUTRO.id)}
    onblur={() => (hoverId = null)}
    onclick={() => goTo(OUTRO.id)}
  >
    <span class="dot" aria-hidden="true"></span>
    {@render tag(OUTRO, 'end')}
  </button>
</nav>

<style>
  .chapter-bar {
    display: flex;
    align-items: stretch;
    width: 100%;
    font-family: var(--font-mono);
  }
  .segments {
    flex: 1;
    min-width: 0;
    display: flex;
    gap: 3px;
  }
  button {
    position: relative;
    padding: 0;
    margin: 0;
    border: none;
    background: none;
    color: inherit;
    font: inherit;
    cursor: pointer;
    outline: none;
  }

  /* Chapter segments: the whole height of the pill is the hit area; the strip sits in the middle. */
  .seg {
    min-width: 0;
    display: flex;
    align-items: center;
    padding: 9px 0;
  }
  .cells {
    display: flex;
    width: 100%;
    height: 6px;
    opacity: 0.35;
    transform-origin: 50% 50%;
    transition: opacity 0.15s ease, transform 0.15s ease;
  }
  .cell {
    flex: 1 1 0;
    min-width: 0;
    background: var(--c);
  }
  .seg.active .cells { opacity: 1; transform: scaleY(1.5); }
  /* Pointing at another chapter: it lights up, the one being read steps back a little. */
  .hovering .seg.active:not(.hover) .cells { opacity: 0.6; transform: none; }
  .seg.hover .cells { opacity: 1; transform: scaleY(1.8); }
  .seg:focus-visible .cells { box-shadow: 0 0 0 2px var(--bg), 0 0 0 3px var(--text); }

  /* Intro and Chapter V: a dot at each end, sized like the strip. */
  .cap {
    flex: 0 0 auto;
    width: 26px;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    border: 1.5px solid var(--muted);
    transition: background-color 0.15s ease, border-color 0.15s ease, transform 0.15s ease;
  }
  .cap.active .dot { background: var(--text); border-color: var(--text); }
  .cap.hover .dot { border-color: var(--text); transform: scale(1.25); }
  .cap:focus-visible .dot { box-shadow: 0 0 0 2px var(--bg), 0 0 0 3px var(--text); }

  /* The name of the section a part leads to, under the pill. */
  .tag {
    position: absolute;
    top: calc(100% + 12px);
    display: flex;
    align-items: baseline;
    gap: 0.6rem;
    padding: 6px 10px;
    border-radius: 4px;
    background: rgba(5, 5, 5, 0.92);
    border: 1px solid rgba(255, 255, 255, 0.14);
    white-space: nowrap;
    font-size: 0.7rem;
    letter-spacing: 0.06em;
    color: var(--text2);
    opacity: 0;
    transform: translateY(-3px);
    transition: opacity 0.15s ease, transform 0.15s ease;
    pointer-events: none;
  }
  .tag.middle { left: 50%; translate: -50% 0; }
  .tag.start { left: 0; }
  .tag.end { right: 0; }
  .tag-kicker { color: var(--muted); }
  .tag-title { color: var(--text); text-transform: uppercase; }
  .tag-range { color: var(--muted); }
  .hover > .tag { opacity: 1; transform: none; }

  @media (prefers-reduced-motion: reduce) {
    .cells, .dot, .tag { transition: none; }
  }
</style>

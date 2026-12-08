<script>
  /**
   * Career path of the isolated rider: the constructors they raced for, in order. The graph draws
   * the same path as numbered arrows between those constructors.
   */
  import { fly } from 'svelte/transition'
  import { explorerFocus, explorerPreset, yearMin, yearMax, timelinePlay } from '../stores/ui.js'
  import { getRiderPath, formatRange } from '../../data/riderPaths.js'
  import { riderStory } from '../../data/riderStory.js'
  import { constructors } from '../../data/index.js'
  import { openExplorer } from '../urlState.js'

  const colorById = new Map(constructors.map((c) => [c.id, c.color]))

  const path = $derived(typeof $explorerFocus === 'string' && $explorerFocus.startsWith('r_') ? getRiderPath($explorerFocus) : null)
  const inRange = (stop) => stop.ranges.some(([a, b]) => b >= ($yearMin ?? -Infinity) && a <= ($yearMax ?? Infinity))
  const coversCareer = $derived(path && ($yearMin ?? -Infinity) <= path.from && ($yearMax ?? Infinity) >= path.to)

  // Play: the card tells the career one season at a time.
  const playYear = $derived($timelinePlay?.active && $timelinePlay.year != null ? $timelinePlay.year : null)
  const story = $derived(path && playYear != null ? riderStory(path.id) : null)
  const beat = $derived(story ? story.beat(playYear) : null)
  const EVENT_ICON = { debut: '●', move: '→', return: '↩', title: '★', contitle: '■', milestone: '◆', wins: '', note: '' }

  function showCareer() {
    if (!path) return
    openExplorer({ from: path.from, to: path.to, constructor: null, focus: path.id, preset: $explorerPreset })
  }
</script>

{#if path && path.stops.length}
  <aside class="path-card" aria-labelledby="path-card-name">
    <div class="path-card-head">
      <span class="path-card-kind">Career path</span>
      <button type="button" class="path-card-close" aria-label="Clear rider" onclick={() => explorerFocus.set(null)}>×</button>
    </div>
    <p id="path-card-name" class="path-card-name">{path.name}</p>
    <p class="path-card-meta">
      {formatRange([path.from, path.to])} · {path.wins} win{path.wins === 1 ? '' : 's'} · {path.constructorCount} constructor{path.constructorCount === 1 ? '' : 's'}
    </p>
    {#if story && beat}
      <div class="story-beat" aria-live="polite">
        {#key playYear}
          <div class="story-beat-inner" in:fly={{ y: 6, duration: 260 }}>
            <p class="story-kicker">
              <span class="story-year">{playYear}</span>
              {#if beat.phase === 'season' || beat.phase === 'gap'}
                <span>Season {beat.seasonNo} of {beat.seasonCount}</span>
              {:else if beat.phase === 'before'}
                <span>Before the debut</span>
              {:else}
                <span>After the last season</span>
              {/if}
            </p>
            <ul class="story-events">
              {#each beat.events as ev, i (i)}
                <li class="story-event {ev.kind}">
                  {#if ev.color && (ev.kind === 'move' || ev.kind === 'return' || ev.kind === 'debut' || ev.kind === 'contitle')}
                    <span class="story-swatch" style:background={ev.color}></span>
                  {:else if EVENT_ICON[ev.kind]}
                    <span class="story-icon" aria-hidden="true">{EVENT_ICON[ev.kind]}</span>
                  {/if}
                  <span>{ev.text}</span>
                </li>
              {/each}
            </ul>
          </div>
        {/key}
      </div>
    {/if}
    <ol class="path-stops" class:playing={!!story}>
      {#each path.stops as stop (stop.index)}
        {@const state = story ? story.stopState(stop, playYear) : null}
        {@const soFar = story && state !== 'future' ? story.stopSoFar(stop, playYear) : null}
        <li
          class="path-stop"
          class:out={!story && !inRange(stop)}
          class:future={state === 'future'}
          class:current={state === 'current'}
          aria-current={state === 'current' ? 'step' : undefined}
          style:--stop-color={colorById.get(stop.constructorId) ?? 'var(--muted)'}
        >
          <span class="path-num">{stop.index}</span>
          <span class="path-swatch" style:background={colorById.get(stop.constructorId) ?? 'var(--muted)'}></span>
          <span class="path-name">{stop.name}</span>
          {#if story}
            <span class="path-years">{soFar ? soFar.years : ''}</span>
            <span class="path-wins">{soFar?.wins ? `${soFar.wins}W` : ''}</span>
          {:else}
            <span class="path-years">{stop.ranges.map(formatRange).join(', ')}</span>
            <span class="path-wins">{stop.wins ? `${stop.wins}W` : ''}</span>
          {/if}
        </li>
      {/each}
    </ol>
    {#if !coversCareer && !story}
      <button type="button" class="path-card-career" onclick={showCareer}>Show whole career ({formatRange([path.from, path.to])})</button>
    {/if}
  </aside>
{/if}

<style>
  .path-card {
    padding: 0.7rem 0.9rem 0.75rem;
    background: rgba(10, 10, 12, 0.92);
    border: 1px solid var(--border);
    border-left: 2px solid var(--text);
    font-family: var(--font-mono);
    color: var(--text);
  }
  .path-card-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }
  .path-card-kind {
    font-size: 0.75rem;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--muted);
  }
  .path-card-close {
    background: none;
    border: none;
    color: var(--muted2);
    font: inherit;
    font-size: 1rem;
    line-height: 1;
    padding: 0 0.15rem;
    cursor: pointer;
  }
  .path-card-close:hover,
  .path-card-close:focus-visible {
    color: var(--accent);
  }
  .path-card-name {
    margin: 0.35rem 0 0;
    font-size: 0.8125rem;
    font-weight: 700;
  }
  .path-card-meta {
    margin: 0.15rem 0 0;
    font-size: 0.75rem;
    color: var(--muted);
  }
  .path-stops {
    list-style: none;
    margin: 0.5rem 0 0;
    padding: 0;
    display: grid;
    grid-template-columns: auto auto 1fr auto auto;
    column-gap: 0.45rem;
    row-gap: 0.25rem;
    font-size: 0.75rem;
    line-height: 1.35;
  }
  .path-stop {
    display: contents;
  }
  .path-stop.out > * {
    opacity: 0.4;
  }
  .path-num {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 1.1rem;
    height: 1.1rem;
    border-radius: 50%;
    background: var(--text);
    color: var(--bg);
    font-size: 0.75rem;
    font-weight: 700;
    align-self: center;
  }
  .path-swatch {
    width: 0.55rem;
    height: 0.55rem;
    align-self: center;
  }
  .path-name {
    align-self: center;
    color: var(--text2);
  }
  .path-years,
  .path-wins {
    align-self: center;
    color: var(--muted);
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  /* Play: the season's story, above the stops. */
  .story-beat {
    margin-top: 0.6rem;
    padding: 0.55rem 0.65rem 0.6rem;
    border: 1px solid var(--border);
    background: rgba(255, 255, 255, 0.03);
    min-height: 5.6rem;
  }
  .story-kicker {
    display: flex;
    align-items: baseline;
    gap: 0.6rem;
    margin: 0;
    font-size: 0.75rem;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--muted);
  }
  .story-year {
    font-size: 1.125rem;
    font-weight: 700;
    letter-spacing: 0;
    color: var(--text);
    font-variant-numeric: tabular-nums;
  }
  .story-events {
    list-style: none;
    margin: 0.35rem 0 0;
    padding: 0;
    display: grid;
    gap: 0.2rem;
    font-size: 0.8125rem;
    line-height: 1.4;
    color: var(--text2);
  }
  .story-event {
    display: flex;
    align-items: baseline;
    gap: 0.45rem;
  }
  .story-event.move,
  .story-event.return,
  .story-event.debut {
    color: var(--text);
    font-weight: 700;
  }
  .story-event.title {
    color: #ffcc00;
    font-weight: 700;
  }
  .story-event.milestone {
    color: var(--text);
  }
  .story-event.wins,
  .story-event.note {
    color: var(--muted);
  }
  .story-icon {
    width: 0.6rem;
    flex: none;
    text-align: center;
  }
  .story-swatch {
    width: 0.6rem;
    height: 0.6rem;
    flex: none;
    align-self: center;
  }
  .path-stops.playing .path-stop > * {
    transition: opacity 0.3s ease;
  }
  .path-stop.future > * {
    opacity: 0.28;
  }
  .path-stop.current .path-num {
    background: var(--stop-color);
    color: var(--bg);
    box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.9);
  }
  .path-stop.current .path-name,
  .path-stop.current .path-years,
  .path-stop.current .path-wins {
    color: var(--text);
    font-weight: 700;
  }
  @media (prefers-reduced-motion: reduce) {
    .path-stops.playing .path-stop > * {
      transition: none;
    }
  }
  .path-card-career {
    margin-top: 0.55rem;
    padding: 0;
    background: none;
    border: none;
    font: inherit;
    font-size: 0.75rem;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--accent);
    cursor: pointer;
  }
  .path-card-career:hover,
  .path-card-career:focus-visible {
    text-decoration: underline;
  }
</style>

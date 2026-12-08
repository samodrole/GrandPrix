<script>
  /**
   * Season chips for a preset that lists seasons (the champion's-bike question): each opens the
   * explorer on that one season, keeping the preset's answer card.
   */
  import { yearMin, yearMax } from '../stores/ui.js'
  import { openExplorer, explorerHref } from '../urlState.js'

  let { preset, class: className = '' } = $props()

  const viewFor = (s) => ({ from: s.year, to: s.year, constructor: null, focus: null, preset: preset.id })
  const titleFor = (s) => `${s.year}: ${s.rider} won the riders' title on a ${s.bike}; ${s.title} won the constructors' title`

  function onclick(e, s) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    openExplorer(viewFor(s))
  }
</script>

{#if preset?.seasons?.length}
  <ul class="season-chips {className}" aria-label="Seasons where the titles split">
    {#each preset.seasons as s (s.year)}
      {@const active = $yearMin === s.year && $yearMax === s.year}
      <li>
        <a
          class="season-chip"
          class:active
          aria-current={active ? 'true' : undefined}
          href={explorerHref(viewFor(s))}
          title={titleFor(s)}
          onclick={(e) => onclick(e, s)}
        >{s.year}<span class="sr-only">: {s.rider} on a {s.bike}, constructors' title to {s.title}</span></a>
      </li>
    {/each}
  </ul>
{/if}

<style>
  .season-chips {
    list-style: none;
    margin: 0.55rem 0 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
  }
  .season-chip {
    display: inline-block;
    min-height: 24px;
    padding: 0.2rem 0.4rem;
    border: 1px solid var(--border);
    font-family: var(--font-mono);
    font-size: 0.75rem;
    line-height: 1.3;
    color: var(--muted2);
    text-decoration: none;
    white-space: nowrap;
    transition: border-color 0.15s ease, color 0.15s ease, background 0.15s ease;
  }
  .season-chip:hover,
  .season-chip:focus-visible {
    border-color: var(--muted);
    color: var(--text);
  }
  .season-chip.active {
    border-color: var(--accent);
    color: var(--bg);
    background: var(--accent);
  }
</style>

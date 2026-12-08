<script>
  /** Rider chips for a preset with riders: each opens the explorer on that rider's career path. */
  import { explorerFocus } from '../stores/ui.js'
  import { openExplorer, explorerHref } from '../urlState.js'

  let { preset, class: className = '' } = $props()

  const viewFor = (r) => ({ from: r.from, to: r.to, constructor: null, focus: r.id, preset: preset.id })

  function onclick(e, r) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    openExplorer(viewFor(r))
  }
</script>

{#if preset?.riders?.length}
  <ul class="rider-chips {className}" aria-label="Riders who crossed between factories">
    {#each preset.riders as r (r.id)}
      <li>
        <a
          class="rider-chip"
          class:active={$explorerFocus === r.id}
          aria-current={$explorerFocus === r.id ? 'true' : undefined}
          href={explorerHref(viewFor(r))}
          title={r.route}
          onclick={(e) => onclick(e, r)}
        >{r.name}</a>
      </li>
    {/each}
  </ul>
{/if}

<style>
  .rider-chips {
    list-style: none;
    margin: 0.55rem 0 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
  }
  .rider-chip {
    display: inline-block;
    padding: 0.2rem 0.45rem;
    border: 1px solid var(--border);
    font-family: var(--font-mono);
    font-size: 0.75rem;
    line-height: 1.3;
    color: var(--muted2);
    text-decoration: none;
    white-space: nowrap;
    transition: border-color 0.15s ease, color 0.15s ease, background 0.15s ease;
  }
  .rider-chip:hover,
  .rider-chip:focus-visible {
    border-color: var(--muted);
    color: var(--text);
  }
  .rider-chip.active {
    border-color: var(--accent);
    color: var(--bg);
    background: var(--accent);
  }
</style>

<script>
  /** Answer card for a Chapter V question preset, shown over the explorer while the preset is active. */
  import { explorerPreset } from '../stores/ui.js'
  import { presetById } from '../../data/explorerPresets.js'
  import RiderPathChips from './RiderPathChips.svelte'
  import SeasonChips from './SeasonChips.svelte'
  import SeasonTitlesReadout from './SeasonTitlesReadout.svelte'

  const preset = $derived($explorerPreset ? presetById.get($explorerPreset) : null)
</script>

{#if preset}
  <aside class="preset-card" aria-labelledby="preset-card-question">
    <div class="preset-card-head">
      <span class="preset-card-kind">{preset.kicker ?? 'From the story'}</span>
      <button type="button" class="preset-card-close" aria-label="Close answer" onclick={() => explorerPreset.set(null)}>×</button>
    </div>
    <p id="preset-card-question" class="preset-card-question">{preset.question}</p>
    <p class="preset-card-answer">{preset.answer}</p>
    {#if preset.markSplits}
      <SeasonTitlesReadout />
    {/if}
    <RiderPathChips {preset} />
    <SeasonChips {preset} />
    {#if preset.highlight?.length}
      <p class="preset-card-hint">The highlighted nodes carry this chapter. Close the card to explore everything.</p>
    {/if}
  </aside>
{/if}

<style>
  .preset-card {
    padding: 0.75rem 0.9rem 0.8rem;
    background: rgba(10, 10, 12, 0.92);
    border: 1px solid var(--border);
    border-left: 2px solid var(--accent);
    font-family: var(--font-mono);
    color: var(--text);
  }
  .preset-card-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }
  .preset-card-kind {
    font-size: 0.75rem;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--muted);
  }
  .preset-card-close {
    background: none;
    border: none;
    color: var(--muted2);
    font: inherit;
    font-size: 1rem;
    line-height: 1;
    padding: 0 0.15rem;
    cursor: pointer;
  }
  .preset-card-close:hover,
  .preset-card-close:focus-visible {
    color: var(--accent);
  }
  .preset-card-question {
    margin: 0.4rem 0 0;
    font-size: 0.75rem;
    font-weight: 600;
    line-height: 1.45;
  }
  .preset-card-hint {
    margin: 0.5rem 0 0;
    font-size: 0.75rem;
    line-height: 1.5;
    color: var(--muted);
  }
  .preset-card-answer {
    margin: 0.45rem 0 0;
    font-size: 0.75rem;
    line-height: 1.55;
    color: var(--muted2);
  }
</style>

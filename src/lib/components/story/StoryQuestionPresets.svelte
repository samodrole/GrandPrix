<script>
  /**
   * Chapter V's questions as preset buttons: each opens the explorer on a view that shows the
   * answer, with an answer card. Once a reader has opened one, its answer also shows here.
   */
  import { EXPLORER_PRESETS } from '../../../data/explorerPresets.js'
  import { seenPresets } from '../../stores/ui.js'
  import { openPreset, presetHref } from '../../urlState.js'
  import RiderPathChips from '../RiderPathChips.svelte'
  import SeasonChips from '../SeasonChips.svelte'

  function onclick(e, id) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    openPreset(id)
  }
</script>

<ul class="presets">
  {#each EXPLORER_PRESETS as p (p.id)}
    <li class="preset">
      <a class="preset-btn" href={presetHref(p.id)} onclick={(e) => onclick(e, p.id)}>
        <span class="preset-question">{p.question}</span>
        <span class="preset-teaser">{p.teaser}</span>
        <span class="preset-action">{$seenPresets.has(p.id) ? 'Open it again in the explorer' : 'Show me in the explorer'} →</span>
      </a>
      {#if $seenPresets.has(p.id)}
        <div class="preset-answer">
          <p><span class="preset-answer-label">Answer</span> {p.answer}</p>
          <RiderPathChips preset={p} />
          <SeasonChips preset={p} />
        </div>
      {/if}
    </li>
  {/each}
</ul>

<style>
  .presets {
    list-style: none;
    margin: 0 0 1rem;
    padding: 0;
    /* Same measure as .chapter-body (60ch at 0.85rem). */
    font-size: 0.85rem;
    max-width: 60ch;
    display: flex;
    flex-direction: column;
    gap: 0.9rem;
  }
  .preset-btn {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
    padding: 0.85rem 1rem;
    border: 1px solid var(--border);
    border-left: 2px solid var(--muted);
    color: var(--text2);
    text-decoration: none;
    font-family: var(--font-mono);
    transition: border-color 0.2s ease, background 0.2s ease;
  }
  .preset-btn:hover,
  .preset-btn:focus-visible {
    border-color: var(--muted);
    border-left-color: var(--accent);
    background: rgba(255, 255, 255, 0.03);
  }
  .preset-question {
    font-size: 0.85rem;
    line-height: 1.55;
    font-weight: 700;
    color: var(--text);
  }
  .preset-teaser {
    font-size: 0.8rem;
    line-height: 1.6;
    color: var(--muted);
  }
  .preset-action {
    margin-top: 0.2rem;
    font-size: 0.65rem;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--accent);
  }
  .preset-answer p {
    margin: 0;
  }
  .preset-answer {
    margin: 0.5rem 0 0;
    padding-left: 1rem;
    font-family: var(--font-mono);
    font-size: 0.8rem;
    line-height: 1.65;
    color: var(--text2);
  }
  .preset-answer-label {
    font-size: 0.6rem;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--muted);
    margin-right: 0.35rem;
  }
</style>

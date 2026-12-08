<script>
  /**
   * The story's chapters and questions, reachable from the explorer: each opens its view with
   * the story card and highlights, so a reader exploring alone can pick up the thread.
   */
  import { explorerPreset } from '../stores/ui.js'
  import { CHAPTER_PRESETS, EXPLORER_PRESETS } from '../../data/explorerPresets.js'
  import { openPreset, presetHref } from '../urlState.js'

  let open = $state(false)
  let wrapEl = $state()

  function choose(e, id) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    open = false
    openPreset(id)
  }

  function onWindowPointer(e) {
    if (open && wrapEl && !wrapEl.contains(e.target)) open = false
  }

  function onKeydown(e) {
    if (open && e.key === 'Escape') open = false
  }
</script>

<svelte:window onpointerdown={onWindowPointer} onkeydown={onKeydown} />

<div class="guide" bind:this={wrapEl}>
  <button
    type="button"
    class="guide-btn"
    class:active={open || !!$explorerPreset}
    aria-expanded={open}
    aria-haspopup="true"
    aria-controls="story-guide-panel"
    title="Chapters and questions from the story"
    onclick={() => (open = !open)}
  >
    <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 19a9 9 0 0 1 9 0a9 9 0 0 1 9 0" /><path d="M3 6a9 9 0 0 1 9 0a9 9 0 0 1 9 0" /><path d="M3 6l0 13" /><path d="M12 6l0 13" /><path d="M21 6l0 13" /></svg>
    <span class="guide-btn-text">Story guide</span>
  </button>
  {#if open}
    <div class="guide-panel" id="story-guide-panel">
      <p class="guide-heading">Chapters</p>
      <ul class="guide-list">
        {#each CHAPTER_PRESETS as p (p.id)}
          <li>
            <a class="guide-item" class:current={$explorerPreset === p.id} href={presetHref(p.id)} onclick={(e) => choose(e, p.id)}>
              <span class="guide-kicker">{p.kicker}</span>
              <span class="guide-title">{p.question}</span>
            </a>
          </li>
        {/each}
      </ul>
      <p class="guide-heading">Questions</p>
      <ul class="guide-list">
        {#each EXPLORER_PRESETS as p (p.id)}
          <li>
            <a class="guide-item" class:current={$explorerPreset === p.id} href={presetHref(p.id)} onclick={(e) => choose(e, p.id)}>
              <span class="guide-title">{p.question}</span>
            </a>
          </li>
        {/each}
      </ul>
    </div>
  {/if}
</div>

<style>
  .guide {
    position: relative;
  }
  .guide-btn {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    height: 28px;
    box-sizing: border-box;
    background: var(--panel2);
    border: 1px solid var(--border2);
    color: var(--muted2);
    font-family: var(--font-mono);
    font-size: 0.75rem;
    letter-spacing: 0.12em;
    padding: 0 0.5rem;
    cursor: pointer;
    transition: all 0.2s;
    text-transform: uppercase;
  }
  .guide-btn:hover,
  .guide-btn:focus-visible {
    color: var(--cyan);
    border-color: var(--cyan);
    box-shadow: 0 0 10px rgba(255, 255, 255, 0.2);
  }
  .guide-btn.active {
    color: var(--text);
    border-color: var(--text);
  }
  @media (max-width: 640px) {
    .guide-btn-text {
      display: none;
    }
  }
  .guide-panel {
    position: absolute;
    top: calc(100% + 6px);
    left: 0;
    z-index: 30;
    width: min(20rem, calc(100vw - 2rem));
    max-height: min(70vh, 32rem);
    overflow-y: auto;
    padding: 0.6rem 0.4rem 0.4rem;
    background: rgba(10, 10, 12, 0.97);
    border: 1px solid var(--border2);
    font-family: var(--font-mono);
  }
  .guide-heading {
    margin: 0.2rem 0.5rem 0.3rem;
    font-size: 0.75rem;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--muted);
  }
  .guide-heading + .guide-list {
    margin-bottom: 0.6rem;
  }
  .guide-list {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .guide-item {
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    padding: 0.4rem 0.5rem;
    border-left: 2px solid transparent;
    color: var(--text2);
    text-decoration: none;
    font-size: 0.75rem;
    line-height: 1.4;
  }
  .guide-item:hover,
  .guide-item:focus-visible {
    background: rgba(255, 255, 255, 0.05);
    border-left-color: var(--muted);
  }
  .guide-item.current {
    border-left-color: var(--accent);
    background: rgba(255, 255, 255, 0.06);
  }
  .guide-kicker {
    font-size: 0.75rem;
    letter-spacing: 0.06em;
    color: var(--muted);
  }
  .guide-title {
    font-weight: 600;
  }
</style>

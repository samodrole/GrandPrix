<script>
  import './app.css'
  import { currentPage, yearMin, yearMax } from './lib/stores/ui.js'
  import { MIN_YEAR, CURRENT_YEAR } from './data/index.js'
  import AppNav from './lib/components/AppNav.svelte'
  import Tooltip from './lib/components/Tooltip.svelte'
  import { loadPage } from './lib/pages.js'

  let isMobile = $state(false)
  let explorerOverlayDismissed = $state(false)

  $effect(() => {
    if ($yearMin === null) yearMin.set(MIN_YEAR)
    if ($yearMax === null) yearMax.set(CURRENT_YEAR)
  })

  const MOBILE_BREAKPOINT = '(max-width: 768px)'
  $effect(() => {
    if (typeof window === 'undefined') return
    const mq = window.matchMedia(MOBILE_BREAKPOINT)
    const update = () => { isMobile = mq.matches }
    update()
    mq.addEventListener('change', update)
    return () => mq.removeEventListener('change', update)
  })

  $effect(() => {
    if ($currentPage !== 'explorer') explorerOverlayDismissed = false
  })

  const page = $derived(loadPage($currentPage))

  const showExplorerOverlay = $derived($currentPage === 'explorer' && isMobile && !explorerOverlayDismissed)

  $effect(() => {
    if (!showExplorerOverlay) return
    document.body.style.overflow = 'hidden'
    function onKeydown(e) {
      if (e.key === 'Escape') explorerOverlayDismissed = true
    }
    window.addEventListener('keydown', onKeydown)
    return () => {
      document.body.style.overflow = ''
      window.removeEventListener('keydown', onKeydown)
    }
  })
</script>

<div class="app-root">
  <AppNav />

  <main id="main-content" class="main" class:story={$currentPage === 'story'} class:explorer={$currentPage === 'explorer'} tabindex="-1">
    {#await page then { name, Component }}
      {#if name === 'story'}
        <div id="story-fullscreen-target" class="story-page">
          <Component />
        </div>
      {:else}
        <Component maximizeChart={true} />
      {/if}
    {:catch}
      <p class="page-error">This part of the page didn't load. Check your connection and reload.</p>
    {/await}
  </main>

  <Tooltip />

  {#if showExplorerOverlay}
    <div
      class="explorer-mobile-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="explorer-overlay-title"
    >
      <div
        class="explorer-mobile-overlay-backdrop"
        role="button"
        tabindex="0"
        aria-label="Continue to explorer"
        onclick={() => (explorerOverlayDismissed = true)}
        onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); explorerOverlayDismissed = true; } }}
      ></div>
      <div class="explorer-mobile-overlay-content">
        <p id="explorer-overlay-title" class="explorer-mobile-overlay-message">
          78 seasons of Grand Prix racing, 121 constructors, nearly 1,900 riders. It fits on your phone — but it comes alive on a larger screen.
        </p>
        <button type="button" class="explorer-mobile-overlay-btn" onclick={() => (explorerOverlayDismissed = true)}>
          Continue
        </button>
      </div>
    </div>
  {/if}
</div>

<style>
  .app-root {
    display: flex;
    flex-direction: column;
    min-height: 100vh;
  }

  .main {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    overflow: auto;
  }

  .main.story,
  .main.explorer {
    padding: 0;
  }

  .page-error {
    margin: auto;
    padding: 2rem;
    color: var(--muted);
  }

  .story-page {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;
    overflow: hidden;
  }

  #story-fullscreen-target:fullscreen,
  #story-fullscreen-target:-webkit-full-screen {
    background: var(--bg);
    width: 100%;
    height: 100%;
  }

  .explorer-mobile-overlay {
    position: fixed;
    inset: 0;
    z-index: 200;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 2rem;
  }

  .explorer-mobile-overlay-backdrop {
    position: absolute;
    inset: 0;
    background: rgba(0, 0, 0, 0.75);
  }

  .explorer-mobile-overlay-content {
    position: relative;
    z-index: 1;
    max-width: 36ch;
    text-align: center;
    display: flex;
    flex-direction: column;
    gap: 2rem;
    align-items: center;
  }

  .explorer-mobile-overlay-message {
    font-family: var(--font-story-title);
    font-size: 1.5rem;
    font-weight: 400;
    line-height: 1.4;
    color: var(--text);
    margin: 0;
  }

  .explorer-mobile-overlay-btn {
    font-family: var(--font-mono);
    font-size: 0.8rem;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--accent);
    background: transparent;
    border: 1px solid var(--border);
    padding: 0.75rem 1.5rem;
    cursor: pointer;
    transition: background 0.2s, border-color 0.2s;
  }

  .explorer-mobile-overlay-btn:hover {
    background: rgba(255, 255, 255, 0.06);
    border-color: var(--accent);
  }
</style>

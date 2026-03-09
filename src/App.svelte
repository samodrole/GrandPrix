<script>
  import './app.css'
  import { currentPage, yearMin, yearMax } from './lib/stores/ui.js'
  import { MIN_YEAR, CURRENT_YEAR } from './data/index.js'
  import AppNav from './lib/components/AppNav.svelte'
  import Tooltip from './lib/components/Tooltip.svelte'
  import NetworkGraph from './lib/components/NetworkGraph.svelte'
  import TorchPassesStory from './lib/components/story/TorchPassesStory.svelte'

  let isMobile = $state(false)
  let dashboardOverlayDismissed = $state(false)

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
    if ($currentPage !== 'dashboard') dashboardOverlayDismissed = false
  })

  const showDashboardOverlay = $derived($currentPage === 'dashboard' && isMobile && !dashboardOverlayDismissed)

  $effect(() => {
    if (!showDashboardOverlay) return
    document.body.style.overflow = 'hidden'
    function onKeydown(e) {
      if (e.key === 'Escape') dashboardOverlayDismissed = true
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

  <main id="main-content" class="main" class:story={$currentPage === 'story'} class:dashboard={$currentPage === 'dashboard'} tabindex="-1">
    {#if $currentPage === 'story'}
      <div id="story-fullscreen-target" class="story-page">
        <TorchPassesStory />
      </div>
    {:else}
      <NetworkGraph maximizeChart={true} />
    {/if}
  </main>

  <Tooltip />

  {#if showDashboardOverlay}
    <div
      class="dashboard-mobile-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="dashboard-overlay-title"
    >
      <div
        class="dashboard-mobile-overlay-backdrop"
        role="button"
        tabindex="0"
        aria-label="Continue to dashboard"
        onclick={() => (dashboardOverlayDismissed = true)}
        onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); dashboardOverlayDismissed = true; } }}
      ></div>
      <div class="dashboard-mobile-overlay-content">
        <p id="dashboard-overlay-title" class="dashboard-mobile-overlay-message">
          75 years of Grand Prix racing, hundreds of constructors, thousands of riders. It fits on your phone — but it comes alive on a larger screen.
        </p>
        <button type="button" class="dashboard-mobile-overlay-btn" onclick={() => (dashboardOverlayDismissed = true)}>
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
  .main.dashboard {
    padding: 0;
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

  .dashboard-mobile-overlay {
    position: fixed;
    inset: 0;
    z-index: 200;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 2rem;
  }

  .dashboard-mobile-overlay-backdrop {
    position: absolute;
    inset: 0;
    background: rgba(0, 0, 0, 0.75);
  }

  .dashboard-mobile-overlay-content {
    position: relative;
    z-index: 1;
    max-width: 36ch;
    text-align: center;
    display: flex;
    flex-direction: column;
    gap: 2rem;
    align-items: center;
  }

  .dashboard-mobile-overlay-message {
    font-family: var(--font-story-title);
    font-size: 1.5rem;
    font-weight: 400;
    line-height: 1.4;
    color: var(--text);
    margin: 0;
  }

  .dashboard-mobile-overlay-btn {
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

  .dashboard-mobile-overlay-btn:hover {
    background: rgba(255, 255, 255, 0.06);
    border-color: var(--accent);
  }
</style>

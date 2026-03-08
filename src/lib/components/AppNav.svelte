<script>
  import { currentPage } from '../stores/ui.js'

  const pages = [
    { id: 'story', label: 'Story', icon: 'moped' },
    { id: 'dashboard', label: 'Dashboard', icon: 'affiliate' },
  ]

  let menuOpen = $state(false)

  function goTo(pageId) {
    currentPage.set(pageId)
    menuOpen = false
  }

  $effect(() => {
    if (!menuOpen) return
    function onKeydown(e) {
      if (e.key === 'Escape') menuOpen = false
    }
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKeydown)
    return () => {
      document.body.style.overflow = ''
      window.removeEventListener('keydown', onKeydown)
    }
  })
</script>

<header class="sticky-nav">
  <div class="nav-left">
    <button
      type="button"
      class="nav-hamburger"
      aria-label="Open menu"
      aria-expanded={menuOpen}
      onclick={() => (menuOpen = true)}
    >
      <span class="nav-icon icon-menu" aria-hidden="true"></span>
    </button>
    <a
      href="/"
      class="logo"
      aria-current={$currentPage === 'story' ? 'page' : undefined}
      onclick={(e) => { e.preventDefault(); currentPage.set('story'); }}
    >Machines That Conquered</a>
  </div>

  <nav class="nav-links" aria-label="Main">
    {#each pages as page}
      <button
        type="button"
        class="nav-btn"
        class:active={$currentPage === page.id}
        aria-current={$currentPage === page.id ? 'page' : undefined}
        onclick={() => currentPage.set(page.id)}
      >
        <span class="nav-icon icon-{page.icon}" aria-hidden="true"></span>
        {page.label}
      </button>
    {/each}
  </nav>

  <div class="nav-right">
    <a href="https://samodrole.com" target="_blank" rel="noopener noreferrer">SamoDrole</a>
  </div>
</header>

{#if menuOpen}
  <div
    class="nav-overlay"
    role="dialog"
    aria-modal="true"
    aria-label="Navigation"
  >
    <button type="button" class="nav-overlay-close" aria-label="Close menu" onclick={() => (menuOpen = false)}>
      <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18"/><path d="M6 6l12 12"/></svg>
    </button>
    <div
      class="nav-overlay-backdrop"
      role="button"
      tabindex="0"
      aria-label="Close menu"
      onclick={() => (menuOpen = false)}
      onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); menuOpen = false; } }}
    ></div>
    <nav class="nav-overlay-links" aria-label="Main">
      {#each pages as page}
        <button
          type="button"
          class="nav-overlay-btn"
          class:active={$currentPage === page.id}
          onclick={() => goTo(page.id)}
        >
          <span class="nav-icon icon-{page.icon}" aria-hidden="true"></span>
          {page.label}
        </button>
      {/each}
    </nav>
  </div>
{/if}

<style>
  .sticky-nav {
    position: sticky;
    top: 0;
    z-index: 100;
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 1.5rem;
    padding: 0 1.5rem;
    background: var(--bg2-65);
    border-bottom: 1px solid var(--border);
    min-height: 42px;
    backdrop-filter: blur(4px);
  }

  .nav-left {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  .logo {
    font-family: var(--font-story-title);
    font-weight: 700;
    font-size: 0.9rem;
    letter-spacing: 0.08em;
    color: var(--muted);
    text-decoration: none;
  }

  .logo-sub {
    font-family: var(--font-mono);
    font-size: 0.55rem;
    color: var(--muted);
    letter-spacing: 0.2em;
    text-transform: uppercase;
  }

  .nav-links {
    display: flex;
    align-items: center;
    gap: 0.25rem;
  }

  .nav-btn {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    padding: 0.7rem 1rem;
    background: none;
    border: none;
    border-bottom: 2px solid transparent;
    color: var(--muted2);
    font-family: var(--font-mono);
    font-size: 0.65rem;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    cursor: pointer;
    transition: color 0.2s, border-color 0.2s;
    margin-bottom: -1px;
  }

  .nav-btn:hover {
    color: var(--text);
  }

  .nav-btn.active {
    color: var(--primary-light);
    border-bottom-color: var(--accent);
  }

  .nav-icon {
    display: inline-block;
    width: 14px;
    height: 14px;
    background-color: currentColor;
    -webkit-mask-size: contain;
    mask-size: contain;
    -webkit-mask-repeat: no-repeat;
    mask-repeat: no-repeat;
    -webkit-mask-position: center;
    mask-position: center;
    flex-shrink: 0;
    color: var(--muted);
  }

  .icon-moped     { -webkit-mask-image: url("https://cdn.jsdelivr.net/npm/@tabler/icons@3.31.0/icons/outline/moped.svg"); mask-image: url("https://cdn.jsdelivr.net/npm/@tabler/icons@3.31.0/icons/outline/moped.svg"); }
  .icon-affiliate { -webkit-mask-image: url("https://cdn.jsdelivr.net/npm/@tabler/icons@3.31.0/icons/outline/affiliate.svg"); mask-image: url("https://cdn.jsdelivr.net/npm/@tabler/icons@3.31.0/icons/outline/affiliate.svg"); }
  .icon-menu      { -webkit-mask-image: url("https://cdn.jsdelivr.net/npm/@tabler/icons@3.31.0/icons/outline/menu.svg"); mask-image: url("https://cdn.jsdelivr.net/npm/@tabler/icons@3.31.0/icons/outline/menu.svg"); }

  .nav-right {
    display: none;
    margin-left: auto;
    font-size: 0.52rem;
    color: var(--muted);
    letter-spacing: 0.15em;
  }

  .nav-right a {
    color: inherit;
    text-decoration: none;
  }

  .nav-right a:hover {
    text-decoration: underline;
  }

  .nav-hamburger {
    display: none;
    align-items: center;
    justify-content: center;
    padding: 0.5rem;
    background: none;
    border: none;
    color: var(--muted2);
    cursor: pointer;
  }
  .nav-hamburger:hover {
    color: var(--text);
  }
  .nav-hamburger .nav-icon {
    width: 22px;
    height: 22px;
  }

  .nav-overlay {
    position: fixed;
    inset: 0;
    z-index: 200;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .nav-overlay-backdrop {
    position: absolute;
    inset: 0;
    background: rgba(0, 0, 0, 0.85);
  }
  .nav-overlay-close {
    position: absolute;
    top: 1rem;
    right: 1rem;
    padding: 0.5rem;
    background: none;
    border: none;
    color: var(--muted2);
    cursor: pointer;
    z-index: 2;
  }
  .nav-overlay-close:hover {
    color: var(--text);
  }
  .nav-overlay-links {
    position: relative;
    z-index: 1;
    display: flex;
    flex-direction: column;
    gap: 1rem;
    align-items: center;
  }
  .nav-overlay-btn {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 1rem 2rem;
    min-height: 48px;
    background: transparent;
    border: 1px solid var(--border);
    color: var(--muted2);
    font-family: var(--font-mono);
    font-size: 1rem;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    cursor: pointer;
    transition: color 0.2s, border-color 0.2s;
  }
  .nav-overlay-btn:hover,
  .nav-overlay-btn.active {
    color: var(--primary-light);
    border-color: var(--accent);
  }
  .nav-overlay-btn .nav-icon {
    width: 20px;
    height: 20px;
  }

  @media (max-width: 768px) {
    .nav-hamburger {
      display: flex;
    }

    .nav-links {
      display: none;
    }

    .sticky-nav {
      gap: 0.75rem;
      padding: 0 1rem;
    }

    .logo {
      font-size: 0.8rem;
    }

    .nav-right {
      font-size: 0.6rem;
      margin-left: auto;
    }
  }
</style>

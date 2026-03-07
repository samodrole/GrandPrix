<script>
  import { currentPage } from '../stores/ui.js'

  const pages = [
    { id: 'story', label: 'Story', icon: 'layout-grid' },
    { id: 'dashboard', label: 'Dashboard', icon: 'affiliate' },
  ]
</script>

<header class="sticky-nav">
  <div class="nav-left">
    <a href="/" class="logo" onclick={(e) => { e.preventDefault(); currentPage.set('story'); }}>Machines That Conquered</a>
  </div>

  <nav class="nav-links">
    {#each pages as page}
      <button
        class="nav-btn"
        class:active={$currentPage === page.id}
        onclick={() => currentPage.set(page.id)}
      >
        <span class="nav-icon icon-{page.icon}"></span>
        {page.label}
      </button>
    {/each}
  </nav>

  <div class="nav-right">500cc / MOTOGP · 1949–2025 | <a href="https://samodrole.com" target="_blank" rel="noopener noreferrer">Created by SamoDrole.</a></div>
</header>

<style>
  .sticky-nav {
    position: sticky;
    top: 0;
    z-index: 100;
    display: flex;
    align-items: center;
    gap: 1.5rem;
    padding: 0 2rem;
    min-height: 3.25rem;
    background: var(--bg2-65);
    border-bottom: 1px solid var(--border);
  }

  .nav-left {
    display: flex;
    align-items: baseline;
    gap: 0.5rem;
  }

  .logo {
    font-family: var(--font-display);
    font-weight: 700;
    font-size: 1.2rem;
    letter-spacing: 0.08em;
    color: var(--text);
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
    padding: 0.5rem 1rem;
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
    color: var(--accent);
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
  }

  .icon-layout-grid { -webkit-mask-image: url("https://cdn.jsdelivr.net/npm/@tabler/icons@3.31.0/icons/outline/layout-grid.svg"); mask-image: url("https://cdn.jsdelivr.net/npm/@tabler/icons@3.31.0/icons/outline/layout-grid.svg"); }
  .icon-affiliate    { -webkit-mask-image: url("https://cdn.jsdelivr.net/npm/@tabler/icons@3.31.0/icons/outline/affiliate.svg"); mask-image: url("https://cdn.jsdelivr.net/npm/@tabler/icons@3.31.0/icons/outline/affiliate.svg"); }

  .nav-right {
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
</style>

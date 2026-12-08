<script>
  import { get } from 'svelte/store'
  import { currentPage, navMenuOpen } from '../stores/ui.js'
  import { backToStory } from '../urlState.js'

  const pages = [
    { id: 'story', label: 'Story' },
    { id: 'explorer', label: 'Explorer' },
  ]

  function closeMenu() {
    navMenuOpen.set(false)
  }

  function goTo(pageId) {
    closeMenu()
    // From the explorer, return to the reader's place in the story when there is one.
    if (pageId === 'story' && get(currentPage) === 'explorer') backToStory()
    else currentPage.set(pageId)
  }

  function handleBackdropKeydown(e) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      closeMenu()
    }
  }

  $effect(() => {
    if (!$navMenuOpen) return
    function onKeydown(e) {
      if (e.key === 'Escape') closeMenu()
    }
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKeydown)
    return () => {
      document.body.style.overflow = ''
      window.removeEventListener('keydown', onKeydown)
    }
  })
</script>

{#if $navMenuOpen}
  <div
    class="nav-overlay"
    role="dialog"
    aria-modal="true"
    aria-label="Navigation"
  >
    <button type="button" class="nav-overlay-close" aria-label="Close menu" onclick={closeMenu}>
      <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M18 6L6 18" />
        <path d="M6 6l12 12" />
      </svg>
    </button>
    <div
      class="nav-overlay-backdrop"
      role="button"
      tabindex="0"
      aria-label="Close menu"
      onclick={closeMenu}
      onkeydown={handleBackdropKeydown}
    ></div>
    <nav class="nav-overlay-links" aria-label="Main">
      {#each pages as page}
        <button
          type="button"
          class="nav-overlay-btn"
          class:active={$currentPage === page.id}
          onclick={() => goTo(page.id)}
        >
          {page.label}
        </button>
      {/each}
    </nav>
  </div>
{/if}

<style>
  .nav-overlay {
    position: fixed;
    inset: 0;
    z-index: 200;
    display: flex;
    padding-top: 10rem;
    align-items: start;
    justify-content: center;
  }
  .nav-overlay-backdrop {
    position: absolute;
    inset: 0;
    background: rgba(0, 0, 0, 0.9);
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
  .nav-overlay-links .nav-overlay-btn {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 1rem 2rem;
    min-height: 48px;
    background: transparent;
    border: none;
    color: var(--divider);
    font-family: var(--font-story-title);
    font-size: 2rem;
    letter-spacing: 0.12em;
    cursor: pointer;
    transition: color 0.2s;
  }
  .nav-overlay-links .nav-overlay-btn:hover {
    color: var(--primary-light);
  }
  .nav-overlay-links .nav-overlay-btn.active {
    color: var(--primary-light);
    text-decoration: underline;
  }
</style>

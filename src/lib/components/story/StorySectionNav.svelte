<script>
  /** @type {{ scrollContainer?: HTMLDivElement | null; activeIndex?: number }} */
  let { scrollContainer = null, activeIndex = 0 } = $props()

  const sections = [
    { id: 'hero', label: 'Intro', title: 'Machines That Conquered' },
    { id: 'story-1', label: 'Story 1', title: 'The Founding Wars' },
    { id: 'story-2', label: 'Story 2', title: 'The Long Reign' },
    { id: 'story-3', label: 'Story 3', title: 'The Japanese Century' },
    { id: 'story-4', label: 'Story 4', title: 'The New Game' },
    { id: 'story-5', label: 'Story 5', title: 'Your story' },
  ]

  let hoverIndex = $state(null)

  function goToSection(id) {
    if (!scrollContainer) return
    const el = scrollContainer.querySelector(`#${id}`)
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
</script>

<nav class="story-section-nav" aria-label="Story sections">
  <ul class="nav-list">
    {#each sections as section, i}
      <li>
        <button
          type="button"
          class="nav-item"
          class:is-selected={activeIndex === i}
          class:hovered={hoverIndex === i}
          aria-label={section.title}
          aria-current={activeIndex === i ? 'true' : undefined}
          onclick={() => goToSection(section.id)}
          onmouseenter={() => (hoverIndex = i)}
          onmouseleave={() => (hoverIndex = null)}
        >
          <span class="cd-dot"></span>
          <span class="cd-label">{section.title}</span>
        </button>
      </li>
    {/each}
  </ul>
</nav>

<style>
  .story-section-nav {
    position: fixed;
    left: 1.5rem;
    top: 50%;
    bottom: auto;
    transform: translateY(-50%);
    z-index: 50;
  }

  .nav-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
  }

  .nav-item {
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: 0;
    padding: 0;
    background: none;
    border: none;
    cursor: pointer;
    font: inherit;
    padding: 5px 0 5px 0;
  }

  .nav-item span {
    display: inline-block;
    transition: transform 0.2s ease, opacity 0.2s ease;
    transform: scale(0.6);
    transform-origin: 0% 50%;
  }

  .nav-item .cd-dot {
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: transparent;
    border: 2px solid var(--text);
    transform-origin: 50% 50%;
    transition: background 0.2s ease, transform 0.2s ease;
  }

  .nav-item .cd-label {
    margin-left: 0.75rem;
    white-space: nowrap;
    font-family: var(--font-mono);
    font-size: 0.7rem;
    letter-spacing: 0.06em;
    color: var(--text2);
    opacity: 0;
    pointer-events: none;
  }

  /* Active section: always show label and highlight dot */
  .nav-item.is-selected .cd-dot {
    background: var(--text);
    transform: scale(1);
  }

  .nav-item.is-selected .cd-label {
    opacity: 0;
  }

  .nav-item.is-selected span {
    transform: scale(1);
  }

  .nav-item:hover span,
  .nav-item.hovered span {
    transform: scale(1);
  }

  .nav-item:hover .cd-label,
  .nav-item.hovered .cd-label {
    opacity: 1;
  }

  .nav-item:hover .cd-dot,
  .nav-item.hovered .cd-dot {
    background: var(--text2);
  }

  @media (max-width: 768px) {
    .story-section-nav {
      left: 0.75rem;
    }

    .nav-item .cd-dot {
      width: 12px;
      height: 12px;
    }

    .nav-item .cd-label {
      font-size: 0.65rem;
      margin-left: 0.5rem;
    }
  }

  @media (max-width: 480px) {
    .story-section-nav {
      left: 0.5rem;
    }

    .nav-item .cd-label {
      display: none;
    }

    .nav-item .cd-dot {
      width: 10px;
      height: 10px;
    }
  }
</style>

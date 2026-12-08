<script>
  /**
   * Share row for the story's footer: one button per network, a copy-link button, and the
   * browser's own share sheet where it has one. Shares the story's front page.
   */
  import { shareLinks, canNativeShare } from '../../shareLinks.js'

  const url = typeof window !== 'undefined' ? new URL(import.meta.env.BASE_URL, window.location.origin).href : ''
  const share = {
    title: 'Machines That Conquered',
    text: 'Machines That Conquered: 78 seasons of Grand Prix motorcycle racing, told through the machines that won them.',
    url,
    tags: ['MotoGP', 'GrandPrix', 'MotorcycleRacing', 'DataViz'],
  }
  const links = shareLinks(share)

  let copied = $state(false)
  let copyTimer = null
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url)
      copied = true
      clearTimeout(copyTimer)
      copyTimer = setTimeout(() => (copied = false), 1800)
    } catch {
      copied = false
    }
  }

  async function nativeShare() {
    try {
      await navigator.share({ title: share.title, text: share.text, url })
    } catch {
      /* dismissed */
    }
  }
</script>

<section class="story-share" aria-labelledby="story-share-title">
  <h3 id="story-share-title" class="story-share-title">Share the story</h3>
  <p class="story-share-lede">Know someone who would enjoy 78 seasons of Grand Prix racing? Send it their way.</p>
  <div class="story-share-buttons">
    {#if canNativeShare}
      <button type="button" class="story-share-btn primary" onclick={nativeShare}>Share…</button>
    {/if}
    {#each links as s (s.id)}
      <a class="story-share-btn" href={s.href} target="_blank" rel="noopener noreferrer" aria-label="Share on {s.label}">{s.label}</a>
    {/each}
    <button type="button" class="story-share-btn" onclick={copyLink} aria-live="polite">{copied ? 'Link copied' : 'Copy link'}</button>
  </div>
</section>

<style>
  .story-share {
    margin: 0 0 2.5rem;
    padding-bottom: 2.25rem;
    border-bottom: 1px solid var(--border);
  }
  .story-share-title {
    font-family: var(--font-mono);
    font-size: 0.7rem;
    font-weight: 400;
    letter-spacing: 0.15em;
    text-transform: uppercase;
    color: var(--muted);
    margin: 0 0 0.75rem;
  }
  .story-share-lede {
    margin: 0 0 1rem;
    font-size: 0.85rem;
    line-height: 1.6;
    color: var(--text2, var(--text));
  }
  .story-share-buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
  .story-share-btn {
    display: inline-flex;
    align-items: center;
    padding: 0.5rem 0.85rem;
    font-family: var(--font-mono);
    font-size: 0.75rem;
    letter-spacing: 0.04em;
    color: var(--text);
    text-decoration: none;
    background: transparent;
    border: 1px solid var(--border2);
    border-radius: 6px;
    cursor: pointer;
    transition: border-color 0.15s ease, background 0.15s ease;
  }
  .story-share-btn:hover {
    border-color: var(--text);
    background: rgba(255, 255, 255, 0.04);
  }
  .story-share-btn:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 3px;
  }
  .story-share-btn.primary {
    color: var(--bg);
    background: var(--text);
    border-color: var(--text);
  }
  .story-share-btn.primary:hover { background: var(--text2, var(--text)); }
</style>

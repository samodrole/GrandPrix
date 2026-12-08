<script>
  /**
   * Inline link from the story into the explorer. A real <a href>, so copy-link and
   * open-in-new-tab work; a plain click switches views in place (and Back returns here).
   * (The constructor is passed as constructorId: a prop named "constructor" would pick up
   * Object.prototype.constructor when left out.)
   * @type {{ from?: number, to?: number, constructorId?: string | null, focus?: string | null, preset?: string | null, title?: string, class?: string, children?: import('svelte').Snippet }}
   */
  import { explorerHref, openExplorer } from '../../urlState.js'

  let { from, to, constructorId = null, focus = null, preset = null, title, class: className = '', children } = $props()

  const view = $derived({ from, to, constructor: constructorId ?? null, focus: focus ?? null, preset: preset ?? null })
  const href = $derived(explorerHref(view))

  function onclick(e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    openExplorer(view)
  }
</script>

<a {href} {title} class="explorer-link {className}" {onclick}>{@render children?.()}</a>

<style>
  .explorer-link {
    color: inherit;
    text-decoration: underline;
    text-decoration-color: var(--accent);
    text-decoration-thickness: 1px;
    text-underline-offset: 0.18em;
    transition: color 0.15s, text-decoration-color 0.15s;
  }
  .explorer-link:hover,
  .explorer-link:focus-visible {
    color: var(--accent);
  }
</style>

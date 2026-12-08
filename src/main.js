// Self-hosted fonts (only the subsets a page uses are downloaded; index.html preloads the first screen's).
import '@fontsource/dm-serif-display/400.css'
import '@fontsource/space-mono/400.css'
import '@fontsource/space-mono/700.css'
import '@fontsource/inter/400.css'
import '@fontsource/inter/500.css'
import '@fontsource/inter/600.css'
import { mount } from 'svelte'
import { get } from 'svelte/store'
import App from './App.svelte'
import { initUrlState } from './lib/urlState.js'
import { currentPage } from './lib/stores/ui.js'
import { loadPage } from './lib/pages.js'

function hideLoader() {
  const loader = document.getElementById('app-loader')
  const bar = document.getElementById('app-loader-bar')
  const percentEl = document.getElementById('app-loader-percent')
  if (bar) bar.style.width = '100%'
  if (percentEl) percentEl.textContent = '100%'
  if (loader) {
    const remove = () => {
      loader.classList.add('hidden')
      loader.addEventListener('transitionend', () => loader.remove(), { once: true })
    }
    requestAnimationFrame(() => setTimeout(remove, 180))
  }
}

/** Load the page not on screen once the reader starts interacting, so switching is instant. */
function preloadOtherPageOnInteraction() {
  const events = ['pointerdown', 'keydown', 'wheel', 'touchstart']
  const preload = () => {
    for (const e of events) removeEventListener(e, preload, true)
    loadPage(get(currentPage) === 'explorer' ? 'story' : 'explorer').catch(() => {})
  }
  for (const e of events) addEventListener(e, preload, { capture: true, passive: true })
}

/**
 * Chapter links (#story-1 … #story-5, used by the chapter share pages) open the story at that
 * chapter. The story's charts settle over a few frames, so the position is re-applied briefly.
 */
function scrollToChapterFromHash() {
  const id = decodeURIComponent(window.location.hash.slice(1))
  if (!/^story-\d$/.test(id) || get(currentPage) !== 'story') return
  if (history.state?.storyScroll || history.state?.windowScroll) return
  let frames = 0
  const step = () => {
    document.getElementById(id)?.scrollIntoView({ block: 'start' })
    if (++frames < 20) requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
}

function start(target) {
  // The static summary in #app is for crawlers and readers without JavaScript; the app replaces it.
  target.replaceChildren()
  mount(App, { target })
  hideLoader()
  preloadOtherPageOnInteraction()
  scrollToChapterFromHash()
  if (window.location.hash === '#main-content') {
    requestAnimationFrame(() => {
      const main = document.getElementById('main-content')
      if (main) {
        main.focus({ preventScroll: false })
        main.scrollIntoView({ behavior: 'instant', block: 'start' })
      }
    })
  }
}

const target = document.getElementById('app')
if (!target) {
  console.error('Mount target #app not found')
  hideLoader()
} else {
  try {
    initUrlState()
  } catch (err) {
    console.error('URL state init failed', err)
  }
  // Mount once the first page's code is here, so the loader gives way to a finished page.
  loadPage(get(currentPage))
    .catch((err) => console.error('Page load failed', err))
    .then(() => {
      try {
        start(target)
      } catch (err) {
        console.error('App mount failed', err)
        hideLoader()
      }
    })
}

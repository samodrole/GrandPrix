import { mount } from 'svelte'
import App from './App.svelte'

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

const target = document.getElementById('app')
if (!target) {
  console.error('Mount target #app not found')
  hideLoader()
} else {
  try {
    mount(App, { target })
    hideLoader()
    if (window.location.hash === '#main-content') {
      requestAnimationFrame(() => {
        const main = document.getElementById('main-content')
        if (main) {
          main.focus({ preventScroll: false })
          main.scrollIntoView({ behavior: 'instant', block: 'start' })
        }
      })
    }
  } catch (err) {
    console.error('App mount failed', err)
    hideLoader()
  }
}

/**
 * The story and the explorer load as separate chunks, so opening one does not wait for the
 * other's code. Each loads once; a failed load is forgotten so the next visit can retry.
 */
const loaders = {
  story: () => import('./components/story/TorchPassesStory.svelte'),
  explorer: () => import('./components/NetworkGraph.svelte'),
}

const cache = new Map()

/** @param {string} name @returns {Promise<{ name: 'story' | 'explorer', Component: any }>} */
export function loadPage(name) {
  const key = name === 'explorer' ? 'explorer' : 'story'
  if (!cache.has(key)) {
    const p = loaders[key]().then(
      (m) => ({ name: key, Component: m.default }),
      (err) => {
        cache.delete(key)
        throw err
      }
    )
    cache.set(key, p)
  }
  return cache.get(key)
}

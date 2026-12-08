import { readdirSync } from 'node:fs'
import { defineConfig } from 'vite'
import { svelte } from '@sveltejs/vite-plugin-svelte'

// Deployed at samodrole.com/projects/machines-that-conquered/ — assets must use this base
const BASE = '/projects/machines-that-conquered/'

/**
 * The story's opening photo is picked at random from these folders (see storyImages.js).
 * Picking it in an inline script lets the browser start downloading it with the HTML,
 * instead of after the app's JavaScript has run; the story reads window.__heroImage. Share pages
 * (constructor/…, rider/…) open the explorer or a chapter, so they skip it.
 */
function heroImagePreload(folders) {
  return {
    name: 'hero-image-preload',
    transformIndexHtml() {
      const pool = folders.flatMap((dir) =>
        readdirSync(new URL(`./public/${dir}/`, import.meta.url))
          .filter((f) => f.endsWith('.webp'))
          .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
          .map((f) => `${BASE}${dir}/${f}`)
      )
      const script = `(function(){var b=${JSON.stringify(BASE)};if(location.pathname!==b&&location.pathname!==b+'index.html')return;if(/(?:^|[?&])view=explorer(?:&|$)/.test(location.search))return;var p=${JSON.stringify(pool)};var s=p[Math.floor(Math.random()*p.length)];window.__heroImage=s;var l=document.createElement('link');l.rel='preload';l.as='image';l.href=encodeURI(s);l.fetchPriority='high';document.head.appendChild(l)})()`
      return [{ tag: 'script', children: script, injectTo: 'head' }]
    },
  }
}

/** Preload the self-hosted fonts the first screen needs, by their hashed build names. */
function preloadFonts(names) {
  return {
    name: 'preload-fonts',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(_html, ctx) {
        return Object.keys(ctx.bundle ?? {})
          .filter((f) => f.endsWith('.woff2') && names.some((n) => f.includes(`/${n}-`)))
          .map((f) => ({
            tag: 'link',
            attrs: { rel: 'preload', as: 'font', type: 'font/woff2', href: BASE + f, crossorigin: '' },
            injectTo: 'head',
          }))
      },
    },
  }
}

/**
 * The story and the explorer are chunks of their own, fetched only once the main script has run.
 * An inline script starts fetching the opening page's chunks (and their styles) with the HTML,
 * picking by the URL as the app does: ?view=explorer opens the explorer, anything else the story.
 */
function preloadOpeningPage(pages) {
  return {
    name: 'preload-opening-page',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(_html, ctx) {
        const chunks = Object.values(ctx.bundle ?? {}).filter((c) => c.type === 'chunk')
        const entry = chunks.find((c) => c.isEntry)
        const byName = new Map(chunks.map((c) => [c.fileName, c]))
        const skip = new Set([entry?.fileName, ...(entry?.imports ?? [])])
        const filesFor = (suffix) => {
          const root = chunks.find((c) => c.facadeModuleId?.endsWith(suffix))
          if (!root) return []
          const files = new Set()
          const walk = (c) => {
            if (!c || skip.has(c.fileName) || files.has(c.fileName)) return
            files.add(c.fileName)
            for (const css of c.viteMetadata?.importedCss ?? []) files.add(css)
            for (const f of c.imports) walk(byName.get(f))
          }
          walk(root)
          return [...files].map((f) => BASE + f)
        }
        const lists = { explorer: filesFor(pages.explorer), story: filesFor(pages.story) }
        const script = `(function(){var p=${JSON.stringify(lists)};var l=/(?:^|[?&])view=explorer(?:&|$)/.test(location.search)?p.explorer:p.story;for(var i=0;i<l.length;i++){var k=document.createElement('link');if(/\\.css$/.test(l[i])){k.rel='preload';k.as='style'}else k.rel='modulepreload';k.href=l[i];document.head.appendChild(k)}})()`
        return [{ tag: 'script', children: script, injectTo: 'head' }]
      },
    },
  }
}

export default defineConfig({
  base: BASE,
  plugins: [
    svelte(),
    heroImagePreload(['story 1', 'story 2']),
    preloadFonts(['dm-serif-display-latin-400-normal', 'space-mono-latin-400-normal']),
    preloadOpeningPage({ explorer: '/NetworkGraph.svelte', story: '/TorchPassesStory.svelte' }),
  ],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/d3-') || id.includes('node_modules/d3/')) return 'd3'
          if (id.includes('node_modules/textures')) return 'textures'
        },
        chunkFileNames: 'assets/[name]-[hash].js',
      },
    },
    chunkSizeWarningLimit: 600,
    // Source maps for the browser's developer tools (and Lighthouse's "missing source maps").
    sourcemap: true,
  },
})

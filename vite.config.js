import { defineConfig } from 'vite'
import { svelte } from '@sveltejs/vite-plugin-svelte'

export default defineConfig({
  // Deployed at samodrole.com/projects/machines-that-conquered/ — assets must use this base
  base: '/projects/machines-that-conquered/',
  plugins: [svelte()],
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
  },
})

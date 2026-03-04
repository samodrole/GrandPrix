<script>
  import './app.css'
  import { currentPage, yearMin, yearMax } from './lib/stores/ui.js'
  import { MIN_YEAR, CURRENT_YEAR } from './data/index.js'
  import AppNav from './lib/components/AppNav.svelte'
  import Tooltip from './lib/components/Tooltip.svelte'
  import NetworkGraph from './lib/components/NetworkGraph.svelte'
  import TorchPassesStory from './lib/components/story/TorchPassesStory.svelte'

  $effect(() => {
    if ($yearMin === null) yearMin.set(MIN_YEAR)
    if ($yearMax === null) yearMax.set(CURRENT_YEAR)
  })
</script>

<div class="app-root">
  <AppNav />

  <main class="main" class:story={$currentPage === 'story'} class:dashboard={$currentPage === 'dashboard'}>
    {#if $currentPage === 'story'}
      <div class="story-page">
        <TorchPassesStory />
      </div>
    {:else}
      <NetworkGraph maximizeChart={true} />
    {/if}
  </main>

  <Tooltip />
</div>

<style>
  .app-root {
    display: flex;
    flex-direction: column;
    min-height: 100vh;
  }

  .main {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    overflow: auto;
  }

  .main.story {
    padding: 0;
  }

  .main.dashboard {
    padding: 0;
  }

  .story-page {
    flex: 1;
    display: flex;
    flex-direction: column;
    padding: 1.5rem 2.5rem 6rem;
    overflow-y: auto;
  }
</style>

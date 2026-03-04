<script>
  let { moduleId = '01', title = '', subtitle = '', children } = $props()
</script>

<div class="ch">
  <div>
    <div class="ch-title-pre">// MODULE_{moduleId}</div>
    <div class="ch-title">{title}</div>
    {#if subtitle}
      <div class="ch-sub">{subtitle}</div>
    {/if}
  </div>
  {#if children}
    {@render children()}
  {/if}
</div>

<style>
  .ch {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    margin-bottom: 1.5rem;
    padding-bottom: 0.8rem;
    border-bottom: 1px solid var(--border);
    position: relative;
  }

  .ch::after {
    content: '';
    position: absolute;
    bottom: -1px;
    left: 0;
    width: 60px;
    height: 1px;
    background: var(--accent);
  }

  .ch-title-pre {
    font-size: 0.65rem;
    color: var(--accent);
    font-family: var(--font-mono);
    letter-spacing: 0.2em;
    text-transform: uppercase;
    margin-bottom: 0.3rem;
  }

  .ch-title {
    font-family: var(--font-display);
    font-weight: 600;
    font-size: 1.1rem;
    letter-spacing: 0.15em;
    text-transform: uppercase;
    color: var(--text);
  }

  .ch-sub {
    font-size: 0.6rem;
    color: var(--muted2);
    letter-spacing: 0.1em;
    text-transform: uppercase;
    margin-top: 0.25rem;
  }
</style>

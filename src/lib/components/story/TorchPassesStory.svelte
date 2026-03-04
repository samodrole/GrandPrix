<script>
  import Ch1BritishBar from './Ch1BritishBar.svelte'
  import Ch2ItalianWarsBar from './Ch2ItalianWarsBar.svelte'
  import Ch3MVHondaArea from './Ch3MVHondaArea.svelte'
  import Ch4StackedArea from './Ch4StackedArea.svelte'
  import Ch5MotoGPBar from './Ch5MotoGPBar.svelte'
</script>

<div class="torch-passes">
  <header class="hero">
    <h1 class="hero-title">Machines That Conquered</h1>
    <p class="hero-subtitle">75 years of Grand Prix motorcycle racing told through the machines that won it.</p>
    <p class="hero-intro">
      The world championship began in 1949 with British machines on British circuits. What followed was the most dramatic series of power shifts in motorsport history — four distinct eras, each defined by a different nation's engineering ambition, each ending in sudden collapse.
    </p>
  </header>

  <article class="chapter" id="ch1">
    <h2 class="chapter-title">The British Moment <span class="chapter-range">1949–1952</span></h2>
    <p class="chapter-body">
      Norton and AJS built the machines that defined the first era. The Norton Manx was the benchmark — reliable, fast, rider-friendly. But the Italian factories were watching.
    </p>
    <div class="chapter-chart">
      <Ch1BritishBar />
    </div>
  </article>

  <article class="chapter" id="ch2">
    <h2 class="chapter-title">The Italian Wars <span class="chapter-range">1953–1957</span></h2>
    <p class="chapter-body">
      Gilera arrived with money, engineering talent and ambition. Geoff Duke switched from Norton to Gilera and won three consecutive titles. For five years Italy staged the greatest factory war the sport had ever seen — three major manufacturers, all Italian, all capable of winning. Then in a single off-season in 1957, Gilera, Mondial and Moto Guzzi all withdrew citing costs. The war ended not on track but in a boardroom.
    </p>
    <div class="chapter-chart">
      <Ch2ItalianWarsBar />
    </div>
  </article>

  <article class="chapter" id="ch3">
    <h2 class="chapter-title">MV Agusta Alone <span class="chapter-range">1958–1973</span></h2>
    <p class="chapter-body">
      With its rivals gone, MV Agusta inherited an empire. For sixteen years, the red machines from Cascina Costa won almost everything. The only real challenge came from Honda in 1965–67, but the Japanese factory withdrew in protest over new regulations, leaving MV Agusta once again unchallenged. It was the longest single-constructor dominance in the history of any major motorsport championship.
    </p>
    <div class="chapter-chart">
      <Ch3MVHondaArea />
    </div>
  </article>

  <article class="chapter" id="ch4">
    <h2 class="chapter-title">The Two-Stroke Tsunami <span class="chapter-range">1974–1990</span></h2>
    <p class="chapter-body">
      The rule changes of 1969 gave the Japanese factories five years to perfect the two-stroke 500. When they returned, they didn't just compete with MV Agusta's four-strokes — they obliterated them. In 1974 Yamaha took the constructor title. In 1976 Suzuki. Honda returned in 1979. From that moment, no European constructor would win the premier class for nearly 30 years.
    </p>
    <div class="chapter-chart">
      <Ch4StackedArea />
    </div>
  </article>

  <article class="chapter" id="ch5">
    <h2 class="chapter-title">Ducati's Coup <span class="chapter-range">2002–present</span></h2>
    <p class="chapter-body">
      When the 500cc class became MotoGP in 2002, Honda and Yamaha adapted instantly. But in 2007, Casey Stoner and Ducati did the unthinkable — an Italian manufacturer won the premier class for the first time in 30 years. It wasn't just a race win. It was a reminder that the torch could still pass again.
    </p>
    <div class="chapter-chart">
      <Ch5MotoGPBar />
    </div>
  </article>

  <footer class="closing">
    <p class="closing-text">
      Four eras, four nations. The torch has passed before and it will pass again. What makes this championship unlike any other is that no dynasty ever ended gracefully — each one collapsed, suddenly, into something entirely new.
    </p>
  </footer>
</div>

<style>
  .torch-passes {
    max-width: 820px;
    margin: 0 auto;
    padding: 0 0 4rem;
  }

  .hero {
    margin-bottom: 3.5rem;
    padding-bottom: 2rem;
    border-bottom: 1px solid var(--border);
  }

  .hero-title {
    font-family: var(--font-display);
    font-size: clamp(1.75rem, 4vw, 2.25rem);
    font-weight: 700;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--text);
    margin-bottom: 0.5rem;
  }

  .hero-subtitle {
    font-size: 0.95rem;
    color: var(--accent);
    letter-spacing: 0.08em;
    margin-bottom: 1.25rem;
    font-family: var(--font-mono);
  }

  .hero-intro {
    font-size: 0.8rem;
    line-height: 1.65;
    color: var(--text2);
    font-family: var(--font-mono);
    max-width: 56ch;
  }

  .chapter {
    margin-bottom: 3rem;
  }

  .chapter-title {
    font-family: var(--font-display);
    font-size: 1.05rem;
    font-weight: 600;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--text);
    margin-bottom: 0.75rem;
  }

  .chapter-range {
    font-size: 0.7rem;
    font-weight: 400;
    color: var(--muted);
    letter-spacing: 0.15em;
    margin-left: 0.35em;
  }

  .chapter-body {
    font-size: 0.78rem;
    line-height: 1.7;
    color: var(--text2);
    font-family: var(--font-mono);
    max-width: 60ch;
    margin-bottom: 0;
  }

  .chapter-chart {
    margin-top: 1rem;
  }

  .closing {
    margin-top: 2.5rem;
    padding-top: 2rem;
    border-top: 1px solid var(--border);
  }

  .closing-text {
    font-size: 0.8rem;
    line-height: 1.65;
    color: var(--text2);
    font-family: var(--font-mono);
    max-width: 56ch;
    font-style: italic;
  }
</style>

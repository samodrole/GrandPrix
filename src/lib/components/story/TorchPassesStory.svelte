<script>
  import StorySectionNav from './StorySectionNav.svelte'
  import Story1WinsByNation1949_57 from './Story1WinsByNation1949_57.svelte'
  import Story1WinsPerConstructor1953_57 from './Story1WinsPerConstructor1953_57.svelte'
  import Story2MVvsOthers1958_67 from './Story2MVvsOthers1958_67.svelte'
  import Story2ConstructorWins1958_73 from './Story2ConstructorWins1958_73.svelte'
  import Story3FourVsTwoStroke1970_78 from './Story3FourVsTwoStroke1970_78.svelte'
  import Story3JapaneseWins1974_2001 from './Story3JapaneseWins1974_2001.svelte'
  import Story4MotoGPWins2002 from './Story4MotoGPWins2002.svelte'
  import Story4PointsShare2015 from './Story4PointsShare2015.svelte'
  import Story5NetworkChart from './Story5NetworkChart.svelte'
  import { heroImagePool, story1Images, story2Images, story3Images, story4Images } from '../../../data/storyImages.js'
  import { currentPage, navMenuOpen } from '../../stores/ui.js'

  const STORY_FULLSCREEN_ID = 'story-fullscreen-target'
  let isFullscreen = $state(false)

  function toggleStoryFullscreen() {
    const el = document.getElementById(STORY_FULLSCREEN_ID)
    if (!el) return
    const inFs = !!(document.fullscreenElement ?? document.webkitFullscreenElement)
    const reqFs = el.requestFullscreen ?? el.webkitRequestFullscreen
    const exitFs = document.exitFullscreen ?? document.webkitExitFullscreen
    if (inFs) {
      exitFs?.call(document)
    } else {
      reqFs?.call(el)
    }
  }

  $effect(() => {
    function onFullscreenChange() {
      isFullscreen = !!(document.fullscreenElement ?? document.webkitFullscreenElement)
    }
    document.addEventListener('fullscreenchange', onFullscreenChange)
    document.addEventListener('webkitfullscreenchange', onFullscreenChange)
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange)
      document.removeEventListener('webkitfullscreenchange', onFullscreenChange)
    }
  })

  /** @type {HTMLDivElement | null} */
  let scrollContainer = $state(null)

  /** Season shown in Story 5 network chart (set by child). */
  let story5Season = $state(undefined)

  const SECTION_IDS = ['hero', 'story-1', 'story-2', 'story-3', 'story-4', 'story-5']
  const PARALLAX_FACTOR = 0.4

  /** Fisher–Yates shuffle; returns new array */
  function shuffle(arr) {
    const out = [...arr]
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]]
    }
    return out
  }

  /**
   * Pick exactly 4 images from the folder's set (random selection).
   * If folder has >= 4 images: 4 random. If < 4: use all and repeat to fill 4 slots.
   */
  function pickFour(images) {
    if (images.length === 0) return []
    const shuffled = shuffle(images)
    if (shuffled.length >= 4) return shuffled.slice(0, 4)
    const out = []
    for (let i = 0; i < 4; i++) out.push(shuffled[i % shuffled.length])
    return out
  }

  /** Random hero image on init */
  const heroImage = heroImagePool[Math.floor(Math.random() * heroImagePool.length)]

  /** Four random images per section from that folder (fixed on init) */
  const story1Four = pickFour(story1Images)
  const story2Four = pickFour(story2Images)
  const story3Four = pickFour(story3Images)
  const story4Four = pickFour(story4Images)

  let parallaxOffsets = $state([0, 0, 0, 0, 0, 0])
  let activeSectionIndex = $state(0)

  // Parallax + active section: viewport-based so it works no matter which element scrolls
  $effect(() => {
    let rafId = 0
    let lastIdx = 0
    function tick() {
      const sectionEls = SECTION_IDS.map((id) => document.getElementById(id)).filter(Boolean)
      if (sectionEls.length === 0) {
        rafId = requestAnimationFrame(tick)
        return
      }
      const viewportCenterY = window.innerHeight / 2
      let bestIdx = 0
      let bestDist = Infinity
      const nextOffsets = []
      for (let i = 0; i < sectionEls.length; i++) {
        const rect = sectionEls[i].getBoundingClientRect()
        const sectionCenterY = rect.top + rect.height / 2
        const dist = Math.abs(viewportCenterY - sectionCenterY)
        if (dist < bestDist) {
          bestDist = dist
          bestIdx = i
        }
        // Parallax: section top relative to viewport; when section scrolls up, offset increases
        nextOffsets.push(-rect.top * PARALLAX_FACTOR)
      }
      parallaxOffsets = nextOffsets
      if (lastIdx !== bestIdx) {
        lastIdx = bestIdx
        activeSectionIndex = bestIdx
      }
      rafId = requestAnimationFrame(tick)
    }
    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  })
</script>

<div class="torch-passes">
  <div class="sticky-nav" class:fullscreen={isFullscreen}>
    {#if !isFullscreen}
      <div class="nav-left">
        <button
          type="button"
          class="nav-icon-btn"
          aria-label="Open menu"
          aria-expanded={$navMenuOpen}
          onclick={() => navMenuOpen.set(true)}
        >
          <span class="nav-icon icon-menu" aria-hidden="true"></span>
        </button>
      </div>
    {/if}
    <div class="nav-right">
      <button
        type="button"
        class="nav-icon-btn"
        aria-label={isFullscreen ? 'Exit full screen' : 'Full screen'}
        onclick={toggleStoryFullscreen}
      >
        <span
          class="nav-icon {isFullscreen ? 'icon-arrows-minimize' : 'icon-arrows-maximize'}"
          aria-hidden="true"
        ></span>
      </button>
    </div>
  </div>
  <StorySectionNav scrollContainer={scrollContainer} activeIndex={activeSectionIndex} />

  <div class="story-scroll" bind:this={scrollContainer}>
    <section id="hero" class="story-section" aria-label="Introduction">
      <div
        class="section-bg"
        style="background-image: url('{heroImage}'); transform: translateY({parallaxOffsets[0]}px);"
        aria-hidden="true"
      ></div>
      <div class="section-content hero-content">
        <h1 class="hero-title">Machines That Conquered</h1>
        <p class="hero-subtitle">Seventy-eight seasons of Grand Prix motorcycle racing, told through the machines that won them.</p>
      </div>
    </section>

    <section id="story-1" class="story-section">
      <div class="section-content">
        <div class="story-float-imgs" aria-hidden="true">
          <img class="story-float-img pos-tl" src={story1Four[0]} alt="" style="transform: translateY({parallaxOffsets[1] * 0.25}px);" />
          <img class="story-float-img pos-mr" src={story1Four[1]} alt="" style="transform: translateY({parallaxOffsets[1] * 0.55}px);" />
          <img class="story-float-img pos-bl" src={story1Four[2]} alt="" style="transform: translateY({parallaxOffsets[1] * 0.75}px);" />
          <img class="story-float-img pos-ml" src={story1Four[3]} alt="" style="transform: translateY({parallaxOffsets[1] * 0.45}px);" />
        </div>
        <header class="chapter-header">
          <span class="chapter-range">Chapter I</span>
          <h2 class="chapter-title">The Founding Wars</h2>
          <span class="chapter-range">1949–1957</span>
        </header>
        <p class="chapter-body">
          The world championship began not with a fanfare but with a footnote. Six races in 1949, two of them on home roads for the British (the Isle of Man TT and the Ulster Grand Prix), and British machines won four of the six. Norton and AJS were the benchmark — reliable, fast, built by men who had spent the war years making engines for a different purpose. Nobody called it a golden age at the time. It was simply what motorcycle racing looked like.</p>
        <p class="chapter-body">Then the Italians entered the scene.</p>
        <p class="chapter-body">
          Gilera had been racing before the war. MV Agusta had money and ambition in equal measure. Moto Guzzi had engineers who thought about aerodynamics before the word was fashionable in motorsport. By 1952 the Italian factories were not just competitive — they were reorganising the sport around their resources. Norton won its last constructors' title in 1951. No British machine has won one since.</p>
        <figure id="chart-story1-nation" class="chapter-chart">
          <figcaption class="chart-caption" id="chart-story1-nation-caption">Constructor wins by nation, 1949–1957</figcaption>
          <Story1WinsByNation1949_57 chartAriaLabelledby="chart-story1-nation-caption" />
        </figure>
        <p class="chapter-body">
          What followed was the most concentrated factory war in Grand Prix history. From 1952 to 1957 every premier-class title went to Gilera or MV Agusta. Geoff Duke, the sport's first true superstar, left Norton for Gilera and won three consecutive riders' championships. Moto Guzzi sent their machines to a wind tunnel. MV Agusta hired engineers away from the aircraft industry.</p>
        <p class="chapter-body">The racing was extraordinary. The spending was not sustainable.</p>
        <p class="chapter-body">
          In the winter of 1957, Gilera and Moto Guzzi, with Mondial from the smaller classes, announced simultaneous withdrawal from Grand Prix racing. The stated reason was cost. The real reason was that three proud Italian manufacturers had looked at each other and realised that none of them could afford to lose — and none of them could afford to keep winning at this rate.</p>
        <p class="chapter-body">
          The war ended not on a racetrack but in a boardroom. The constructors championship had existed for nine seasons. Already it had produced its first crisis: what happens when the machines that define an era simply choose to leave.</p>
        <figure id="chart-story1-constructor" class="chapter-chart">
          <figcaption class="chart-caption" id="chart-story1-constructor-caption">Wins per constructor, 1953–1957 season-by-season</figcaption>
          <Story1WinsPerConstructor1953_57 chartAriaLabelledby="chart-story1-constructor-caption" />
        </figure>
        <p class="chapter-body">
          MV Agusta stayed. One Italian manufacturer had calculated that withdrawal was the wrong move — or perhaps that the prize of being the last one standing was worth the cost of remaining. That calculation would define the next sixteen years.</p>
      </div>
    </section>

    <section id="story-2" class="story-section">
      <div class="section-content">
        <div class="story-float-imgs" aria-hidden="true">
          <img class="story-float-img pos-tl" src={story2Four[0]} alt="" style="transform: translateY({parallaxOffsets[2] * 0.25}px);" />
          <img class="story-float-img pos-mr" src={story2Four[1]} alt="" style="transform: translateY({parallaxOffsets[2] * 0.50}px);" />
          <img class="story-float-img pos-bl" src={story2Four[2]} alt="" style="transform: translateY({parallaxOffsets[2] * 0.70}px);" />
          <img class="story-float-img pos-ml" src={story2Four[3]} alt="" style="transform: translateY({parallaxOffsets[2] * 0.45}px);" />
        </div>
        <header class="chapter-header">
          <span class="chapter-range">Chapter II</span>
          <h2 class="chapter-title">The Long Reign</h2>
          <span class="chapter-range">1958–1973</span>
        </header>
        <p class="chapter-body">
          When your rivals quit, you don't win the championship. You inherit it.</p>
        <p class="chapter-body">
          MV Agusta in 1958 did not beat anyone to the constructor title. Gilera was gone. Moto Guzzi was gone. Mondial was gone. The red machines from Cascina Costa simply showed up, and the title was theirs. For the next four years, the same story repeated itself. MV Agusta won not because they were necessarily the fastest but because nobody capable of challenging them had bothered to enter.</p>
        <p class="chapter-body">This is the context that makes what happened in 1961 so significant.</p>
        <p class="chapter-body">
          Honda arrived from Japan with a completely different philosophy of motorcycle engineering. Where European engineers trusted experience, Honda trusted calculation. It came to the Isle of Man TT in 1959 and was winning world titles in the smaller classes by 1961, later with engines of five and six cylinders. When it moved up to the 500cc class in 1966, its four-cylinder RC181 won five of nine races and the constructors' title at the first attempt.</p>
        <figure id="chart-story2-mv" class="chapter-chart">
          <figcaption class="chart-caption" id="chart-story2-mv-caption">MV Agusta wins vs. all other constructors, 1958–1967</figcaption>
          <Story2MVvsOthers1958_67 chartAriaLabelledby="chart-story2-mv-caption" />
        </figure>
        <p class="chapter-body">
          MV Agusta's response was not to match Honda's technology — it was to find the best riders on earth and pay them whatever it took. Giacomo Agostini arrived in 1965. He was twenty-two years old and he was, by some distance, the fastest motorcycle racer alive. For the next eight years he and MV Agusta were effectively the same thing.</p>
        <p class="chapter-body">
          Honda fought back hard in 1966 and 1967. The racing was genuine — two engineering philosophies, two nations, two completely different ideas about what a Grand Prix motorcycle should be. Then Honda withdrew. The stated reason was new regulations restricting cylinder counts. The real reason, as with Gilera a decade earlier, was that the sport had once again become too expensive for a manufacturer whose primary business was selling road motorcycles.</p>
        <p class="chapter-body">MV Agusta was alone again.</p>
        <figure id="chart-story2-constructor" class="chapter-chart">
          <figcaption class="chart-caption" id="chart-story2-constructor-caption">Season-by-season constructor wins, 1958–1973</figcaption>
          <Story2ConstructorWins1958_73 chartAriaLabelledby="chart-story2-constructor-caption" />
        </figure>
        <p class="chapter-body">
          Agostini won seven consecutive 500cc riders' titles, 1966 to 1972, still the premier-class record. For a period stretching across nearly a decade, the outcome of the premier class world championship was not a question — it was an administrative procedure.</p>
        <p class="chapter-body">
          MV Agusta's reign — its riders won seventeen consecutive 500cc titles, 1958 to 1974 — ended not with a defeat but with an engineering revolution so complete that the machines MV Agusta had spent twenty years perfecting were rendered obsolete in a single season.</p>
        <p class="chapter-body">
          In 1973 MV Agusta won the constructors' title, with Phil Read as riders' champion. In 1974 Yamaha took it. MV had won fifteen of the previous sixteen; the one it lost went to Honda in 1966.</p>
      </div>
    </section>

    <section id="story-3" class="story-section">
      <div class="section-content">
        <div class="story-float-imgs" aria-hidden="true">
          <img class="story-float-img pos-tl" src={story3Four[0]} alt="" style="transform: translateY({parallaxOffsets[3] * 0.25}px);" />
          <img class="story-float-img pos-mr" src={story3Four[1]} alt="" style="transform: translateY({parallaxOffsets[3] * 0.57}px);" />
          <img class="story-float-img pos-bl" src={story3Four[2]} alt="" style="transform: translateY({parallaxOffsets[3] * 0.75}px);" />
          <img class="story-float-img pos-ml" src={story3Four[3]} alt="" style="transform: translateY({parallaxOffsets[3] * 0.42}px);" />
        </div>
        <header class="chapter-header">
          <span class="chapter-range">Chapter III</span>
          <h2 class="chapter-title">The Japanese Century</h2>
          <span class="chapter-range">1974–2001</span>
        </header>
        <p class="chapter-body">
          The rule that changed everything was almost invisible when it passed. In the late 1960s the FIM capped 500cc engines at four cylinders. Two-strokes had always been legal; now they were the simplest way to make power under the cap. A two-stroke won its first 500cc race in 1971. By 1974 one won the title.</p>
        <p class="chapter-body">
          The two-stroke engine is simpler, lighter and — when developed with sufficient industrial resources — more powerful than the four-stroke alternative. MV Agusta had spent twenty years perfecting the four-stroke Grand Prix motorcycle. Yamaha, Suzuki and Kawasaki had spent five years building something that made all that refinement irrelevant.</p>
        <figure id="chart-story3-stroke" class="chapter-chart">
          <figcaption class="chart-caption" id="chart-story3-stroke-caption">Four-stroke vs. two-stroke wins, 1970–1978</figcaption>
          <Story3FourVsTwoStroke1970_78 chartAriaLabelledby="chart-story3-stroke-caption" />
        </figure>
        <p class="chapter-body">
          Agostini himself saw what was coming before MV Agusta did. In 1974 he left — the greatest rider of his generation abandoning the greatest team of the previous generation to ride for Yamaha. A year later he was 500cc champion again, the first on a two-stroke. The metaphor was almost too neat.</p>
        <p class="chapter-body">
          What followed was not a dynasty but a war. Four Japanese factories, all capable of winning, all backed by industrial budgets that made the Italian manufacturers' spending of the 1950s look like a weekend hobby. Yamaha took the constructors' title in 1974 and 1975. Suzuki then won seven straight, 1976 to 1982, while Kenny Roberts won three riders' titles for Yamaha. Honda came back in 1979 with the NR500, a four-stroke that never won a Grand Prix. It switched to a two-stroke and won the title in 1983.</p>
        <figure id="chart-story3-japanese" class="chapter-chart">
          <figcaption class="chart-caption" id="chart-story3-japanese-caption">Constructor wins by manufacturer, 1974–2001</figcaption>
          <Story3JapaneseWins1974_2001 chartAriaLabelledby="chart-story3-japanese-caption" />
        </figure>
        <p class="chapter-body">
          What made this era different from MV Agusta's reign was competition. Factories still built runs — Suzuki won seven straight constructors' titles, Honda six in the late 1990s — but the riders' title changed manufacturer sixteen times in twenty-eight seasons. Riders moved between factories. The sport developed something it had never quite had during the long European era: genuine, sustained, technically sophisticated rivalry.</p>
        <p class="chapter-body">
          The 500cc two-stroke reached its peak in the mid-1990s — machines producing around 200 horsepower from a half-litre engine, requiring riders of physical courage and mechanical sensitivity in equal measure. They were violent, unstable and magnificent. They were also brutal to ride: a sliding rear tyre that suddenly gripped could throw a rider over the top of the bike.</p>
        <p class="chapter-body">
          In 2002, the class was retired. The 500cc Grand Prix motorcycle — the machine that had defined the premier class for over fifty years — was replaced. The Japanese manufacturers, who had spent three decades making them faster, now had to begin again.</p>
        <p class="chapter-body">
          The 500cc era ended with Honda holding the constructor title. They had won twelve of the final twenty-eight constructors' titles. Yamaha had won nine, Suzuki seven. No European manufacturer had won one.</p>
      </div>
    </section>

    <section id="story-4" class="story-section">
      <div class="section-content">
        <div class="story-float-imgs" aria-hidden="true">
          <img class="story-float-img pos-tl" src={story4Four[0]} alt="" style="transform: translateY({parallaxOffsets[4] * 0.25}px);" />
          <img class="story-float-img pos-mr" src={story4Four[1]} alt="" style="transform: translateY({parallaxOffsets[4] * 0.57}px);" />
          <img class="story-float-img pos-bl2" src={story4Four[2]} alt="" style="transform: translateY({parallaxOffsets[4] * 0.75}px);" />
          <img class="story-float-img pos-ml" src={story4Four[3]} alt="" style="transform: translateY({parallaxOffsets[4] * 0.42}px);" />
        </div>
        <header class="chapter-header">
          <span class="chapter-range">Chapter IV</span>
          <h2 class="chapter-title">The New Game</h2>
          <span class="chapter-range">2002–2026</span>
        </header>
        <p class="chapter-body">
          MotoGP was designed to fix a problem. The 500cc two-strokes had become too fast, too dangerous and too remote from the motorcycles that manufacturers actually sold. The new class required prototype four-strokes, closer to the road bikes manufacturers sold, so what they learned on track could reach the showroom.</p>
        <p class="chapter-body">
          Honda and Yamaha adapted instantly. They had industrial resources, development infrastructure and institutional memory stretching back to the 1960s. For the first five years of MotoGP, the title passed between Honda and Yamaha as if the class change had barely registered.</p>
        <p class="chapter-body">Then 2007 happened.</p>
        <figure id="chart-story4-motogp" class="chapter-chart">
          <figcaption class="chart-caption" id="chart-story4-motogp-caption">MotoGP constructor wins by year, 2002–2026</figcaption>
          <Story4MotoGPWins2002 chartAriaLabelledby="chart-story4-motogp-caption" />
        </figure>
        <p class="chapter-body">
          Casey Stoner was twenty-one years old and he rode the Ducati Desmosedici in a way that nobody else could or would. The machine was fast in a straight line and difficult everywhere else. Stoner made it look inevitable. He won ten races that season. An Italian manufacturer had won the premier class for the first time since MV Agusta in 1973.</p>
        <p class="chapter-body">
          It was not the beginning of an Italian dynasty. Stoner himself left for Honda in 2011, and won the title again. But it established something important: MotoGP was not a closed system. The four-stroke formula had reopened the constructor championship to anyone with the engineering ambition and budget to compete.</p>
        <p class="chapter-body">
          KTM joined MotoGP full-time in 2017 and won its first race in 2020. Aprilia, which had spent years as a midfield manufacturer, developed into a genuine title contender by 2022 — and in 2026 took its first premier-class constructors' title, ending six straight seasons of Ducati championships. Ducati built a machine so technically sophisticated that by 2023 they had effectively flooded the grid — with factory bikes, satellite bikes, and year-old machinery, all faster than most of their rivals' current equipment.</p>
        <figure id="chart-story4-points" class="chapter-chart">
          <figcaption class="chart-caption" id="chart-story4-points-caption">Constructor Wins Share, 2015–2026</figcaption>
          <Story4PointsShare2015 chartAriaLabelledby="chart-story4-points-caption" />
        </figure>
        <p class="chapter-body">
          Honda has not won a MotoGP constructor title since 2019. Yamaha last won in 2015. The manufacturers who defined fifty years of Grand Prix motorcycle racing are, at the time of writing, no longer the fastest machines on the grid.</p>
        <p class="chapter-body">
          Whether this is a temporary disruption or a permanent power shift is the question that makes the current era worth watching. The history of this championship suggests the answer. Every dynasty has looked permanent from inside. Every withdrawal, every technical revolution, every generational change in engineering philosophy has arrived without warning and rearranged everything.</p>
        <p class="chapter-body">The torch has passed before. It will pass again. The only question is when, and to whom.</p>
      </div>
    </section>
    <section id="story-5" class="story-section">
      <div
        class="section-bg section-bg-story5"
        style="background-image: url('{heroImage}');"
      ></div>
      <div class="section-content">
        <header class="chapter-header">
          <span class="chapter-range">Chapter V</span>
          <h2 class="chapter-title">Your story</h2>
          <span class="chapter-range">1949–2026</span>
        </header>
        <p class="chapter-body">
          Every story told so far was written from the outside. Championships counted, eras named, dynasties declared. But the numbers that produced those stories contain hundreds of other stories — smaller, stranger, more personal — that no single narrative can hold.</p>
        <p class="chapter-body">The explorer was built for those.</p>
        <p class="chapter-body">
          At its centre is a network. Every constructor that ever entered the premier class sits as a node. Every rider who ever raced for them connects outward like spokes. Seventy-eight seasons of machine and human relationships, rendered as geometry. Norton's node is the largest: 796 riders, most of them privateers. Honda's, for all its titles, has 206. AJS in 1953 is a single wheel of names most people have never heard. All of it is the same sport.</p>
        <figure id="chart-story5-network" class="chapter-chart">
          <figcaption class="chart-caption" id="chart-story5-network-caption">Interactive network of constructors and riders, Season {story5Season ?? '…'}</figcaption>
          <Story5NetworkChart bind:selectedSeason={story5Season} chartAriaLabelledby="chart-story5-network-caption" />
        </figure>
        <p class="chapter-body">
          The timeline at the bottom changes everything. Drag it. Watch the network breathe. Constructors appear and disappear. Rider clouds expand during factory wars and contract during lean seasons. The 1957 withdrawal looks like three nodes blinking out simultaneously. The 1974 two-stroke revolution looks like the entire left side of the graph dimming while the right side ignites.</p>
        <p class="chapter-body">
          What you are looking at is not a chart. It is a compression of seventy-eight seasons of ambition, engineering, money, and speed into a single scrollable surface.</p>
        <div class="border-box"></div>
        <p class="chapter-body">Some questions worth bringing to it:</p>
        <p class="chapter-body">
          <b>Which constructor fielded the most riders without ever winning a championship?</b><br/>
          <span class="chapter-body-subtext">The network will show you — and the answer might reframe what loyalty to a manufacturer actually means.</span>
        </p>
        <p class="chapter-body">
          <b>Which season had the widest spread of competitive constructors?</b><br/>
          <span class="chapter-body-subtext">Not the most dominant era — the most open one. The answer is not what the story of Japanese dominance would suggest.</span>
        </p>
        <p class="chapter-body">
          <b>Find the riders who crossed between rival factories.</b><br/>
          <span class="chapter-body-subtext">The lines between nodes don't show it directly, but the data does. Some of the sport's most interesting careers are written in those transitions.</span>
        </p>
        <div class="border-box"></div>
        <p class="chapter-body">
          The four stories before this one described what happened. The explorer is where you decide what it means.</p>
        <p class="chapter-cta">
          <button type="button" class="cta-btn" onclick={() => currentPage.set('explorer')}>Enter the explorer</button>
        </p>
      </div>
    </section>

    <footer id="story-footer" class="story-footer">
      <div class="footer-content">
        <h3 class="footer-heading">Sources</h3>
        <ul class="footer-sources">
          <li><a href="https://www.motogp.com" target="_blank" rel="noopener noreferrer">MotoGP.com</a> — official results and standings</li>
          <li><a href="https://en.wikipedia.org/wiki/Grand_Prix_motorcycle_racing" target="_blank" rel="noopener noreferrer">Wikipedia</a> — Grand Prix motorcycle racing history and season articles</li>
          <li>FIM 500cc / MotoGP World Championship records (1949–2026)</li>
        </ul>
        <p class="footer-credit">Created by <a href="https://samodrole.com" target="_blank" rel="noopener noreferrer">SamoDrole</a> / 2025</p>
        <p class="footer-credit footer-kofi">
          <a href="https://ko-fi.com/samodrole" target="_blank" rel="noopener noreferrer">Support the work — buy me a coffee</a>
        </p>
      </div>
    </footer>
  </div>
</div>

<style>
  .torch-passes {
    position: relative;
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;
  }

  .sticky-nav {
    position: fixed;
    top: 0;
    left: 0;
    right: 0; 
    z-index: 100;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 1rem;
    min-height: 42px;
  }

  .sticky-nav .nav-left {
    display: flex;
    align-items: center;
  }

  .sticky-nav .nav-right {
    display: flex;
    align-items: center;
  }

  .sticky-nav .nav-icon-btn {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0.5rem;
    background: none;
    border: none;
    color: var(--muted2);
    cursor: pointer;
    background-color: rgb(255 255 255 / 8%);
    border-radius: 4px;
    transition: background-color 0.2s, color 0.2s;
  }

  .sticky-nav .nav-icon-btn:hover {
    background-color: rgb(255 255 255 / 20%);
    color: var(--text);
  }

  .sticky-nav .nav-icon-btn .nav-icon {
    width: 16px;
    height: 16px;
  }

  .sticky-nav .nav-icon {
    display: inline-block;
    width: 16px;
    height: 16px;
    background-color: currentColor;
    -webkit-mask-size: contain;
    mask-size: contain;
    -webkit-mask-repeat: no-repeat;
    mask-repeat: no-repeat;
    -webkit-mask-position: center;
    mask-position: center;
    flex-shrink: 0;
    color: inherit;
  }

  .sticky-nav .icon-menu { -webkit-mask-image: url("https://cdn.jsdelivr.net/npm/@tabler/icons@3.31.0/icons/outline/menu.svg"); mask-image: url("https://cdn.jsdelivr.net/npm/@tabler/icons@3.31.0/icons/outline/menu.svg"); }
  .sticky-nav .icon-arrows-maximize { -webkit-mask-image: url("https://cdn.jsdelivr.net/npm/@tabler/icons@3.31.0/icons/outline/arrows-maximize.svg"); mask-image: url("https://cdn.jsdelivr.net/npm/@tabler/icons@3.31.0/icons/outline/arrows-maximize.svg"); }
  .sticky-nav .icon-arrows-minimize { -webkit-mask-image: url("https://cdn.jsdelivr.net/npm/@tabler/icons@3.31.0/icons/outline/arrows-minimize.svg"); mask-image: url("https://cdn.jsdelivr.net/npm/@tabler/icons@3.31.0/icons/outline/arrows-minimize.svg"); }

  .sticky-nav.fullscreen .nav-right {
    margin-left: auto;
  }

  .story-scroll {
    flex: 1;
    overflow-y: auto;
    overflow-x: hidden;
  }

  .story-section {
    position: relative;
    min-height: 100vh;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 4rem 2rem;
  }

  #hero {
    overflow: hidden;
  }

  @media (min-width: 900px) {
    .story-section {
      padding-left: 4rem;
    }
  }

  @media (max-width: 640px) {
    .story-section {
      padding: 3rem 1rem 3rem 1rem;
    }
  }

  .section-bg {
    position: absolute;
    inset: 0;
    z-index: 0;
    background-size: cover;
    background-position: center;
    will-change: transform;
    filter: grayscale();
  }

  .section-bg::after {
    content: '';
    position: absolute;
    inset: 0;
    background: linear-gradient(to bottom, rgba(0, 0, 0, 0.72) 0%, rgba(0, 0, 0, 0.88) 100%);
    pointer-events: none;
  }

  #story-5 .section-bg-story5 {
    opacity: 0.6;
  }
  #story-5 .section-bg-story5::after {
    background: linear-gradient(to top, rgba(5, 5, 5, 0.7) 0%, rgba(5, 5, 5, 1) 100%);
  }

  .story-float-imgs {
    position: absolute;
    inset: 0;
    z-index: -1;
    pointer-events: none;
  }

  .story-float-img {
    position: absolute;
    width: clamp(180px, 20vw, 420px);
    height: auto;
    min-height: 200px;
    max-height: 400px;
    object-fit: cover;
    opacity: 0.3;
    will-change: transform;
    filter: grayscale();
  }

  .story-float-img.pos-tl {
    top: 3%;
    right: 86%;
  }

  .story-float-img.pos-mr {
    top: 24%;
    left: 90%;
  }

  .story-float-img.pos-bl {
    top: 58%;
    right: 96%;
  }

  .story-float-img.pos-bl2 {
    top: 63%;
    right: 96%;
  }

  .story-float-img.pos-ml {
    top: 46%;
    left: 73%;
    box-shadow: -8px -8px 8px #000;
  }

  .section-content {
    position: relative;
    z-index: 1;
    max-width: 60ch;
    width: 100%;
    padding-top: 4rem;
    border-top: 1px solid rgba(61, 61, 66, 0.5);
  }
  #hero .section-content {
    max-width: 80ch;
  }
  #story-1 .section-content,
  #hero .section-content {
    border-top: none;
  }

  .border-box {
    border-top: 1px solid rgba(61, 61, 66, 0.5);
    height: 1px;
    margin: 2rem 0;
  }

  .hero-content {
    text-align: center;
  }

  .hero-title {
    font-family: var(--font-story-title);
    font-size: clamp(2.3rem, 7vw, 6rem);
    font-weight: 700;
    letter-spacing: 0.12em;
    color: var(--text);
    margin-bottom: 3rem;
    line-height: 95%;
  }

  .hero-subtitle {
    font-size: 1rem;
    color: var(--accent);
    letter-spacing: 0.08em;
    font-family: var(--font-mono);
    max-width: 60ch;
    margin: 0 auto;
  }

  .chapter-header {
    margin-bottom: 3rem;
  }

  .chapter-title {
    font-family: var(--font-story-title);
    font-size: 2.8rem;
    font-weight: 600;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--text);
    margin: 0.2rem 0 0.2rem;
  }

  .chapter-range {
    font-size: 0.7rem;
    font-weight: 400;
    color: var(--muted);
    letter-spacing: 0.15em;
  }

  .chapter-body {
    font-size: 0.85rem;
    line-height: 1.7;
    color: var(--text2);
    font-family: var(--font-mono);
    max-width: 60ch;
    margin-bottom: 1rem;
  }
  .chapter-body-subtext {
    color: var(--muted);
  }

  .chapter-chart {
    margin: 3rem 0;
    min-height: 200px;
    width: 100%;
    max-width: 60ch;
    overflow: hidden;
  }

  .chart-caption {
    font-size: 0.7rem;
    color: var(--muted);
    letter-spacing: 0.1em;
    text-transform: uppercase;
    margin-bottom: 0.5rem;
  }

  .chapter-cta {
    margin-top: 3rem;
    margin-bottom: 0;
  }

  @keyframes cta-btn-border-pulse {
    0%, 100% { border-color: var(--muted); }
    50% { border-color: color-mix(in srgb, var(--accent) 70%, var(--muted)); }
  }

  .cta-btn {
    font-family: var(--font-mono);
    font-size: 1rem;
    letter-spacing: 0.08em;
    color: var(--text);
    background: transparent;
    border: 2px solid var(--muted);
    border-radius: 6px;
    padding: 1rem 1.75rem;
    cursor: pointer;
    transition: background 0.2s ease, border-color 0.2s ease, color 0.2s ease;
    animation: cta-btn-border-pulse 2s ease-in-out infinite;
  }

  .cta-btn:hover {
    background: rgba(255, 255, 255, 0.1);
    border-color: var(--accent);
    color: var(--accent);
  }

  .cta-btn:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 3px;
  }

  .story-footer {
    padding: 4rem 2rem 3rem;
    border-top: 1px solid var(--border);
    background: var(--bg2);
  }

  @media (min-width: 900px) {
    .story-footer {
      padding-left: 4rem;
    }
  }

  @media (max-width: 640px) {
    .story-footer {
      padding: 3rem 1rem 2.5rem;
    }
  }

  .footer-content {
    max-width: 60ch;
    margin: 0 auto;
    color: var(--muted);
  }

  .footer-heading {
    font-family: var(--font-mono);
    font-size: 0.7rem;
    font-weight: 400;
    letter-spacing: 0.15em;
    text-transform: uppercase;
    margin-bottom: 1rem;
  }

  .footer-sources {
    list-style: none;
    padding: 0;
    margin: 0 0 2rem;
    font-size: 0.78rem;
    line-height: 1.8;
    font-family: var(--font-mono);
  }

  .footer-sources li {
    margin-bottom: 0.5rem;
  }

  .footer-sources a {
    color: var(--muted);
  }

  .footer-sources a:hover {
    text-decoration: underline;
  }

  .footer-credit {
    font-size: 0.75rem;
    color: var(--muted);
    letter-spacing: 0.08em;
    font-family: var(--font-mono);
    margin: 0 0 0.5rem;
  }

  .footer-kofi {
    margin-top: 0.25rem;
  }
</style>

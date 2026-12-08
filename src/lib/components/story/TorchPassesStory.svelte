<script>
  import Story1WinsByNation1949_57 from './Story1WinsByNation1949_57.svelte'
  import Story1WinsPerConstructor1953_57 from './Story1WinsPerConstructor1953_57.svelte'
  import Story2ConstructorWins1958_73 from './Story2ConstructorWins1958_73.svelte'
  import Story3FourVsTwoStroke1970_78 from './Story3FourVsTwoStroke1970_78.svelte'
  import Story3JapaneseWins1974_2001 from './Story3JapaneseWins1974_2001.svelte'
  import Story4MotoGPWins2002 from './Story4MotoGPWins2002.svelte'
  import Story4WinShareLines2015 from './Story4WinShareLines2015.svelte'
  import TitleRibbon from './TitleRibbon.svelte'
  import StoryChapterBar from './StoryChapterBar.svelte'
  import Story5NetworkChart from './Story5NetworkChart.svelte'
  import StoryQuestionPresets from './StoryQuestionPresets.svelte'
  import SeasonSnapshotPair from './SeasonSnapshotPair.svelte'
  import ExplorerLink from './ExplorerLink.svelte'
  import StoryShare from './StoryShare.svelte'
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

  /** Random hero image on init; index.html picks it early so it can be preloaded. */
  const heroImage =
    (typeof window !== 'undefined' && heroImagePool.includes(window.__heroImage) && window.__heroImage) ||
    heroImagePool[Math.floor(Math.random() * heroImagePool.length)]

  /** Four random images per section from that folder (fixed on init) */
  const story1Four = pickFour(story1Images)
  const story2Four = pickFour(story2Images)
  const story3Four = pickFour(story3Images)
  const story4Four = pickFour(story4Images)

  let parallaxOffsets = $state([0, 0, 0, 0, 0, 0])
  let activeSectionIndex = $state(0)

  // Parallax + active section: viewport-based so it works no matter which element scrolls.
  // Measured on scroll and resize (once per frame at most), not every frame: an always-on loop
  // kept the page busy, re-measuring every section, while nothing moved.
  $effect(() => {
    let rafId = 0
    let lastIdx = 0
    let lastOffsets = null
    function tick() {
      rafId = 0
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
      if (!lastOffsets || nextOffsets.some((v, i) => v !== lastOffsets[i])) {
        lastOffsets = nextOffsets
        parallaxOffsets = nextOffsets
      }
      if (lastIdx !== bestIdx) {
        lastIdx = bestIdx
        activeSectionIndex = bestIdx
      }
    }
    const schedule = () => {
      if (!rafId) rafId = requestAnimationFrame(tick)
    }
    // Scroll events don't bubble, but a capturing listener on the document hears every scroller.
    const opts = { capture: true, passive: true }
    document.addEventListener('scroll', schedule, opts)
    window.addEventListener('resize', schedule, { passive: true })
    // Sections also move when the page's height changes (images and fonts arriving).
    const ro = new ResizeObserver(schedule)
    ro.observe(document.body)
    schedule()
    return () => {
      cancelAnimationFrame(rafId)
      ro.disconnect()
      document.removeEventListener('scroll', schedule, opts)
      window.removeEventListener('resize', schedule)
    }
  })
</script>

<div class="torch-passes">
  <div class="sticky-nav" class:fullscreen={isFullscreen} class:banded={activeSectionIndex >= 1}>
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
    {#if activeSectionIndex >= 1}
      <div class="nav-ribbon">
        <StoryChapterBar {scrollContainer} activeId={SECTION_IDS[activeSectionIndex]} />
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
      <figure class="hero-ribbon" aria-label="Every constructors' champion, 1949–2026, by chapter">
        <TitleRibbon {scrollContainer} />
      </figure>
    </section>

    <section id="story-1" class="story-section">
      <div class="section-content">
        <div class="story-float-imgs" aria-hidden="true">
          <img loading="lazy" decoding="async" class="story-float-img pos-tl" src={story1Four[0]} alt="" style="transform: translateY({parallaxOffsets[1] * 0.25}px);" />
          <img loading="lazy" decoding="async" class="story-float-img pos-mr" src={story1Four[1]} alt="" style="transform: translateY({parallaxOffsets[1] * 0.55}px);" />
          <img loading="lazy" decoding="async" class="story-float-img pos-bl" src={story1Four[2]} alt="" style="transform: translateY({parallaxOffsets[1] * 0.75}px);" />
          <img loading="lazy" decoding="async" class="story-float-img pos-ml" src={story1Four[3]} alt="" style="transform: translateY({parallaxOffsets[1] * 0.45}px);" />
        </div>
        <p class="chapter-body">
          Winter, 1957. Gilera had just won its fifth premier-class constructors' title in six seasons. Then Gilera and Moto Guzzi, with Mondial from the smaller classes, announced together that they were leaving Grand Prix racing. The stated reason was cost. The real reason was that three proud Italian manufacturers had looked at each other and realised that none of them could afford to lose — and none of them could afford to keep winning at this rate.</p>
        <p class="chapter-body">
          That is how dynasties end in this sport: a factory walks away, or the rules change underneath it. And it is how the next one begins. A machine conquers when the best rider of the day crosses over to ride it. Both rules run through all seventy-eight seasons of this championship.</p>
        <div class="border-box"></div>
        <header class="chapter-header">
          <span class="chapter-range">Chapter I</span>
          <h2 class="chapter-title">The Founding Wars</h2>
          <span class="chapter-range">1949–1957</span>
        </header>
        <p class="chapter-body">
          Rewind to 1949. The world championship began as a footnote. Six races, two of them on home roads for the British (the Isle of Man TT and the Ulster Grand Prix), and British machines won four of the six. Norton and AJS were the benchmark — reliable, fast, built by men who had spent the war years making engines for a different purpose. Nobody called it a golden age at the time. It was simply what motorcycle racing looked like.</p>
        <p class="chapter-body">
          Then the Italians entered the scene.</p>
        <p class="chapter-body">
          Gilera had been racing before the war. MV Agusta had money and ambition in equal measure. Moto Guzzi had engineers who thought about aerodynamics before the word was fashionable in motorsport. By 1952 the Italian factories were reorganising the sport around their resources. Norton won its last constructors' title in 1951. No British machine has won one since.</p>
        <figure id="chart-story1-nation" class="chapter-chart">
          <figcaption class="chart-caption" id="chart-story1-nation-caption">Constructor wins by nation, 1949–1957</figcaption>
          <Story1WinsByNation1949_57 chartAriaLabelledby="chart-story1-nation-caption" />
        </figure>
        <p class="chapter-body">
          Norton's last stand was a frame. The Featherbed Manx was a single-cylinder bike with a low centre of gravity and a short wheelbase, and in 1951 Geoff Duke, the sport's first true superstar, rode it to the riders' title. Gilera had the opposite: a four-cylinder engine with more power than any British single. In 1953 <ExplorerLink focus="r_geoff_duke" title="Open the explorer on Geoff Duke">Duke</ExplorerLink> crossed to Gilera and won the next three riders' titles, 1953 to 1955. That settled the machine of the decade: the Gilera four, the most powerful engine on the grid with the best rider in the world on top of it.</p>
        <p class="chapter-body">
          From 1952 to 1957 every premier-class title went to Gilera or MV Agusta. Moto Guzzi sent their machines to a wind tunnel. MV Agusta hired engineers away from the aircraft industry. The racing was extraordinary. The spending was unsustainable.</p>
        <p class="chapter-body">
          It ended where this story began, in the winter of 1957. The constructors' championship had existed for nine seasons, and it had already produced its first crisis: what happens when the machines that define an era simply choose to leave.</p>
        <figure id="chart-story1-constructor" class="chapter-chart">
          <figcaption class="chart-caption" id="chart-story1-constructor-caption">Wins per constructor, 1953–1957 season-by-season</figcaption>
          <Story1WinsPerConstructor1953_57 chartAriaLabelledby="chart-story1-constructor-caption" />
        </figure>
        <p class="chapter-body">
          MV Agusta stayed. Perhaps it had calculated that the prize of being the last one standing was worth the cost of remaining. That calculation would define the next sixteen years.</p>
        <figure id="chart-story1-snapshot" class="chapter-chart">
          <figcaption class="chart-caption" id="chart-story1-snapshot-caption">Before and after the Italian exit: the 500cc grid in 1957 and 1958</figcaption>
          <SeasonSnapshotPair
            years={[1957, 1958]}
            preset="chapter-1"
            focus={['gilera', 'moto-guzzi', 'mv']}
            note="Gilera and Moto Guzzi field factory teams in 1957 and only privateer entries in 1958. MV Agusta stays a factory team and takes the 1958 title."
          />
        </figure>
      </div>
    </section>

    <section id="story-2" class="story-section">
      <div class="section-content">
        <div class="story-float-imgs" aria-hidden="true">
          <img loading="lazy" decoding="async" class="story-float-img pos-tl" src={story2Four[0]} alt="" style="transform: translateY({parallaxOffsets[2] * 0.25}px);" />
          <img loading="lazy" decoding="async" class="story-float-img pos-mr" src={story2Four[1]} alt="" style="transform: translateY({parallaxOffsets[2] * 0.50}px);" />
          <img loading="lazy" decoding="async" class="story-float-img pos-bl" src={story2Four[2]} alt="" style="transform: translateY({parallaxOffsets[2] * 0.70}px);" />
          <img loading="lazy" decoding="async" class="story-float-img pos-ml" src={story2Four[3]} alt="" style="transform: translateY({parallaxOffsets[2] * 0.45}px);" />
        </div>
        <header class="chapter-header">
          <span class="chapter-range">Chapter II</span>
          <h2 class="chapter-title">The Long Reign</h2>
          <span class="chapter-range">1958–1973</span>
        </header>
        <p class="chapter-body">
          When your rivals quit, you don't win the championship. You inherit it.</p>
        <p class="chapter-body">
          MV Agusta in 1958 beat nobody to the constructors' title. Gilera was gone. Moto Guzzi was gone. Mondial was gone. The red machines from Cascina Costa simply showed up, and the title was theirs. For the next four years the same story repeated itself: MV won because nobody capable of challenging it had entered.</p>
        <p class="chapter-body">
          This is the context that makes what happened in 1961 so significant.</p>
        <p class="chapter-body">
          Honda arrived from Japan with a completely different philosophy of motorcycle engineering. Where European engineers trusted experience, Honda trusted calculation. It came to the Isle of Man TT in 1959 and was winning world titles in the smaller classes by 1961, later with engines of five and six cylinders. When it moved up to the 500cc class in 1966, its four-cylinder RC181 won five of nine races and the constructors' title at the first attempt.</p>
        <p class="chapter-body">
          It did so with MV's own champion. <ExplorerLink focus="r_mike_hailwood" title="Open the explorer on Mike Hailwood">Mike Hailwood</ExplorerLink> had won four straight riders' titles for MV Agusta, 1962 to 1965. In 1966 he crossed to Honda and won three races on the RC181, and Honda took the constructors' title away from Cascina Costa.</p>
        <p class="chapter-body">
          MV had a replacement ready. Giacomo Agostini had joined in 1965. He was twenty-two years old and he was, by some distance, the fastest motorcycle racer alive. MV gave him the machine that would define its reign: the 500 Three, introduced in 1966. Four valves per cylinder and 118 kg dry made it light and quick to rev, and Agostini could use every bit of it. For the next eight years he and MV Agusta were effectively the same thing.</p>
        <p class="chapter-body">
          Honda fought back hard in 1966 and 1967. The racing was genuine — two engineering philosophies, two nations, two completely different ideas about what a Grand Prix motorcycle should be. Then Honda left. After 1967 it withdrew from Grand Prix racing to concentrate on its cars, just as new rules capping cylinder counts arrived.</p>
        <p class="chapter-body">
          MV Agusta was alone again.</p>
        <figure id="chart-story2-constructor" class="chapter-chart">
          <figcaption class="chart-caption" id="chart-story2-constructor-caption">Season-by-season constructor wins, 1958–1973</figcaption>
          <Story2ConstructorWins1958_73 chartAriaLabelledby="chart-story2-constructor-caption" />
        </figure>
        <p class="chapter-body">
          Agostini won seven consecutive 500cc riders' titles on the 500 Three, 1966 to 1972, still the premier-class record. For nearly a decade the outcome of the premier class was an administrative procedure.</p>
        <p class="chapter-body">
          MV Agusta's reign — its riders won seventeen consecutive 500cc titles, 1958 to 1974 — ended with an engineering revolution so complete that the machines MV had spent twenty years perfecting were obsolete within a few seasons.</p>
        <p class="chapter-body">
          In 1973 MV Agusta won the constructors' title, with Phil Read as riders' champion. In 1974 Yamaha took it. MV had won fifteen of the previous sixteen; the one it lost went to Honda in 1966. By then its best rider had already gone.</p>
        <figure id="chart-story2-snapshot" class="chapter-chart">
          <figcaption class="chart-caption" id="chart-story2-snapshot-caption">Agostini changes sides: the 500cc grid in 1973 and 1974</figcaption>
          <SeasonSnapshotPair
            years={[1973, 1974]}
            preset="chapter-2"
            highlight="r_giacomo_agostini"
            focus={['mv', 'yamaha']}
            note="Agostini leaves MV Agusta for Yamaha. MV wins the 1973 title; in 1974 the two win five races each and Yamaha takes the title."
          />
        </figure>
      </div>
    </section>

    <section id="story-3" class="story-section">
      <div class="section-content">
        <div class="story-float-imgs" aria-hidden="true">
          <img loading="lazy" decoding="async" class="story-float-img pos-tl" src={story3Four[0]} alt="" style="transform: translateY({parallaxOffsets[3] * 0.25}px);" />
          <img loading="lazy" decoding="async" class="story-float-img pos-mr" src={story3Four[1]} alt="" style="transform: translateY({parallaxOffsets[3] * 0.57}px);" />
          <img loading="lazy" decoding="async" class="story-float-img pos-bl" src={story3Four[2]} alt="" style="transform: translateY({parallaxOffsets[3] * 0.75}px);" />
          <img loading="lazy" decoding="async" class="story-float-img pos-ml" src={story3Four[3]} alt="" style="transform: translateY({parallaxOffsets[3] * 0.42}px);" />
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
          <ExplorerLink focus="r_giacomo_agostini" title="Open the explorer on Giacomo Agostini">Agostini</ExplorerLink> saw what was coming before MV Agusta did. In 1974 he left — the greatest rider of his generation abandoning the greatest team of the previous generation to ride for Yamaha. A year later he was 500cc champion again, the first on a two-stroke. The metaphor was almost too neat.</p>
        <p class="chapter-body">
          What followed was a war. Four Japanese factories, all capable of winning, all backed by industrial budgets that made the Italian manufacturers' spending of the 1950s look like a weekend hobby. Yamaha took the constructors' title in 1974 and 1975. Suzuki then won seven straight, 1976 to 1982, while Kenny Roberts won three riders' titles for Yamaha. Honda came back in 1979 with the NR500, a four-stroke that never won a Grand Prix. It switched to a two-stroke and won the title in 1983.</p>
        <figure id="chart-story3-japanese" class="chapter-chart">
          <figcaption class="chart-caption" id="chart-story3-japanese-caption">Constructor wins by manufacturer, 1974–2001</figcaption>
          <Story3JapaneseWins1974_2001 chartAriaLabelledby="chart-story3-japanese-caption" />
        </figure>
        <p class="chapter-body">
          What made this era different from MV Agusta's reign was competition. Factories still built runs — Suzuki won seven straight constructors' titles, Honda six in the late 1990s — but the riders' title changed manufacturer sixteen times in twenty-eight seasons. Riders moved between factories. The sport developed something it had never quite had during the long European era: genuine, sustained, technically sophisticated rivalry.</p>
        <p class="chapter-body">
          The 500cc two-stroke reached its peak in the mid-1990s — machines producing around 200 horsepower from a half-litre engine, requiring riders of physical courage and mechanical sensitivity in equal measure. They were violent, unstable and magnificent. They were also brutal to ride: a sliding rear tyre that suddenly gripped could throw a rider over the top of the bike.</p>
        <p class="chapter-body">
          Honda's answer was the machine of the era, the NSR500. In 1992 Honda timed all four cylinders of its V4 to fire within about 70 degrees of crankshaft rotation — the "big bang" engine — trading a little peak power for traction a rider could actually use. Mick Doohan won five of the first seven races that year, then five straight riders' titles from 1994. In 1997 the NSR500 won every race of the season.</p>
        <p class="chapter-body">
          In 2002 the formula changed. The premier class became MotoGP, open to four-strokes of up to 990cc. The 500cc two-strokes were still allowed, and several teams raced them that season, but four-strokes won every race. The 500cc Grand Prix motorcycle — the machine that had defined the premier class for over fifty years — was finished. The Japanese manufacturers, who had spent three decades making them faster, now had to begin again.</p>
        <p class="chapter-body">
          The 500cc era ended with Honda holding the constructors' title. They had won twelve of the final twenty-eight constructors' titles. Yamaha had won nine, Suzuki seven. No European manufacturer had won one.</p>
        <figure id="chart-story3-snapshot" class="chapter-chart">
          <figcaption class="chart-caption" id="chart-story3-snapshot-caption">The formula changes: the last 500cc grid, 2001, and the first MotoGP grid, 2002</figcaption>
          <SeasonSnapshotPair
            years={[2001, 2002]}
            preset="chapter-3"
            highlight="r_valentino_rossi"
            focus={['honda', 'yamaha', 'suzuki']}
            note="The same three Japanese factories bridge the change of formula. Honda wins both titles, with Rossi as riders' champion each time; Aprilia and Kawasaki join in 2002."
          />
        </figure>
      </div>
    </section>

    <section id="story-4" class="story-section">
      <div class="section-content">
        <div class="story-float-imgs" aria-hidden="true">
          <img loading="lazy" decoding="async" class="story-float-img pos-tl" src={story4Four[0]} alt="" style="transform: translateY({parallaxOffsets[4] * 0.25}px);" />
          <img loading="lazy" decoding="async" class="story-float-img pos-mr" src={story4Four[1]} alt="" style="transform: translateY({parallaxOffsets[4] * 0.57}px);" />
          <img loading="lazy" decoding="async" class="story-float-img pos-bl2" src={story4Four[2]} alt="" style="transform: translateY({parallaxOffsets[4] * 0.75}px);" />
          <img loading="lazy" decoding="async" class="story-float-img pos-ml" src={story4Four[3]} alt="" style="transform: translateY({parallaxOffsets[4] * 0.42}px);" />
        </div>
        <header class="chapter-header">
          <span class="chapter-range">Chapter IV</span>
          <h2 class="chapter-title">The New Game</h2>
          <span class="chapter-range">2002–2026</span>
        </header>
        <p class="chapter-body">
          MotoGP was designed to fix a problem. The 500cc two-strokes had become too fast, too dangerous and too far from anything a customer could buy. The new class required prototype four-strokes, closer to the road bikes manufacturers sold, so what they learned on track could reach the showroom.</p>
        <p class="chapter-body">
          Honda and Yamaha adapted instantly. They had industrial resources, development infrastructure and institutional memory stretching back to the 1960s. For the first five years of MotoGP, the title passed between Honda and Yamaha as if the class change had barely registered.</p>
        <p class="chapter-body">
          Inside those five years was the clearest proof of how this sport works. <ExplorerLink focus="r_valentino_rossi" title="Open the explorer on Valentino Rossi">Valentino Rossi</ExplorerLink> won the riders' title for Honda in 2002 and 2003, then crossed to Yamaha, which had not had a riders' champion since 1992. He won his first race on the Yamaha, in South Africa in 2004, and the riders' title that year and the next.</p>
        <p class="chapter-body">
          Then 2007 happened.</p>
        <figure id="chart-story4-motogp" class="chapter-chart">
          <figcaption class="chart-caption" id="chart-story4-motogp-caption">MotoGP constructor wins by year, 2002–2026</figcaption>
          <Story4MotoGPWins2002 chartAriaLabelledby="chart-story4-motogp-caption" />
        </figure>
        <p class="chapter-body">
          For 2007 the rules cut engines to 800cc, and Ducati's answer, the Desmosedici GP7, arrived with a clear top-speed advantage; Rossi admitted his Yamaha would never be as quick on a straight. Casey Stoner was twenty-one years old and he rode the Desmosedici in a way that nobody else could or would. Stoner made it look inevitable. He won ten races that season. An Italian manufacturer had won the premier class for the first time since MV Agusta in 1973.</p>
        <p class="chapter-body">
          Ducati did not win the title again until 2020. <ExplorerLink focus="r_casey_stoner" title="Open the explorer on Casey Stoner">Stoner</ExplorerLink> himself left for Honda in 2011 and won the riders' title again that year. But 2007 proved that MotoGP was open: the four-stroke formula had reopened the constructors' championship to anyone with the engineering ambition and budget to compete.</p>
        <p class="chapter-body">
          KTM joined MotoGP full-time in 2017 and won its first race in 2020. Aprilia, which had spent years as a midfield manufacturer, developed into a genuine title contender by 2022 — and in 2026 took its first premier-class constructors' title, ending six straight seasons of Ducati championships. Ducati had treated the Desmosedici as an aerodynamics project, with winglets from 2015, and by 2023 they had effectively flooded the grid — with factory bikes, satellite bikes, and year-old machinery, all faster than most of their rivals' current equipment.</p>
        <figure id="chart-story4-points" class="chapter-chart">
          <figcaption class="chart-caption" id="chart-story4-points-caption">Share of race wins, 2015–2026: the four title winners</figcaption>
          <Story4WinShareLines2015 chartAriaLabelledby="chart-story4-points-caption" />
        </figure>
        <p class="chapter-body">
          The latest proof of the pattern came from the rider Honda had built its last dynasty around. <ExplorerLink focus="r_marc_marquez" title="Open the explorer on Marc Márquez">Marc Márquez</ExplorerLink> won six riders' titles for Honda between 2013 and 2019. After a broken arm in 2020 and three difficult seasons, he left for a satellite Ducati in 2024, joined the factory team in 2025 and won the riders' title with eleven wins, then won it again in 2026. Honda has won five races in the seven seasons since 2020.</p>
        <p class="chapter-body">
          Honda has not won a MotoGP constructors' title since 2019. Yamaha last won in 2015. The manufacturers who defined fifty years of Grand Prix motorcycle racing are, at the time of writing, no longer the fastest machines on the grid.</p>
        <p class="chapter-body">
          Whether this is a temporary disruption or a permanent power shift is the question that makes the current era worth watching. The history of this championship says where to look: at the rulebook, which cuts engines to 850cc in 2027; at which factories decide the cost is still worth it; and at where the fastest rider signs next. Every dynasty has looked permanent from inside.</p>
        <p class="chapter-body">
          The torch has passed before. It will pass again. The only question is when, and to whom.</p>
        <figure id="chart-story4-snapshot" class="chapter-chart">
          <figcaption class="chart-caption" id="chart-story4-snapshot-caption">The latest handover: the MotoGP grid in 2025 and 2026</figcaption>
          <SeasonSnapshotPair
            years={[2025, 2026]}
            preset="chapter-4"
            highlight="r_marc_marquez"
            focus={['ducati', 'aprilia']}
            note="Ducati wins 17 races and the 2025 title. In 2026 Aprilia takes its first, while Márquez wins the riders' title on a Ducati in both seasons."
          />
        </figure>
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
        <p class="chapter-body">The explorer was built for those. Look in it for the two patterns this story keeps returning to: factories leaving, and riders crossing.</p>
        <figure id="chart-story5-network" class="chapter-chart" data-season={story5Season}>
          <figcaption class="chart-caption" id="chart-story5-network-caption">Interactive network of constructors and riders, Season {story5Season ?? '…'}</figcaption>
          <Story5NetworkChart bind:selectedSeason={story5Season} chartAriaLabelledby="chart-story5-network-caption" />
        </figure>
        <div class="border-box"></div>
        <p class="chapter-body">Some questions worth bringing to it:</p>
        <StoryQuestionPresets />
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
        <StoryShare />
        <h3 class="footer-heading">Sources</h3>
        <ul class="footer-sources">
          <li><a href="https://www.motogp.com" target="_blank" rel="noopener noreferrer">MotoGP.com</a> — official results and standings</li>
          <li><a href="https://en.wikipedia.org/wiki/Grand_Prix_motorcycle_racing" target="_blank" rel="noopener noreferrer">Wikipedia</a> — Grand Prix motorcycle racing history and season articles</li>
          <li>FIM 500cc / MotoGP World Championship records (1949–2026)</li>
        </ul>
        <p class="footer-credit">Created by <a href="https://samodrole.com" target="_blank" rel="noopener noreferrer">SamoDrole</a> / 2026</p>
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
  /* Past the hero the bar gets a backdrop that fades into the page, so chart notes and text
     scroll under a header band instead of colliding with the floating chapter bar. */
  .sticky-nav::before {
    content: '';
    position: absolute;
    inset: 0 0 -1.25rem 0;
    z-index: -1;
    background: linear-gradient(to bottom, var(--bg) 0%, var(--bg) 62%, rgba(5, 5, 5, 0) 100%);
    opacity: 0;
    transition: opacity 0.3s ease;
    pointer-events: none;
  }
  .sticky-nav.banded::before {
    opacity: 1;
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

  .nav-ribbon {
    position: absolute;
    left: 50%;
    top: 50%;
    width: min(480px, 100vw - 10rem);
    transform: translate(-50%, -50%);
    padding: 0 4px;
    border-radius: 999px;
    background: rgba(5, 5, 5, 0.82);
    border: 1px solid rgba(255, 255, 255, 0.12);
    backdrop-filter: blur(6px);
    -webkit-backdrop-filter: blur(6px);
  }

  @media (max-width: 640px) {
    .nav-ribbon { display: none; }
  }

  /* Hero: the title block keeps the middle of the photo; the ribbon sits along the bottom edge. */
  #hero {
    flex-direction: column;
    align-items: stretch;
    padding-bottom: 2.25rem;
  }
  #hero .hero-content {
    margin: auto;
  }
  .hero-ribbon {
    position: relative;
    z-index: 2;
    width: 100%;
    max-width: 1180px;
    margin: 2.5rem auto 0;
    text-align: left;
  }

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

  /* Wide screens: keep the photos in the margins beside the text column, so none sits behind
     a chart (at ~1280px the right-hand pair covered the last bars). Each photo is sized to the
     margin it sits in. */
  @media (min-width: 1100px) {
    .story-float-img {
      --float-gap: 1.75rem;
      width: clamp(150px, min(20vw, calc((100vw - 100%) / 2 - 2 * var(--float-gap))), 420px);
      min-height: 0;
    }
    .story-float-img.pos-tl,
    .story-float-img.pos-bl,
    .story-float-img.pos-bl2 {
      right: calc(100% + var(--float-gap));
    }
    .story-float-img.pos-mr,
    .story-float-img.pos-ml {
      left: calc(100% + var(--float-gap));
    }
    .story-float-img.pos-ml {
      box-shadow: none;
    }
  }

  /* Narrower screens keep the overlapping collage; charts get an opaque backing with a soft
     edge so a photo never shows through the bars. */
  .chapter-chart {
    position: relative;
    background: var(--bg);
    box-shadow: 0 0 24px 18px var(--bg);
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

  /* Underlined so the links read as links without relying on colour (WCAG 1.4.1). */
  .footer-credit a {
    text-decoration: underline;
    text-underline-offset: 3px;
  }
</style>

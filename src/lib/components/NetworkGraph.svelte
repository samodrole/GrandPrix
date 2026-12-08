<script>
  import { onMount, tick, untrack } from 'svelte'
  import { get } from 'svelte/store'
  import * as d3 from 'd3'
  import { constructors as allConstructors, getConstructorsForYearRange, getConstructorsForYearRangeWithHistoricalStats, getNetworkForYearRange, getNetworkForYearRangeWithLinkYears, getNetworkForYearRangeWithLinkYearsAndHistoricalStats, MIN_YEAR, CURRENT_YEAR } from '../../data/index.js'
  import { constructorChampionByYear } from '../../data/constructors.js'
  import { championSeasonByYear } from '../../data/championSeasons.js'
  import { yearMin, yearMax, timelinePlay, timelineDragging, timeRangeResetTrigger, showTooltip, hideTooltip, explorerConstructor, explorerFocus, explorerPreset } from '../stores/ui.js'
  import SectionHeader from './SectionHeader.svelte'
  import ConstructorProfile from './ConstructorProfile.svelte'
  import TimelineBrush from './TimelineBrush.svelte'
  import { backToStory } from '../urlState.js'
  import ExplorerPresetCard from './ExplorerPresetCard.svelte'
  import RiderPathCard from './RiderPathCard.svelte'
  import ConstructorCard from './ConstructorCard.svelte'
  import StoryGuideMenu from './StoryGuideMenu.svelte'
  import { presetById } from '../../data/explorerPresets.js'
  import { getRiderPath, formatRange } from '../../data/riderPaths.js'
  import { riderStory } from '../../data/riderStory.js'
  import { saveLayout, loadLayout, hasBuiltLayout } from '../graphLayoutCache.js'
  import { createLayout, riderRadius, layoutKeyFor, CONSTRUCTOR_SCALE, LAYOUT_ALPHA_MIN } from '../networkLayout.js'
  import Tooltip from './Tooltip.svelte'
  import { riderTooltip, constructorTooltip, linkTooltip, moveTooltip } from '../graphTooltips.js'

  /** When true (explorer page), hide header/search/controls/legend/brush to maximize chart area */
  let { maximizeChart = false } = $props()

  const rangeMin = $derived($yearMin ?? MIN_YEAR)
  const rangeMax = $derived($yearMax ?? CURRENT_YEAR)
  /** Play runs over the selected seasons, so the graph keeps the same data (and layout) while playing. */
  const dataRangeMin = $derived(rangeMin)
  const dataRangeMax = $derived(rangeMax)
  /** Constructors visible in range, with stats from all history to the range's last season. */
  const constructors = $derived(getConstructorsForYearRangeWithHistoricalStats(rangeMin, rangeMax))
  /** Network: visible nodes/links in range, with historical stats to the range's last season. */
  const networkData = $derived(getNetworkForYearRangeWithLinkYearsAndHistoricalStats(rangeMin, rangeMax))
  const riders = $derived(networkData.riders)
  const riderById = $derived(new Map(riders.map((r) => [r.id, r])))
  const links = $derived(networkData.links)
  /** When not playing, optional set of all historical rider–constructor links (same nodes, full .years). */
  const linksAllHistorical = $derived(networkData.linksAllHistorical ?? null)
  /** When not playing, links with .years capped at maxYear (data up to max year selected). */
  const linksUpToMaxYear = $derived(networkData.linksUpToMaxYear ?? null)
  const getRidersForConstructor = $derived(networkData.getRidersForConstructor)
  /** When play: use timeframe links. When not play: use timeframe-only or links up to max year per toggle. */
  const effectiveLinks = $derived(displayOnlyTimeframeConnections ? links : (linksUpToMaxYear ?? links))
  /** When play is active, node ids that have at least one link active in [rangeStart, playYear] (cumulative) */
  const nodeIdsVisibleInPlayYear = $derived.by(() => {
    if (!$timelinePlay?.active || $timelinePlay.year == null || $timelinePlay.rangeStart == null) return null
    const set = new Set()
    const start = $timelinePlay.rangeStart
    const end = $timelinePlay.year
    for (const l of effectiveLinks) {
      const years = l.years
      if (years && years.some((y) => y >= start && y <= end)) {
        const s = typeof l.source === 'object' ? l.source.id : l.source
        const t = typeof l.target === 'object' ? l.target.id : l.target
        set.add(s).add(t)
      }
    }
    return set
  })

  let containerEl
  let chartAreaEl
  let canvasEl
  let simulation
  let zoomBehavior
  let zoomTransform = d3.zoomIdentity
  /** Reactive zoom scale for UI readout (zoomTransform is not $state so template would not update) */
  let zoomScaleDisplay = $state(0.65)
  let ctx
  let W = 900
  let H = 600
  let drawScheduled = false
  let draggingNode = null
  let dragStart = null
  let dragMoved = false

  // Shared state for hover (highlight connections) and filter (click)
  let hoveredNodeId = null
  /** Isolated node (click): shared store so it is kept in the URL (see lib/urlState.js) */
  const filterNodeIdStore = explorerFocus
  let filterNodeId = null
  let connectedToFilter = null // Set of node ids visible when filtered

  // Constructor hover: show "See riders" button; panel: open side panel for that constructor
  let hoveredConstructor = null
  let hoveredConstructorTimeout = null
  let panelConstructor = $state(null)
  let panelRiders = $state([])

  // Play mode: programmatic highlights on random constructors with custom color (4 highlights, 4s each)
  const PLAYBACK_SPEED_MS = 600
  /** Fallback color in constructors.js for constructors not in CONSTRUCTOR_META; used to detect "custom color". */

  // Filter sidepanel: closed by default; toggle via "Filtering options" or X
  let filterPanelOpen = $state(false)

  // Constructors dropdown on canvas: open/close and click-outside to close
  let manufacturerDropdownOpen = $state(false)
  let manufacturerDropdownEl = $state(null)
  let constructorDropdownSearch = $state('')
  $effect(() => {
    if (!manufacturerDropdownOpen) return
    function onClick(e) {
      if (manufacturerDropdownEl && !manufacturerDropdownEl.contains(e.target)) manufacturerDropdownOpen = false
    }
    const t = setTimeout(() => document.addEventListener('click', onClick), 0)
    return () => { clearTimeout(t); document.removeEventListener('click', onClick) }
  })
  $effect(() => {
    if (!manufacturerDropdownOpen) constructorDropdownSearch = ''
  })

  // Legend modal: opened by "Legend" button; dismiss via ✕, backdrop, or Escape
  let legendModalOpen = $state(false)
  function closeLegendModal() { legendModalOpen = false }
  $effect(() => {
    if (!legendModalOpen) return
    function onKeydown(e) {
      if (e.key === 'Escape') closeLegendModal()
    }
    window.addEventListener('keydown', onKeydown)
    return () => window.removeEventListener('keydown', onKeydown)
  })

  // Dynamic search: highlight nodes whose label matches (rider or manufacturer)
  let searchQuery = $state('')
  const searchTerm = $derived(searchQuery.trim().toLowerCase())
  const matchingNodeIds = $derived.by(() => {
    if (!searchTerm) return null
    const ids = new Set()
    constructors.forEach(c => {
      if (c.name.toLowerCase().includes(searchTerm)) ids.add(c.id)
    })
    riders.forEach(r => {
      const name = (r.label || r.name || r.id || '').toLowerCase()
      if (name.includes(searchTerm)) ids.add(r.id)
    })
    return ids
  })

  // Rider type filters (checkboxes; when both unchecked = all riders)
  let filterChampionsOnly = $state(false)
  let filterRodeForNManufacturers = $state(false)
  let riderFilterN = $state(2)
  const riderFilterNVal = $derived(Math.max(1, Math.floor(Number(riderFilterN)) || 1))

  // Number of wins range: filter riders by total wins in [winsMin, winsMax]. Max range = max wins per rider in dataset.
  const riderWinsList = $derived(riders.map(r => r.wins ?? 0))
  const dataMaxWins = $derived(Math.max(0, ...riderWinsList))
  const rangeMaxWins = $derived(Math.max(1, dataMaxWins))

  // Per-constructor line width scale: max value from the active link set.
  // • No filter/selection: use all links; max wins per constructor over the full dataset (current year range).
  // • Constructor selection (manufacturer dropdown): use only links whose constructor is in the selected set; max wins per selected constructor over those links.
  // • Rider selection (click) or other filters: max per constructor over visible/passing links only.
  const maxWinsByConstructor = $derived.by(() => {
    let linksToUse = effectiveLinks
    if (filterNodeId) {
      linksToUse = effectiveLinks.filter((l) => {
        const sid = typeof l.source === 'object' ? l.source.id : l.source
        const tid = typeof l.target === 'object' ? l.target.id : l.target
        return sid === filterNodeId || tid === filterNodeId
      })
    } else if (selectedManufacturerIds.length > 0) {
      const set = new Set(selectedManufacturerIds)
      linksToUse = effectiveLinks.filter((l) => {
        const tid = typeof l.target === 'object' ? l.target.id : l.target
        return set.has(tid)
      })
    } else if (hasAnyFilterApplied) {
      linksToUse = effectiveLinks.filter((l) => linkPassesRiderFilter(l))
    }
    const m = {}
    for (const l of linksToUse) {
      const riderId = typeof l.source === 'object' ? l.source.id : l.source
      const cid = typeof l.target === 'object' ? l.target.id : l.target
      const rider = riderById.get(riderId)
      const wins = rider ? (rider.winsByConstructor || {})[cid] ?? 0 : 0
      m[cid] = Math.max(m[cid] ?? 0, wins)
    }
    return m
  })
  const linkWidthScaleByConstructor = $derived.by(() => {
    const maxByCon = maxWinsByConstructor
    const scales = {}
    for (const c of constructors) {
      const maxW = Math.max(1, maxByCon[c.id] ?? 0)
      scales[c.id] = d3.scaleSqrt().domain([0, maxW]).range([1.5, 6]).clamp(true)
    }
    return scales
  })
  function getLinkWidth(wins, constructorId) {
    const scale = linkWidthScaleByConstructor[constructorId]
    return scale ? scale(wins) : (wins > 0 ? 6 : 1.5)
  }
  /** Rider wins in selected timeframe (for filter and histogram). */
  const riderWinsInRangeList = $derived(riders.map((r) => r.winsInRange ?? r.wins ?? 0))
  const winsHistogram = $derived.by(() => {
    const max = Math.max(1, effectiveMaxWins)
    const bins = Array.from({ length: max + 1 }, () => 0)
    for (const w of riderWinsInRangeList) bins[Math.min(w, max)] += 1
    return bins
  })
  const winsHistogramMax = $derived(Math.max(1, ...winsHistogram))
  let winsMin = $state(0)
  let winsMax = $state(100)
  let winsTrackWrap = $state(null)
  let winsSliderMinOnTop = $state(true) // which thumb is on top for pointer events (swap based on mouse position)

  function winsSliderMove(e) {
    if (!winsTrackWrap) return
    const rect = winsTrackWrap.getBoundingClientRect()
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
    const midPct = (Number(winsMin) / effectiveMaxWins + Number(winsMax) / effectiveMaxWins) / 2
    winsSliderMinOnTop = pct < midPct
  }

  // When timeline range changes, default rider wins filter to full range for that period so graph shows all data.
  $effect(() => {
    rangeMin
    rangeMax
    const rangeMaxW = effectiveMaxWins
    if (rangeMaxW > 0) {
      winsMin = 0
      winsMax = rangeMaxW
    }
    scheduleDraw()
  })

  // Constructor filters: range [min, max] for champs, wins, races (bidirectional sliders)
  let constructorMinChamps = $state(0)
  let constructorMaxChamps = $state(100)
  let constructorMinWins = $state(0)
  let constructorMaxWins = $state(500)
  let constructorMinRaces = $state(0)
  let constructorMaxRaces = $state(5000)
  /** Selected manufacturer (constructor) IDs for filter. Empty = no manufacturer filter (all that pass ranges). */
  let selectedManufacturerIds = $state([])
  /** Constructor type filter: "factory" | "privateer" | "semi-factory". Empty = show all types. */
  const CONSTRUCTOR_TYPES = ['factory', 'semi-factory', 'privateer']
  const TYPE_LABEL = { factory: 'Factory', 'semi-factory': 'Semi-factory', privateer: 'Privateer' }
  /** Count of constructors per type (constructor can have multiple types). */
  const constructorCountByType = $derived.by(() => {
    const counts = {}
    CONSTRUCTOR_TYPES.forEach((t) => { counts[t] = 0 })
    constructors.forEach((c) => {
      ;(c.types || []).forEach((t) => {
        if (CONSTRUCTOR_TYPES.includes(t)) counts[t]++
      })
    })
    return counts
  })
  /**
   * Constructors still racing in the latest season. Judged on their whole history, not on the
   * selected seasons: the range-scoped list clips their segments, so with 2000–2021 selected
   * nothing ever reached the current year and the filter read "Active (0)".
   */
  const ACTIVE_CONSTRUCTOR_IDS = new Set(
    allConstructors.filter((c) => (c.segments || []).some(([, e]) => e >= CURRENT_YEAR)).map((c) => c.id)
  )
  const activeConstructorCount = $derived(constructors.filter((c) => ACTIVE_CONSTRUCTOR_IDS.has(c.id)).length)
  // Counted the way the filter judges it: a riders' title inside the selected seasons.
  const championsOnlyCount = $derived(riders.filter((r) => (r.champsInRange ?? r.champs ?? 0) > 0).length)
  const rodeForNCount = $derived(riders.filter((r) => Object.keys(r.racesByConstructor || {}).length >= riderFilterNVal).length)
  /** Riders with no finish + constructors with no rider who ever finished (excluded when "Exclude zero finishes" is on). */
  const excludeZeroFinishesExcludedCount = $derived.by(() => {
    const riderFinishedIds = new Set(riders.filter((r) => r.everFinished === true).map((r) => r.id))
    const constructorIdsWithFinished = new Set(effectiveLinks.filter((l) => riderFinishedIds.has(l.source)).map((l) => l.target))
    const ridersExcluded = riders.filter((r) => r.everFinished !== true).length
    const constructorsExcluded = constructors.filter((c) => !constructorIdsWithFinished.has(c.id)).length
    return ridersExcluded + constructorsExcluded
  })
  let selectedConstructorTypes = $state([])
  /** When true, only show constructors that are active (running in current year). */
  let constructorActiveOnly = $state(false)
  let constructorChampsTrackWrap = $state(null)
  let constructorWinsTrackWrap = $state(null)
  let constructorRacesTrackWrap = $state(null)
  let constructorChampsMinOnTop = $state(true)
  let constructorWinsMinOnTop = $state(true)
  let constructorRacesMinOnTop = $state(true)
  const maxConstructorChamps = $derived(constructors.length ? Math.max(0, ...constructors.map((c) => c.champs ?? 0)) : 0)
  const maxConstructorWins = $derived(constructors.length ? Math.max(0, ...constructors.map((c) => c.wins ?? 0)) : 0)
  const maxConstructorRaces = $derived(constructors.length ? Math.max(0, ...constructors.map((c) => c.races ?? 0)) : 0)
  const rangeMaxConstructorChamps = $derived(Math.max(1, maxConstructorChamps))
  const rangeMaxConstructorWins = $derived(Math.max(1, maxConstructorWins))
  const rangeMaxConstructorRaces = $derived(Math.max(1, maxConstructorRaces))
  /** Max values within the selected time range only; updates when time range (yearMin/yearMax) changes. */
  const timeRangeMaxConstructorChamps = $derived(constructors.length ? Math.max(0, ...constructors.map((c) => c.champsInRange ?? c.champs ?? 0)) : 0)
  const timeRangeMaxConstructorWins = $derived(constructors.length ? Math.max(0, ...constructors.map((c) => c.winsInRange ?? c.wins ?? 0)) : 0)
  const timeRangeMaxConstructorRaces = $derived(constructors.length ? Math.max(0, ...constructors.map((c) => c.racesInRange ?? c.races ?? 0)) : 0)
  const timeRangeMaxWins = $derived(riders.length ? Math.max(0, ...riders.map((r) => r.winsInRange ?? r.wins ?? 0)) : 0)
  /** Effective max for inputs and sliders: time-range max, at least 1. Used so max updates when time range changes. */
  const effectiveMaxConstructorChamps = $derived(Math.max(1, timeRangeMaxConstructorChamps))
  const effectiveMaxConstructorWins = $derived(Math.max(1, timeRangeMaxConstructorWins))
  const effectiveMaxConstructorRaces = $derived(Math.max(1, timeRangeMaxConstructorRaces))
  const effectiveMaxWins = $derived(Math.max(1, timeRangeMaxWins))

  /** When time range changes, clamp slider values to the new effective max so max updates dynamically. */
  $effect(() => {
    const emCh = effectiveMaxConstructorChamps
    const emWi = effectiveMaxConstructorWins
    const emRa = effectiveMaxConstructorRaces
    const emRider = effectiveMaxWins
    if (Number(constructorMaxChamps) > emCh) constructorMaxChamps = emCh
    if (Number(constructorMinChamps) > emCh) constructorMinChamps = emCh
    if (Number(constructorMaxWins) > emWi) constructorMaxWins = emWi
    if (Number(constructorMinWins) > emWi) constructorMinWins = emWi
    if (Number(constructorMaxRaces) > emRa) constructorMaxRaces = emRa
    if (Number(constructorMinRaces) > emRa) constructorMinRaces = emRa
    if (Number(winsMax) > emRider) winsMax = emRider
    if (Number(winsMin) > emRider) winsMin = emRider
    scheduleDraw()
  })

  function constructorChampsSliderMove(e) {
    if (!constructorChampsTrackWrap) return
    const rect = constructorChampsTrackWrap.getBoundingClientRect()
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
    const midPct = (Number(constructorMinChamps) / effectiveMaxConstructorChamps + Number(constructorMaxChamps) / effectiveMaxConstructorChamps) / 2
    constructorChampsMinOnTop = pct < midPct
  }
  function constructorWinsSliderMove(e) {
    if (!constructorWinsTrackWrap) return
    const rect = constructorWinsTrackWrap.getBoundingClientRect()
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
    const midPct = (Number(constructorMinWins) / effectiveMaxConstructorWins + Number(constructorMaxWins) / effectiveMaxConstructorWins) / 2
    constructorWinsMinOnTop = pct < midPct
  }
  function constructorRacesSliderMove(e) {
    if (!constructorRacesTrackWrap) return
    const rect = constructorRacesTrackWrap.getBoundingClientRect()
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
    const midPct = (Number(constructorMinRaces) / effectiveMaxConstructorRaces + Number(constructorMaxRaces) / effectiveMaxConstructorRaces) / 2
    constructorRacesMinOnTop = pct < midPct
  }

  // When timeline range changes, default constructor filters to full range for that period so graph shows all data.
  $effect(() => {
    rangeMin
    rangeMax
    const emCh = effectiveMaxConstructorChamps
    const emWi = effectiveMaxConstructorWins
    const emRa = effectiveMaxConstructorRaces
    if (emCh >= 0 && emWi >= 0 && emRa >= 0) {
      constructorMinChamps = 0
      constructorMaxChamps = emCh
      constructorMinWins = 0
      constructorMaxWins = emWi
      constructorMinRaces = 0
      constructorMaxRaces = emRa
    }
    scheduleDraw()
  })

  // Exclude riders who never finished a race (totalRaces === 0)
  let excludeRidersWithZeroFinishes = $state(true)
  /** When true, only show rider–constructor links that fall inside the selected year range; when false, show links up to max year. */
  let displayOnlyTimeframeConnections = $state(false)
  /** During play, show all (ignore zero-finishes filter); otherwise use user's setting. */
  const effectiveExcludeZeroFinishes = $derived($timelinePlay?.active ? false : excludeRidersWithZeroFinishes)

  function riderPassesRiderFilter(d) {
    if (d.type !== 'rider') return true // constructors always pass
    // Use in-range stats for the selected timeframe so filters apply to the period, not career
    const wins = Number(d.winsInRange ?? d.wins) || 0
    const champs = Number(d.champsInRange ?? d.champs) || 0
    const minW = Number(winsMin)
    const maxW = Number(winsMax)
    if (wins < minW || wins > maxW) return false
    if (effectiveExcludeZeroFinishes && !(d.everFinished === true)) return false
    if (filterChampionsOnly && champs <= 0) return false
    if (filterRodeForNManufacturers) {
      const n = Object.keys(d.racesByConstructor || {}).length
      if (n < riderFilterNVal) return false
    }
    return true
  }

  // Set of rider ids that pass all filters (wins range, everFinished, dropdown). Always computed so "Exclude never finished" and wins range apply even when dropdown is "All riders".
  const riderIdsPassingFilter = $derived.by(() =>
    new Set(
      riders
        .filter(r => riderPassesRiderFilter({ ...r, type: 'rider' }))
        .map(r => r.id)
    )
  )
  /** When filters would hide everyone, show all in the selected range so the graph is never empty when data exists. */
  const effectiveRiderIdsPassingFilter = $derived.by(() => {
    const passing = riderIdsPassingFilter
    return passing.size > 0 ? passing : new Set(riders.map((r) => r.id))
  })
  const constructorMinChampsVal = $derived(Math.max(0, Math.floor(Number(constructorMinChamps)) || 0))
  const constructorMaxChampsVal = $derived((() => { const raw = Math.floor(Number(constructorMaxChamps)); return Math.min(maxConstructorChamps, Math.max(constructorMinChampsVal, Number.isNaN(raw) ? maxConstructorChamps : raw)); })())
  const constructorMinWinsVal = $derived(Math.max(0, Math.floor(Number(constructorMinWins)) || 0))
  const constructorMaxWinsVal = $derived((() => { const raw = Math.floor(Number(constructorMaxWins)); return Math.min(maxConstructorWins, Math.max(constructorMinWinsVal, Number.isNaN(raw) ? maxConstructorWins : raw)); })())
  const constructorMinRacesVal = $derived(Math.max(0, Math.floor(Number(constructorMinRaces)) || 0))
  const constructorMaxRacesVal = $derived((() => { const raw = Math.floor(Number(constructorMaxRaces)); return Math.min(maxConstructorRaces, Math.max(constructorMinRacesVal, Number.isNaN(raw) ? maxConstructorRaces : raw)); })())
  const selectedManufacturerIdSet = $derived(new Set(selectedManufacturerIds))

  /** Constructor ids for which at least one rider who rode for them ever finished a race (everFinished). */
  const constructorIdsWithFinishedRider = $derived.by(() => {
    const riderFinishedIds = new Set(riders.filter((r) => r.everFinished === true).map((r) => r.id))
    return new Set(effectiveLinks.filter((l) => riderFinishedIds.has(l.source)).map((l) => l.target))
  })

  /** Constructors that pass current filter options (champs/wins/races range, types, exclude zero finishes). Uses in-range stats for the selected timeframe. */
  const constructorsPassingFilters = $derived.by(() => {
    const champsIn = (c) => (c.champsInRange ?? c.champs) ?? 0
    const winsIn = (c) => (c.winsInRange ?? c.wins) ?? 0
    const racesIn = (c) => (c.racesInRange ?? c.races) ?? 0
    return constructors.filter(
      (c) =>
        champsIn(c) >= constructorMinChampsVal && champsIn(c) <= constructorMaxChampsVal &&
        winsIn(c) >= constructorMinWinsVal && winsIn(c) <= constructorMaxWinsVal &&
        racesIn(c) >= constructorMinRacesVal && racesIn(c) <= constructorMaxRacesVal &&
        (selectedConstructorTypes.length === 0 ||
          (c.types && c.types.length > 0 && c.types.some((t) => selectedConstructorTypes.includes(t)))) &&
        (!constructorActiveOnly || ACTIVE_CONSTRUCTOR_IDS.has(c.id)) &&
        (!effectiveExcludeZeroFinishes || constructorIdsWithFinishedRider.has(c.id))
    )
  })
  const constructorIdSet = $derived.by(() => {
    const passing = constructorsPassingFilters
    if (selectedManufacturerIdSet.size === 0) return new Set(passing.map((c) => c.id))
    return new Set(passing.filter((c) => selectedManufacturerIdSet.has(c.id)).map((c) => c.id))
  })
  /** When filters would hide everyone, show all constructors in the selected range so the graph is never empty when data exists. */
  const effectiveConstructorIdSet = $derived.by(() => {
    const passing = constructorIdSet
    return passing.size > 0 ? passing : new Set(constructors.map((c) => c.id))
  })
  /** Constructors passing filters, sorted A–Z for dropdown (filter options affect this list) */
  const constructorsSortedByName = $derived([...constructorsPassingFilters].sort((a, b) => (a.name || '').localeCompare(b.name || '')))
  /** Constructors filtered by dropdown search (list shown in dropdown) */
  const constructorsFilteredBySearch = $derived.by(() => {
    const q = constructorDropdownSearch.trim().toLowerCase()
    if (!q) return constructorsSortedByName
    return constructorsSortedByName.filter((c) => (c.name || '').toLowerCase().includes(q))
  })

  /** True when any graph filter is active (rider type, wins range, constructors, exclude zero finishes). Uses effective max for selected period. */
  const hasAnyFilterApplied = $derived(
    filterChampionsOnly ||
    filterRodeForNManufacturers ||
    Number(winsMin) > 0 ||
    Number(winsMax) < effectiveMaxWins ||
    constructorMinChampsVal > 0 ||
    constructorMaxChampsVal < effectiveMaxConstructorChamps ||
    constructorMinWinsVal > 0 ||
    constructorMaxWinsVal < effectiveMaxConstructorWins ||
    constructorMinRacesVal > 0 ||
    constructorMaxRacesVal < effectiveMaxConstructorRaces ||
    selectedManufacturerIds.length > 0 ||
    selectedConstructorTypes.length > 0 ||
    constructorActiveOnly === true ||
    // Hiding non-finishers is the default, so only turning it off counts as a filter.
    excludeRidersWithZeroFinishes === false ||
    displayOnlyTimeframeConnections === true
  )

  function resetAllFilters() {
    filterChampionsOnly = false
    filterRodeForNManufacturers = false
    riderFilterN = 2
    winsMin = 0
    winsMax = effectiveMaxWins
    constructorMinChamps = 0
    constructorMaxChamps = effectiveMaxConstructorChamps
    constructorMinWins = 0
    constructorMaxWins = effectiveMaxConstructorWins
    constructorMinRaces = 0
    constructorMaxRaces = effectiveMaxConstructorRaces
    selectedManufacturerIds = []
    selectedConstructorTypes = []
    constructorActiveOnly = false
    excludeRidersWithZeroFinishes = true
    displayOnlyTimeframeConnections = false
    scheduleDraw()
  }

  function toggleManufacturer(id) {
    if (selectedManufacturerIds.includes(id)) {
      selectedManufacturerIds = selectedManufacturerIds.filter((x) => x !== id)
    } else {
      selectedManufacturerIds = [...selectedManufacturerIds, id]
    }
    tick().then(() => scheduleDraw())
  }

  function clearManufacturerSelection() {
    selectedManufacturerIds = []
    tick().then(() => scheduleDraw())
  }

  function toggleConstructorType(type) {
    if (selectedConstructorTypes.includes(type)) {
      selectedConstructorTypes = selectedConstructorTypes.filter((t) => t !== type)
    } else {
      selectedConstructorTypes = [...selectedConstructorTypes, type]
    }
    tick().then(() => scheduleDraw())
  }

  /** What a range slider keeps, for its title and its chip: "Any" at the full range. */
  function rangeText(min, max, top) {
    const lo = Math.max(0, Math.floor(Number(min)) || 0)
    const raw = Math.floor(Number(max))
    const hi = Number.isFinite(raw) ? Math.min(raw, top) : top
    if (lo <= 0 && hi >= top) return 'Any'
    if (hi >= top) return `${lo}+`
    if (lo <= 0) return `Up to ${hi}`
    return lo === hi ? `${lo}` : `${lo}–${hi}`
  }
  const seasonsText = $derived(rangeMin === rangeMax ? `${rangeMin}` : `${rangeMin}–${rangeMax}`)

  /** Every filter in use, as a removable chip at the top of the panel. */
  const activeFilters = $derived.by(() => {
    const list = []
    const range = (key, label, min, max, top, clear) => {
      const t = rangeText(min, max, top)
      if (t !== 'Any') list.push({ key, label: `${label}: ${t}`, clear })
    }
    if (selectedManufacturerIds.length) {
      const names = selectedManufacturerIds.map((id) => allConstructors.find((c) => c.id === id)?.name ?? id)
      list.push({ key: 'makers', label: names.length > 2 ? `${names.length} constructors` : names.join(', '), clear: () => { selectedManufacturerIds = [] } })
    }
    if (selectedConstructorTypes.length) {
      list.push({ key: 'types', label: CONSTRUCTOR_TYPES.filter((t) => selectedConstructorTypes.includes(t)).map((t) => TYPE_LABEL[t]).join(' or '), clear: () => { selectedConstructorTypes = [] } })
    }
    if (constructorActiveOnly) list.push({ key: 'active', label: `Still racing in ${CURRENT_YEAR}`, clear: () => { constructorActiveOnly = false } })
    range('c-titles', "Constructors' titles", constructorMinChamps, constructorMaxChamps, effectiveMaxConstructorChamps,
      () => { constructorMinChamps = 0; constructorMaxChamps = effectiveMaxConstructorChamps })
    range('c-wins', 'Constructor wins', constructorMinWins, constructorMaxWins, effectiveMaxConstructorWins,
      () => { constructorMinWins = 0; constructorMaxWins = effectiveMaxConstructorWins })
    range('c-races', 'Constructor races', constructorMinRaces, constructorMaxRaces, effectiveMaxConstructorRaces,
      () => { constructorMinRaces = 0; constructorMaxRaces = effectiveMaxConstructorRaces })
    if (filterChampionsOnly) list.push({ key: 'champs', label: "Riders' champions", clear: () => { filterChampionsOnly = false } })
    if (filterRodeForNManufacturers) list.push({ key: 'moved', label: `Rode for ${riderFilterNVal}+ constructors`, clear: () => { filterRodeForNManufacturers = false } })
    range('r-wins', 'Rider wins', winsMin, winsMax, effectiveMaxWins, () => { winsMin = 0; winsMax = effectiveMaxWins })
    if (!excludeRidersWithZeroFinishes) list.push({ key: 'zero', label: 'Non-finishers shown', clear: () => { excludeRidersWithZeroFinishes = true } })
    if (displayOnlyTimeframeConnections) list.push({ key: 'pairs', label: `Only ${seasonsText} pairings`, clear: () => { displayOnlyTimeframeConnections = false } })
    return list
  })
  function clearFilter(f) {
    f.clear()
    tick().then(() => scheduleDraw())
  }

  /** What the filters leave on the graph, for the panel's "Showing … of …" line. */
  const shownConstructorCount = $derived(constructors.filter((c) => effectiveConstructorIdSet.has(c.id)).length)
  const shownRiderCount = $derived(
    riders.filter((r) => effectiveRiderIdsPassingFilter.has(r.id) && riderPassesRiderFilter({ ...r, type: 'rider' }) && riderConnectedToPassingConstructor(r.id)).length
  )
  /** The graph falls back to everyone when the filters match nothing; the panel says so. */
  const filtersMatchNothing = $derived(constructorIdSet.size === 0 || riderIdsPassingFilter.size === 0)

  /** One-click starting points; each sets a couple of the controls below, and a second click undoes it. */
  const QUICK_PICKS = [
    { key: 'winners', label: 'Race winners', hint: 'Constructors and riders with a race win in these seasons' },
    { key: 'champions', label: 'Champions', hint: "Constructors' title winners and riders' champions in these seasons" },
    { key: 'active', label: `Racing in ${CURRENT_YEAR}`, hint: `Constructors still on the grid in ${CURRENT_YEAR}` },
    { key: 'movers', label: 'Rode for 3+', hint: 'Riders who raced for three or more constructors' },
  ]
  function quickPickOn(key) {
    if (key === 'winners') return constructorMinWinsVal >= 1 && Number(winsMin) >= 1
    if (key === 'champions') return constructorMinChampsVal >= 1 && filterChampionsOnly
    if (key === 'active') return constructorActiveOnly
    if (key === 'movers') return filterRodeForNManufacturers && riderFilterNVal >= 3
    return false
  }
  function toggleQuickPick(key) {
    const on = quickPickOn(key)
    if (key === 'winners') {
      constructorMinWins = on ? 0 : Math.min(1, effectiveMaxConstructorWins)
      winsMin = on ? 0 : Math.min(1, effectiveMaxWins)
      if (Number(constructorMaxWins) < Number(constructorMinWins)) constructorMaxWins = constructorMinWins
      if (Number(winsMax) < Number(winsMin)) winsMax = winsMin
    } else if (key === 'champions') {
      constructorMinChamps = on ? 0 : Math.min(1, effectiveMaxConstructorChamps)
      if (Number(constructorMaxChamps) < Number(constructorMinChamps)) constructorMaxChamps = constructorMinChamps
      filterChampionsOnly = !on
    } else if (key === 'active') {
      constructorActiveOnly = !on
    } else if (key === 'movers') {
      filterRodeForNManufacturers = !on
      if (!on) riderFilterN = 3
    }
    tick().then(() => scheduleDraw())
  }

  function linkPassesRiderFilter(d) {
    const sid = typeof d.source === 'object' ? d.source.id : d.source
    const tid = typeof d.target === 'object' ? d.target.id : d.target
    const sourcePasses = effectiveConstructorIdSet.has(sid) || effectiveRiderIdsPassingFilter.has(sid)
    const targetPasses = effectiveConstructorIdSet.has(tid) || effectiveRiderIdsPassingFilter.has(tid)
    return sourcePasses && targetPasses
  }

  // Re-draw when search or rider filter changes (simulation tick may be idle)
  $effect(() => {
    searchTerm
    matchingNodeIds
    filterChampionsOnly
    filterRodeForNManufacturers
    riderFilterNVal
    winsMin
    winsMax
    constructorMinChampsVal
    constructorMaxChampsVal
    constructorMinWinsVal
    constructorMaxWinsVal
    constructorMinRacesVal
    constructorMaxRacesVal
    selectedManufacturerIds
    selectedConstructorTypes
    constructorActiveOnly
    excludeRidersWithZeroFinishes
    scheduleDraw()
  })

  /** When exactly one constructor is selected in the filter bar, pan to center that node (do not zoom). */
  $effect(() => {
    const ids = selectedManufacturerIds
    if (ids.length !== 1 || !simulation || !canvasEl || !zoomBehavior) return
    const constructorId = ids[0]
    const node = simulation.nodes().find((n) => n.type === 'constructor' && n.id === constructorId)
    if (!node || node.x == null || node.y == null) return
    const k = zoomTransform.k
    const t = d3.zoomIdentity
      .translate(W / 2 - k * node.x, H / 2 - k * node.y)
      .scale(k)
    d3.select(canvasEl).call(zoomBehavior.transform, t)
    zoomTransform = t
    scheduleDraw()
  })

  // Isolated node: follow the shared store (set by a click, reset, or the URL) and
  // recompute what stays visible when the links change with the range.
  $effect(() => {
    const id = $filterNodeIdStore
    void effectiveLinks
    untrack(() => {
      filterNodeId = id
      connectedToFilter = id ? getConnectedNodeIds(id) : null
      scheduleDraw()
    })
  })

  // Isolated rider with a career path: once the layout has settled, zoom so the rider and their
  // constructors fill the space beside the story cards.
  $effect(() => {
    const id = $filterNodeIdStore
    void effectiveLinks
    if (typeof id !== 'string' || !id.startsWith('r_')) return
    // Fit soon after the layout starts, then once more (a small correction) when it has settled.
    let timer = null
    let tries = 0
    const settle = () => {
      if (simulation && simulation.alpha() > 0.05 && tries++ < 16) timer = setTimeout(settle, 250)
      else untrack(() => fitRiderPath(id))
    }
    timer = setTimeout(() => {
      untrack(() => fitRiderPath(id))
      timer = setTimeout(settle, 700)
    }, 500)
    return () => clearTimeout(timer)
  })

  function fitRiderPath(id) {
    const path = getRiderPath(id)
    if (!path || path.stops.length < 2 || !simulation || !canvasEl || !zoomBehavior || filterNodeId !== id) return
    const ids = new Set(path.stops.map((st) => st.constructorId))
    const pathNodes = (n) => (n.id === id || (n.type === 'constructor' && ids.has(n.id))) && nodeOpacity(n) > 0.2
    if (simulation.nodes().filter((n) => n.type === 'constructor' && pathNodes(n)).length < 2) return
    fitNodesInView(pathNodes, { duration: 650, maxK: 1.8 })
  }

  /**
   * Ease the view so the nodes passing `keep` fill the chart, clear of the story cards on the left
   * (or below them on narrow screens), with room for labels above and badges below.
   */
  function fitNodesInView(keep, { duration = 650, minK = 0.2, maxK = 1.8 } = {}) {
    if (!simulation || !canvasEl || !zoomBehavior) return
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
    for (const n of simulation.nodes()) {
      if (n.x == null || !keep(n)) continue
      // Full-size radius (not the animated one), so the fit holds once play has grown the nodes.
      const r = n.type === 'constructor'
        ? Math.sqrt(Math.max(n.wins || 0, n.races || 0)) * CONSTRUCTOR_SCALE + 5
        : getNodeRadius(n)
      x0 = Math.min(x0, n.x - r)
      y0 = Math.min(y0, n.y - r)
      x1 = Math.max(x1, n.x + r)
      y1 = Math.max(y1, n.y + r)
    }
    if (!Number.isFinite(x0)) return
    const cards = chartAreaEl?.querySelector('.net-story-cards')
    const hasCards = !!(cards && cards.offsetWidth && cards.offsetHeight)
    let left = hasCards ? cards.offsetLeft + cards.offsetWidth + 24 : 24
    let top = 100
    const bottom = 120
    if (W - left < 320) {
      left = 24
      if (hasCards) top = Math.max(top, Math.min(H - bottom - 200, cards.offsetTop + cards.offsetHeight + 60))
    }
    const availW = W - left - 40
    const availH = H - top - bottom
    const k = Math.max(minK, Math.min(maxK, availW / Math.max(1, x1 - x0), availH / Math.max(1, y1 - y0)))
    const t = d3.zoomIdentity
      .translate(left + availW / 2 - k * (x0 + x1) / 2, top + availH / 2 - k * (y0 + y1) / 2)
      .scale(k)
    d3.select(canvasEl).transition().duration(duration).ease(d3.easeCubicInOut).call(zoomBehavior.transform, t)
  }

  // When timeline "Reset Time" is clicked, reset all filter sliders to full range (min=0, max=range max).
  $effect(() => {
    const _ = $timeRangeResetTrigger
    if (_ === 0) return
    constructorMinChamps = 0
    constructorMaxChamps = effectiveMaxConstructorChamps
    constructorMinWins = 0
    constructorMaxWins = effectiveMaxConstructorWins
    constructorMinRaces = 0
    constructorMaxRaces = effectiveMaxConstructorRaces
    winsMin = 0
    winsMax = effectiveMaxWins
    scheduleDraw()
  })

  // When data range (or play mode) changes, update simulation. Reset Time (full range) re-inits layout like new load.
  $effect(() => {
    dataRangeMin
    dataRangeMax
    if (!simulation) return
    const constructorNodes = constructors.map(c => ({
      id: c.id, label: c.name, wins: c.wins, races: c.races, champion: c.champion, champs: c.champs ?? 0, champsInRange: c.champsInRange ?? 0, color: c.color, colorDark: c.colorDark, strokeColor: c.strokeColor, type: 'constructor',
    }))
    const riderNodes = riders.map(r => ({ ...r, type: 'rider' }))
    const allNodes = [...constructorNodes, ...riderNodes]
    const edgeData = effectiveLinks.map(l => ({
      source: l.source,
      target: l.target,
      lineStyle: l.lineStyle,
      ...(l.years != null && { years: l.years })
    }))

    const center = simulation.force('center')
    const cx = center ? center.x() : W / 2
    const cy = center ? center.y() : H / 2
    const isFullRange = dataRangeMin === MIN_YEAR && dataRangeMax === CURRENT_YEAR
    // A jump to another era (a rider's career, a chapter) keeps few nodes; starting the newcomers
    // all at the centre would scatter them, so lay the graph out afresh as on first load.
    const prevIds = new Set(simulation.nodes().map((n) => n.id))
    const kept = allNodes.reduce((count, n) => count + (prevIds.has(n.id) ? 1 : 0), 0)
    const isNewEra = kept < allNodes.length * 0.5
    // The full history and the story's chapters (the timeline's era buttons) come laid out from
    // the build: jump straight to that layout rather than reshaping the one on screen.
    const fresh = isFullRange || isNewEra || hasBuiltLayout(dataRangeMin, dataRangeMax)

    let restored = false
    if (fresh) {
      for (const n of allNodes) {
        n.vx = 0
        n.vy = 0
        n.fx = null
        n.fy = null
        // leave x, y undefined so D3 initializes randomly like initial render
      }
      // A range laid out before in this visit comes back at once.
      restored = loadLayout(layoutKeyFor(dataRangeMin, dataRangeMax, allNodes.length), allNodes, cx, cy)
    } else {
      const oldNodes = simulation.nodes()
      const oldPos = new Map(oldNodes.map((n) => [n.id, { x: n.x ?? 0, y: n.y ?? 0 }]))
      // Newcomers start next to a neighbour that is already placed (not all at the centre),
      // so a range change grows the graph instead of bursting it.
      const neighbours = new Map()
      for (const l of edgeData) {
        const a = typeof l.source === 'object' ? l.source.id : l.source
        const b = typeof l.target === 'object' ? l.target.id : l.target
        if (!neighbours.has(a)) neighbours.set(a, [])
        if (!neighbours.has(b)) neighbours.set(b, [])
        neighbours.get(a).push(b)
        neighbours.get(b).push(a)
      }
      for (const n of allNodes) {
        const prev = oldPos.get(n.id)
        if (prev != null) {
          n.x = prev.x
          n.y = prev.y
          n.vx = 0
          n.vy = 0
        } else {
          const anchorId = (neighbours.get(n.id) || []).find((id) => oldPos.has(id))
          const anchor = anchorId ? oldPos.get(anchorId) : { x: cx, y: cy }
          const a = Math.random() * Math.PI * 2
          const r = 24 + Math.random() * 30
          n.x = anchor.x + Math.cos(a) * r
          n.y = anchor.y + Math.sin(a) * r
          n.vx = 0
          n.vy = 0
        }
      }
    }

    simulation.nodes(allNodes)
    simulation.force('link').links(edgeData)
    if (restored) {
      simulation.alpha(0)
      scheduleDraw()
      return
    }
    // Reheat in proportion to how much changed: a nudge of the brush settles gently.
    const changed = fresh ? 1 : 1 - kept / Math.max(1, allNodes.length)
    simulation.alpha(0.15 + 0.35 * Math.min(1, changed * 2.5)).alphaDecay(0.045).restart()
    scheduleDraw()
  })

  // --- Story lens: a chapter (or question) card with highlights keeps its constructors and riders
  // bright, with a note beside each, and dims the rest until the card is closed. ---
  const storyLens = $derived.by(() => {
    const p = $explorerPreset ? presetById.get($explorerPreset) : null
    // A question's highlights may follow the seasons in view (the champion's-bike question).
    const list = p?.lensFor ? p.lensFor(rangeMin, rangeMax) : p?.highlight
    if (!list?.length) return null
    return new Map(list.map((h) => [h.id, h.note]))
  })

  // --- One season in view: its riders' champion and constructors' champion are marked on the
  // graph (as Play marks the title), and the champion's link to the bike they won on is lit, so
  // stepping season by season shows who won what. ---
  const seasonChampions = $derived.by(() => {
    if ($timelinePlay?.active || rangeMin !== rangeMax) return null
    const s = championSeasonByYear.get(rangeMin)
    if (!s) return null
    return { year: s.year, titleId: s.id, riderId: s.rider?.id ?? null, bikeId: s.rider?.constructorId ?? null, split: s.split }
  })
  let seasonMarksSince = 0
  $effect(() => {
    void seasonChampions
    seasonMarksSince = performance.now()
    scheduleDraw()
  })
  /** The champion's link to their bike. */
  function isSeasonChampionLink(d) {
    const c = seasonChampions
    if (!c?.riderId || !c.bikeId) return false
    const sid = typeof d.source === 'object' ? d.source.id : d.source
    const tid = typeof d.target === 'object' ? d.target.id : d.target
    return (sid === c.riderId && tid === c.bikeId) || (sid === c.bikeId && tid === c.riderId)
  }
  /** Riders linked to a highlighted constructor (shown half-bright under the lens). */
  const storyLensNeighbours = $derived.by(() => {
    if (!storyLens) return null
    const set = new Set()
    for (const l of effectiveLinks) {
      const a = typeof l.source === 'object' ? l.source.id : l.source
      const b = typeof l.target === 'object' ? l.target.id : l.target
      if (storyLens.has(a)) set.add(b)
      if (storyLens.has(b)) set.add(a)
    }
    return set
  })
  $effect(() => {
    void storyLens
    scheduleDraw()
  })
  /** The lens applies only while nothing else is isolated or searched. */
  const lensActive = () => !!storyLens && !filterNodeId && !searchTerm

  /**
   * Runs `fit` once the layout has started to settle, and again when it has settled. On a fresh
   * load the layout may not exist yet: it waits for it (up to ten seconds) rather than fitting
   * nothing. Returns the cleanup.
   */
  function fitWhenSettled(fit) {
    const run = () => untrack(fit)
    // Early: once the layout has mostly formed, so a range change eases there at once.
    const timer = setTimeout(() => {
      if (simulation && simulation.alpha() < 0.3) run()
    }, 500)
    // Final: when the layout settles (at once if it already has, e.g. restored from the cache).
    let hook = null
    if (simulation && simulation.alpha() < LAYOUT_ALPHA_MIN && layoutRaf == null) {
      hook = null
    } else {
      hook = () => {
        layoutSettledHooks.delete(hook)
        setTimeout(run, 150)
      }
      layoutSettledHooks.add(hook)
    }
    return () => {
      clearTimeout(timer)
      if (hook) layoutSettledHooks.delete(hook)
    }
  }

  // A chapter's highlights may sit anywhere in the layout: once it starts to settle, ease the
  // view to fit them (and correct once more when it has settled), as for a rider's path.
  $effect(() => {
    const lens = storyLens
    void effectiveLinks
    if (!lens) return
    return fitWhenSettled(() => {
      if (storyLens !== lens || filterNodeId) return
      fitNodesInView((n) => lens.has(n.id) && nodeOpacity(n) >= 0.5, { duration: 650, maxK: 1.4 })
    })
  })

  // A question's answer card covers the left of the chart: when its seasons change (a season
  // chip, the timeline), fit the whole network beside the card. Chapters (lens) and riders
  // (career path) have their own fits above.
  $effect(() => {
    const presetId = $explorerPreset
    void effectiveLinks
    if (!presetId || storyLens || filterNodeId) return
    const fitAll = () => {
      if ($explorerPreset !== presetId || storyLens || filterNodeId || !simulation) return
      const keep = (n) => nodeOpacity(n) >= 0.5
      // A few seasons fit readably; longer ranges spread out (with a few far-flung riders) and
      // would shrink to dots, so those keep the default view.
      if (rangeMax - rangeMin + 1 > 4) return
      fitNodesInView(keep, { duration: 650, minK: 0.45, maxK: 1.4 })
    }
    return fitWhenSettled(fitAll)
  })

  // --- Play animation. The layout stays put; nodes and links fade in the season they first
  // appear, constructors grow with their wins and races up to the play season, and a frame loop
  // keeps it all moving smoothly between the season steps. ---
  const PLAY_FADE_MS = 500
  let playAppear = new Map() // node id -> time it first showed in this playback
  let playLinkAppear = new Map() // link key -> time it first showed
  let playStats = new Map() // constructor id -> { from, to, t0, dur } (wins, races, champs)
  /** Constructors' titles won before the played range starts: the count drawn covers the range only. */
  let playTitlesBefore = new Map()
  let playStepStart = 0
  let playRaf = null

  const playLinkKey = (l) =>
    (typeof l.source === 'object' ? l.source.id : l.source) + '|' + (typeof l.target === 'object' ? l.target.id : l.target)
  const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2)

  /** Wins, races and titles per constructor over all seasons up to `year` (as the normal view counts). */
  function statsUpTo(year) {
    const map = new Map()
    if (year < MIN_YEAR) return map
    for (const c of getConstructorsForYearRange(MIN_YEAR, year)) map.set(c.id, { wins: c.wins || 0, races: c.races || 0, champs: c.champs || 0 })
    return map
  }

  function playStatNow(id, now) {
    const st = playStats.get(id)
    if (!st) return null
    const t = easeInOut(Math.min(1, Math.max(0, (now - st.t0) / st.dur)))
    const fromTitles = st.from.titles ?? st.from.champs
    return {
      wins: st.from.wins + (st.to.wins - st.from.wins) * t,
      races: st.from.races + (st.to.races - st.from.races) * t,
      champs: st.to.champs,
      // Eased title count, for sizing only (the count drawn stays a whole number).
      titles: fromTitles + (st.to.champs - fromTitles) * t,
      // Titles within the played range so far: the count drawn on the node.
      champsInRange: st.to.champs - (playTitlesBefore.get(id) ?? 0),
    }
  }

  /**
   * The count on a riders' champion's medal: their riders' titles in the selected seasons (in
   * play, from the range start to the season playing). The medal and its size stay all-time.
   */
  function riderRangeTitles(d) {
    const play = $timelinePlay
    if (play?.active && play.year != null && play.rangeStart != null) {
      let n = 0
      for (const y of d.titleYears || []) if (y >= play.rangeStart && y <= play.year) n++
      return n
    }
    return d.champsInRange ?? 0
  }

  /**
   * The count on a constructor: its constructors' titles in the selected seasons (in play, from
   * the range start to the season playing). Its size stays all-time, up to the last season.
   */
  function shownRangeTitles(d) {
    if (playStats.size) {
      const v = playStatNow(d.id, performance.now())
      if (v) return v.champsInRange
    }
    return d.champsInRange ?? 0
  }

  /** A constructor's wins/races/champs as drawn: animated during play, else its own. */
  function shownStat(d, key) {
    if (d.type === 'constructor' && playStats.size) {
      const v = playStatNow(d.id, performance.now())
      if (v) return v[key]
    }
    return d[key] || 0
  }

  function playFade(map, key, now) {
    const t0 = map.get(key)
    if (t0 == null) return 1
    return easeInOut(Math.min(1, Math.max(0, (now - t0) / PLAY_FADE_MS)))
  }

  // Play with a rider selected: their career as a story. Moves draw in one at a time, links grow
  // out of the rider, the team of the season is ringed, and titles burst in gold.
  const STORY_ARROW_MS = 950
  const STORY_LINK_MS = 650
  const STORY_PULSE_MS = 1100
  let storyArrowAppear = new Map() // rider|move index -> time it started drawing

  /** Play: the season's constructors' champion, and the one it took over from (fading out). */
  let playChampion = { id: null, since: 0 }
  let playChampionPrev = { id: null, since: 0 }
  const PLAY_CHAMPION_FADE_MS = 450
  const PLAY_CHAMPION_PULSE_MS = 900

  function setPlayChampion(id, now) {
    if (id === playChampion.id) return
    playChampionPrev = { id: playChampion.id, since: now }
    playChampion = { id, since: now }
  }

  /** `#rrggbb` → `rgba()` with alpha; other colour strings pass through. */
  function withAlpha(color, a) {
    const m = (color || '').match(/^#?([0-9a-fA-F]{6})$/)
    if (!m) return color
    const n = parseInt(m[1], 16)
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`
  }

  /** `color` mixed towards white: t = 1 is white, 0 the colour itself. */
  const tintCache = new Map()
  function tintToWhite(color, t) {
    const key = color + '|' + t
    let out = tintCache.get(key)
    if (out) return out
    const m = (color || '').match(/^#?([0-9a-fA-F]{6})$/)
    if (!m) return '#ffffff'
    const n = parseInt(m[1], 16)
    const mix = (c) => Math.round(c + (255 - c) * t)
    out = `rgb(${mix((n >> 16) & 255)},${mix((n >> 8) & 255)},${mix(n & 255)})`
    tintCache.set(key, out)
    return out
  }

  /**
   * Play highlight for the season's constructors' champion, in its brand colour. `under` draws a
   * halo behind the nodes; `over` draws a white ring, a pulse at each new season (larger when the
   * title changes hands) and a label naming the season.
   */
  function drawPlayChampion(nodes, k, now, layer) {
    const play = $timelinePlay
    if (!play?.active || play.year == null) return
    const clamp01 = (t) => Math.min(1, Math.max(0, t))
    const marks = []
    if (playChampion.id) marks.push({ id: playChampion.id, a: easeInOut(clamp01((now - playChampion.since) / PLAY_CHAMPION_FADE_MS)), current: true })
    if (playChampionPrev.id && playChampionPrev.id !== playChampion.id) {
      const a = 1 - easeInOut(clamp01((now - playChampionPrev.since) / PLAY_CHAMPION_FADE_MS))
      if (a > 0) marks.push({ id: playChampionPrev.id, a, current: false })
    }
    for (const m of marks) {
      const n = nodes.find((d) => d.type === 'constructor' && d.id === m.id)
      if (!n || n.x == null || n.y == null || nodeOpacity(n) <= 0) continue
      const a = m.a * playFade(playAppear, n.id, now)
      if (a <= 0.01) continue
      const color = n.color || DRAW_PALETTE.pink
      const R = Math.max(getNodeRadius(n), getRacesRadius(n))
      ctx.save()
      if (layer === 'under') {
        const outer = R + 40 / k
        const g = ctx.createRadialGradient(n.x, n.y, R * 0.5, n.x, n.y, outer)
        g.addColorStop(0, withAlpha(color, 0.6 * a))
        g.addColorStop(0.55, withAlpha(color, 0.22 * a))
        g.addColorStop(1, withAlpha(color, 0))
        ctx.fillStyle = g
        ctx.beginPath()
        ctx.arc(n.x, n.y, outer, 0, Math.PI * 2)
        ctx.fill()
      } else {
        const ringR = R + 7 / k
        ctx.globalAlpha = a
        ctx.strokeStyle = DRAW_WHITE
        ctx.lineWidth = 2 / k
        ctx.beginPath()
        ctx.arc(n.x, n.y, ringR, 0, Math.PI * 2)
        ctx.stroke()
        if (m.current) {
          // Pulse: every season it wins, wider when it has just taken the title.
          const fresh = now - playChampion.since < PLAY_CHAMPION_FADE_MS + 50
          const t = clamp01((now - playStepStart) / PLAY_CHAMPION_PULSE_MS)
          if (t < 1) {
            ctx.globalAlpha = (1 - t) * (fresh ? 0.9 : 0.55)
            ctx.strokeStyle = color
            ctx.lineWidth = (fresh ? 4 : 2.5) / k
            ctx.beginPath()
            ctx.arc(n.x, n.y, ringR + easeInOut(t) * (fresh ? 56 : 28) / k, 0, Math.PI * 2)
            ctx.stroke()
          }
          // Label above the node: "1966 title", with a brand-colour dot.
          const fs = TEXT_PX.body / k
          ctx.globalAlpha = a
          ctx.font = `600 ${fs}px 'Space Mono', monospace`
          ctx.textBaseline = 'middle'
          ctx.textAlign = 'left'
          const text = `${play.year} title`
          const dot = 3.5 / k
          const padX = 7 / k
          const gap = 5 / k
          const w = padX + dot * 2 + gap + ctx.measureText(text).width + padX
          const h = fs + 9 / k
          const x0 = n.x - w / 2
          const y0 = n.y - ringR - 8 / k - h
          ctx.fillStyle = 'rgba(5,5,5,0.88)'
          ctx.strokeStyle = color
          ctx.lineWidth = 1.5 / k
          ctx.beginPath()
          ctx.roundRect(x0, y0, w, h, h / 2)
          ctx.fill()
          ctx.stroke()
          ctx.fillStyle = color
          ctx.beginPath()
          ctx.arc(x0 + padX + dot, y0 + h / 2, dot, 0, Math.PI * 2)
          ctx.fill()
          ctx.fillStyle = DRAW_WHITE
          ctx.fillText(text, x0 + padX + dot * 2 + gap, y0 + h / 2 + 0.5 / k)
        }
      }
      ctx.restore()
    }
  }

  /**
   * Story marks for the selected rider's season: a ring in brand colour round each team they race
   * for (with a pulse each season, wider when they have just arrived), and a gold burst and pill
   * on the rider when they win the riders' title.
   */
  /** Where the "★ 1968 riders' champion" pill sits above the story rider, or null. */
  function storyTitlePill(nodes, k, story, beat) {
    if (beat.phase !== 'season' || !beat.riderTitle) return null
    const rider = nodes.find((d) => d.id === story.id)
    if (!rider || rider.x == null) return null
    const fs = TEXT_PX.body / k
    const font = `700 ${fs}px 'Space Mono', monospace`
    const text = `★ ${beat.year} riders' champion`
    const w = labelWidth(font, text) + 16 / k
    const h = fs + 10 / k
    const y0 = rider.y - riderDrawRadius(rider, k) - 10 / k - h
    return { x0: rider.x - w / 2, y0, x1: rider.x + w / 2, y1: y0 + h, w, h, font, text, x: rider.x }
  }

  function drawStoryMarks(nodes, k, now, story, beat) {
    if (beat.phase !== 'season') return
    const clamp01 = (t) => Math.min(1, Math.max(0, t))
    const t = clamp01((now - playStepStart) / STORY_PULSE_MS)
    const arrived = beat.events.some((e) => e.kind === 'move' || e.kind === 'return' || e.kind === 'debut')
    ctx.save()
    ctx.setLineDash([])
    for (const cid of beat.cids) {
      const n = nodes.find((d) => d.type === 'constructor' && d.id === cid)
      if (!n || n.x == null || nodeOpacity(n) <= 0) continue
      const color = n.color || DRAW_PALETTE.pink
      const R = Math.max(getNodeRadius(n), getRacesRadius(n)) + 4 / k
      ctx.globalAlpha = 1
      ctx.strokeStyle = color
      ctx.lineWidth = 2.5 / k
      ctx.beginPath()
      ctx.arc(n.x, n.y, R, 0, Math.PI * 2)
      ctx.stroke()
      if (t < 1) {
        ctx.globalAlpha = (1 - t) * (arrived ? 0.9 : 0.5)
        ctx.lineWidth = (arrived ? 4 : 2.5) / k
        ctx.beginPath()
        ctx.arc(n.x, n.y, R + easeInOut(t) * (arrived ? 60 : 26) / k, 0, Math.PI * 2)
        ctx.stroke()
        if (t < 1) scheduleDraw()
      }
    }
    const rider = nodes.find((d) => d.id === story.id)
    if (rider && rider.x != null) {
      const rm = riderDrawRadius(rider, k)
      // A white ring keeps the rider easy to find among their teams.
      ctx.globalAlpha = 0.9
      ctx.strokeStyle = DRAW_WHITE
      ctx.lineWidth = 1.5 / k
      ctx.beginPath()
      ctx.arc(rider.x, rider.y, rm + 4 / k, 0, Math.PI * 2)
      ctx.stroke()
      if (beat.riderTitle) {
        // Gold burst: three rings, one after another.
        for (let i = 0; i < 3; i++) {
          const ti = clamp01((now - playStepStart - i * 160) / STORY_PULSE_MS)
          if (ti <= 0 || ti >= 1) continue
          ctx.globalAlpha = (1 - ti) * 0.95
          ctx.strokeStyle = CHAMP_GOLD
          ctx.lineWidth = (3.5 - i) / k
          ctx.beginPath()
          ctx.arc(rider.x, rider.y, rm + 4 / k + easeInOut(ti) * (70 - i * 14) / k, 0, Math.PI * 2)
          ctx.stroke()
        }
        if (now - playStepStart < STORY_PULSE_MS + 480) scheduleDraw()
        // Pill above the rider: "★ 1968 riders' champion" (the labels keep clear of it).
        const pill = storyTitlePill(nodes, k, story, beat)
        if (pill) {
          ctx.globalAlpha = clamp01((now - playStepStart) / 280)
          ctx.font = pill.font
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          ctx.fillStyle = CHAMP_GOLD
          ctx.strokeStyle = CHAMP_RIM
          ctx.lineWidth = 1.5 / k
          ctx.beginPath()
          ctx.roundRect(pill.x0, pill.y0, pill.w, pill.h, pill.h / 2)
          ctx.fill()
          ctx.stroke()
          ctx.fillStyle = CHAMP_INK
          ctx.fillText(pill.text, pill.x, pill.y0 + pill.h / 2 + 0.5 / k)
        }
      }
    }
    ctx.restore()
  }

  /**
   * Pills for the season in view: "★ 2026 riders' champion" in gold above the rider and
   * "2026 constructors' title" in the maker's colour above the constructor. Laid out before the
   * labels, which keep clear of them.
   */
  function seasonChampionPills(nodes, k, blocks) {
    const c = seasonChampions
    if (!c) return []
    const fs = TEXT_PX.body / k
    const pills = []
    const title = nodes.find((d) => d.type === 'constructor' && d.id === c.titleId)
    if (title && title.x != null && nodeOpacity(title) >= 0.5) {
      const font = `600 ${fs}px 'Space Mono', monospace`
      const text = `${c.year} constructors' title`
      const dot = 3.5 / k
      const padX = 7 / k
      const w = padX + dot * 2 + 5 / k + labelWidth(font, text) + padX
      const h = fs + 9 / k
      const spot = pickSpot(spotsAround(title, w, h, markRadius(title, k) + 6 / k), blocks, title.id)
      if (spot) {
        blocks.push({ x0: spot.x0 - 3 / k, y0: spot.y0 - 3 / k, x1: spot.x1 + 3 / k, y1: spot.y1 + 3 / k, weight: 3 })
        pills.push({ kind: 'title', node: title, font, text, dot, padX, ...spot })
      }
    }
    const rider = c.riderId ? nodes.find((d) => d.id === c.riderId) : null
    if (rider && rider.x != null && nodeOpacity(rider) >= 0.5) {
      const font = `700 ${fs}px 'Space Mono', monospace`
      const text = `★ ${c.year} riders' champion`
      const w = labelWidth(font, text) + 16 / k
      const h = fs + 10 / k
      const spot = pickSpot(spotsAround(rider, w, h, markRadius(rider, k) + 6 / k), blocks, rider.id)
      if (spot) {
        blocks.push({ x0: spot.x0 - 3 / k, y0: spot.y0 - 3 / k, x1: spot.x1 + 3 / k, y1: spot.y1 + 3 / k, weight: 3 })
        pills.push({ kind: 'rider', node: rider, font, text, ...spot })
      }
    }
    return pills
  }

  /**
   * Marks for the season in view. `under`: a halo in the maker's colour behind the constructors'
   * champion. `over`: rings round both champions (with a pulse when the season changes) and their
   * pills.
   */
  function drawSeasonChampions(nodes, k, now, layer, pills) {
    const c = seasonChampions
    if (!c) return
    const clamp01 = (t) => Math.min(1, Math.max(0, t))
    const t = clamp01((now - seasonMarksSince) / PLAY_CHAMPION_PULSE_MS)
    ctx.save()
    ctx.setLineDash([])
    const title = nodes.find((d) => d.type === 'constructor' && d.id === c.titleId)
    const titleShown = title && title.x != null && nodeOpacity(title) >= 0.5
    if (layer === 'under') {
      if (titleShown) {
        const color = title.color || DRAW_PALETTE.pink
        const R = Math.max(getNodeRadius(title), getRacesRadius(title))
        const outer = R + 40 / k
        const g = ctx.createRadialGradient(title.x, title.y, R * 0.5, title.x, title.y, outer)
        g.addColorStop(0, withAlpha(color, 0.6))
        g.addColorStop(0.55, withAlpha(color, 0.22))
        g.addColorStop(1, withAlpha(color, 0))
        ctx.fillStyle = g
        ctx.beginPath()
        ctx.arc(title.x, title.y, outer, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.restore()
      return
    }
    if (titleShown) {
      const color = title.color || DRAW_PALETTE.pink
      const ringR = Math.max(getNodeRadius(title), getRacesRadius(title)) + 7 / k
      ctx.globalAlpha = 1
      ctx.strokeStyle = DRAW_WHITE
      ctx.lineWidth = 2 / k
      ctx.beginPath()
      ctx.arc(title.x, title.y, ringR, 0, Math.PI * 2)
      ctx.stroke()
      if (t < 1) {
        ctx.globalAlpha = (1 - t) * 0.8
        ctx.strokeStyle = color
        ctx.lineWidth = 3 / k
        ctx.beginPath()
        ctx.arc(title.x, title.y, ringR + easeInOut(t) * 40 / k, 0, Math.PI * 2)
        ctx.stroke()
      }
    }
    const rider = c.riderId ? nodes.find((d) => d.id === c.riderId) : null
    if (rider && rider.x != null && nodeOpacity(rider) >= 0.5) {
      const rm = riderDrawRadius(rider, k)
      ctx.globalAlpha = 1
      ctx.strokeStyle = CHAMP_GOLD
      ctx.lineWidth = 2 / k
      ctx.beginPath()
      ctx.arc(rider.x, rider.y, rm + 5 / k, 0, Math.PI * 2)
      ctx.stroke()
      if (t < 1) {
        ctx.globalAlpha = (1 - t) * 0.9
        ctx.lineWidth = 3 / k
        ctx.beginPath()
        ctx.arc(rider.x, rider.y, rm + 5 / k + easeInOut(t) * 36 / k, 0, Math.PI * 2)
        ctx.stroke()
      }
    }
    if (t < 1) scheduleDraw()
    ctx.globalAlpha = clamp01((now - seasonMarksSince) / 220)
    if (ctx.globalAlpha < 1) scheduleDraw()
    ctx.textBaseline = 'middle'
    for (const p of pills) {
      ctx.font = p.font
      if (p.kind === 'title') {
        const color = p.node.color || DRAW_PALETTE.pink
        ctx.fillStyle = 'rgba(5,5,5,0.9)'
        ctx.strokeStyle = color
        ctx.lineWidth = 1.5 / k
        ctx.beginPath()
        ctx.roundRect(p.x0, p.y0, p.w, p.h, p.h / 2)
        ctx.fill()
        ctx.stroke()
        ctx.fillStyle = color
        ctx.beginPath()
        ctx.arc(p.x0 + p.padX + p.dot, p.y0 + p.h / 2, p.dot, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = DRAW_WHITE
        ctx.textAlign = 'left'
        ctx.fillText(p.text, p.x0 + p.padX + p.dot * 2 + 5 / k, p.y0 + p.h / 2 + 0.5 / k)
      } else {
        ctx.fillStyle = CHAMP_GOLD
        ctx.strokeStyle = CHAMP_RIM
        ctx.lineWidth = 1.5 / k
        ctx.beginPath()
        ctx.roundRect(p.x0, p.y0, p.w, p.h, p.h / 2)
        ctx.fill()
        ctx.stroke()
        ctx.fillStyle = CHAMP_INK
        ctx.textAlign = 'center'
        ctx.fillText(p.text, (p.x0 + p.x1) / 2, p.y0 + p.h / 2 + 0.5 / k)
      }
    }
    ctx.restore()
  }

  function startPlayLoop() {
    if (playRaf != null) return
    const loop = () => {
      playRaf = null
      if (!get(timelinePlay)?.active) return
      draw()
      playRaf = requestAnimationFrame(loop)
    }
    playRaf = requestAnimationFrame(loop)
  }

  function stopPlayLoop() {
    if (playRaf != null) cancelAnimationFrame(playRaf)
    playRaf = null
  }

  // Each play season: note what appears and where each constructor is heading.
  $effect(() => {
    const play = $timelinePlay
    const visible = nodeIdsVisibleInPlayYear
    untrack(() => {
      if (!play?.active || play.year == null) {
        stopPlayLoop()
        playChampion = { id: null, since: 0 }
        playChampionPrev = { id: null, since: 0 }
        playAppear = new Map()
        playLinkAppear = new Map()
        playStats = new Map()
        playTitlesBefore = new Map()
        storyArrowAppear = new Map()
        scheduleDraw()
        return
      }
      const now = performance.now()
      const first = playStats.size === 0
      playStepStart = now
      setPlayChampion(constructorChampionByYear.get(play.year) ?? null, now)
      if (visible) for (const id of visible) if (!playAppear.has(id)) playAppear.set(id, now)
      for (const l of effectiveLinks) {
        const key = playLinkKey(l)
        if (playLinkAppear.has(key)) continue
        if (l.years && l.years.some((y) => y >= play.rangeStart && y <= play.year)) playLinkAppear.set(key, now)
      }
      const before = first ? statsUpTo(play.rangeStart - 1) : null
      if (first) playTitlesBefore = new Map([...before].map(([id, st]) => [id, st.champs]))
      const target = statsUpTo(play.year)
      const dur = (play.stepMs ?? 600) * 0.9
      const zero = { wins: 0, races: 0, champs: 0 }
      for (const c of constructors) {
        const to = target.get(c.id) ?? zero
        const from = first ? (before.get(c.id) ?? zero) : (playStatNow(c.id, now) ?? to)
        playStats.set(c.id, { from, to, t0: now, dur })
      }
      startPlayLoop()
    })
  })

  // Play keeps the layout of the selected seasons, so the view stays where the reader left it.

  function getConnectedNodeIds(nodeId) {
    const ids = new Set([nodeId])
    for (const l of effectiveLinks) {
      const s = typeof l.source === 'object' ? l.source.id : l.source
      const t = typeof l.target === 'object' ? l.target.id : l.target
      if (s === nodeId || t === nodeId) {
        ids.add(s).add(t)
      }
    }
    return ids
  }

  /** Below this zoom scale (k), the sidepanel button radius scales with the node to keep ratio; above it, fixed size */
  const RIDERS_BUTTON_ZOOM_THRESHOLD = 1
  /** Ride chicklet (win | champ.) size is tuned for this zoom; from here down to CHIP_ZOOM_SCALE_BELOW it stays fixed on screen; below that it scales with zoom */
  const CHIP_ZOOM_ANCHOR = 1.5
  const CHIP_ZOOM_SCALE_BELOW = 0.6
  /** Constructor node titles and champ number only: fixed screen size from this zoom down to CHIP_ZOOM_SCALE_BELOW; below that they scale with zoom. Rider nodes unchanged. */
  const LABEL_ZOOM_ANCHOR = 1.1
  const DRAW_PALETTE = { pink: '#ff018f', gold: '#ffcc00', purple: '#2a0c62', dark: '#11012e' }
  const DRAW_WHITE = 'rgba(255,255,255,0.95)'
  /**
   * Canvas type scale, in screen px at every zoom (divide by k for graph units). 13 is the
   * regular size, 14 for headline labels; 12 is the floor, kept for chips and badges.
   */
  const TEXT_PX = { small: 12, body: 13, strong: 14 }
  /** Riders' champion medal and name colours. */
  const CHAMP_GOLD = '#ffcc00'
  const CHAMP_GOLD_HOVER = '#ffdb4d'
  const CHAMP_RIM = '#7a5c00'
  const CHAMP_INK = '#1f1700'
  const CHAMP_LABEL = '#ffe27a'
  const DRAW_WHITE_SOFT = 'rgba(255,255,255,0.55)'
  const DRAW_LINK_OPACITY = 'rgba(255,255,255,0.06)'
  function darken25x(hex) {
    const m = (hex || '').match(/^#?([0-9a-fA-F]{6})$/)
    if (!m) return DRAW_PALETTE.dark
    const r = Math.floor(parseInt(m[1].slice(0, 2), 16) / 2.5)
    const g = Math.floor(parseInt(m[1].slice(2, 4), 16) / 2.5)
    const b = Math.floor(parseInt(m[1].slice(4, 6), 16) / 2.5)
    return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`
  }
  /** True if hex color is light (use dark text for contrast); false = use light text. */
  function isColorLight(hex) {
    const m = (hex || '').match(/^#?([0-9a-fA-F]{6})$/)
    if (!m) return false
    const r = parseInt(m[1].slice(0, 2), 16) / 255
    const g = parseInt(m[1].slice(2, 4), 16) / 255
    const b = parseInt(m[1].slice(4, 6), 16) / 255
    const luminance = 0.299 * r + 0.587 * g + 0.114 * b
    return luminance >= 0.45
  }
  /** In a constructor's inner hexagon, one constructors' title weighs as much as this many race wins. */
  const TITLE_WEIGHT = 5
  /** A constructor's titles as sized: eased during play, so the hexagon grows rather than jumps. */
  function shownTitles(d) {
    if (playStats.size) {
      const v = playStatNow(d.id, performance.now())
      if (v) return v.titles
    }
    return d.champs || 0
  }
  /**
   * Constructors: the inner hexagon grows with race wins and constructors' titles, inside the
   * races hexagon. Riders: a riders' champion's medal grows with titles (area roughly in step);
   * other riders are small discs that grow a little with race wins.
   */
  function getNodeRadius(d) {
    if (d.type === 'constructor') {
      const core = Math.sqrt(shownStat(d, 'wins') + TITLE_WEIGHT * shownTitles(d)) * CONSTRUCTOR_SCALE + 5
      return Math.min(core, getRacesRadius(d) - 3)
    }
    return riderRadius(d)
  }
  /**
   * Rider disc as drawn. Zoomed out, a champion's medal keeps a floor on screen that still grows
   * with titles: 9px for one to ~12px for eight, room for its 12px count. Further out (below
   * zoom 0.5) the floor eases down to a small gold dot, 5–7.5px, and the count goes, so the
   * constructors lead the overview.
   */
  function riderDrawRadius(d, k) {
    const r = getNodeRadius(d)
    const champs = d.champs || 0
    if (champs <= 0) return r
    const t = Math.min(1, Math.max(0, (k - 0.3) / 0.2))
    const floorPx = (3.5 + 1.4 * Math.sqrt(champs)) * (1 - t) + (7.5 + 1.5 * Math.sqrt(champs)) * t
    return Math.max(r, floorPx / k)
  }
  function getRacesRadius(d) {
    return d.type === 'constructor' ? Math.sqrt(shownStat(d, 'races')) * CONSTRUCTOR_SCALE + 5 : 0
  }
  /**
   * Screen size (px) of a count drawn inside a node whose radius is `rPx` on screen: a share of
   * the node, so it zooms with it, never under 12px and capped at `maxPx`. Null when the room
   * round it (`roomPx`, the radius it may spread into) is too small to hold a 12px count.
   */
  function nodeCountPx(rPx, fill, maxPx, minR, roomPx = rPx) {
    if (roomPx < minR) return null
    return Math.max(TEXT_PX.small, Math.min(maxPx, rPx * fill))
  }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.moveTo(x + r, y)
    ctx.lineTo(x + w - r, y)
    ctx.arcTo(x + w, y, x + w, y + r, r)
    ctx.lineTo(x + w, y + h - r)
    ctx.arcTo(x + w, y + h, x + w - r, y + h, r)
    ctx.lineTo(x + r, y + h)
    ctx.arcTo(x, y + h, x, y + h - r, r)
    ctx.lineTo(x, y + r)
    ctx.arcTo(x, y, x + r, y, r)
  }

  // ---- Routing: links and arrows that bend around nodes ------------------------------------

  /** Point and tangent on a quadratic route {x1, y1, cx, cy, x2, y2}. */
  const qPoint = (r, t) => {
    const u = 1 - t
    return [u * u * r.x1 + 2 * u * t * r.cx + t * t * r.x2, u * u * r.y1 + 2 * u * t * r.cy + t * t * r.y2]
  }
  const qTangent = (r, t) => [2 * (1 - t) * (r.cx - r.x1) + 2 * t * (r.x2 - r.cx), 2 * (1 - t) * (r.cy - r.y1) + 2 * t * (r.y2 - r.cy)]
  /** The first `p` (0–1) of a route, as a route of its own (exact for the quadratic). */
  function subRoute(r, p) {
    if (p >= 1) return r
    const [x2, y2] = qPoint(r, p)
    return { ...r, cx: r.x1 + (r.cx - r.x1) * p, cy: r.y1 + (r.cy - r.y1) * p, x2, y2 }
  }
  const reverseRoute = (r) => ({ ...r, x1: r.x2, y1: r.y2, x2: r.x1, y2: r.y1 })

  /** Distance from (px, py) to the segment (ax, ay)–(bx, by). */
  function distToSegment(px, py, ax, ay, bx, by) {
    const dx = bx - ax
    const dy = by - ay
    const l2 = dx * dx + dy * dy || 1
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2))
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
  }

  /** Points along a route, every `step` graph units (at least 8 segments). */
  function routePoints(r, step) {
    const approx = Math.hypot(r.cx - r.x1, r.cy - r.y1) + Math.hypot(r.x2 - r.cx, r.y2 - r.cy)
    const n = Math.max(8, Math.min(60, Math.ceil(approx / step)))
    const pts = []
    for (let i = 0; i <= n; i++) pts.push(qPoint(r, i / n))
    return pts
  }

  /**
   * Nodes that links and arrows should not cross: every constructor on screen, and the riders
   * that are lit (hovered, selected or connected to the selection). Each is {id, x, y, r}.
   */
  function routeObstacles(nodes) {
    const out = []
    for (const n of nodes) {
      if (n.x == null || n.y == null) continue
      if (n.type === 'constructor') {
        if (nodeOpacity(n) <= 0.1) continue
        out.push({ id: n.id, x: n.x, y: n.y, r: Math.max(getNodeRadius(n), getRacesRadius(n)) })
      } else if (n.id === hoveredNodeId || (connectedToFilter && connectedToFilter.has(n.id))) {
        out.push({ id: n.id, x: n.x, y: n.y, r: riderDrawRadius(n, zoomTransform.k) + 2 })
      }
    }
    return out
  }

  /**
   * Route geometry for a quadratic from node a to node b whose control point sits `bendFrac` × the
   * a–b distance off the midpoint (positive: left of travel). `padA`/`padB` start and end it that
   * far outside each node.
   */
  function buildRoute(a, ra, b, rb, bendFrac, padA = 0, padB = 0) {
    const dx = b.x - a.x
    const dy = b.y - a.y
    const L = Math.hypot(dx, dy) || 1
    const bend = bendFrac * L
    const cx = (a.x + b.x) / 2 + (-dy / L) * bend
    const cy = (a.y + b.y) / 2 + (dx / L) * bend
    const la = Math.hypot(cx - a.x, cy - a.y) || 1
    const lb = Math.hypot(cx - b.x, cy - b.y) || 1
    return {
      x1: a.x + ((cx - a.x) / la) * (ra + padA),
      y1: a.y + ((cy - a.y) / la) * (ra + padA),
      cx,
      cy,
      x2: b.x + ((cx - b.x) / lb) * (rb + padB),
      y2: b.y + ((cy - b.y) / lb) * (rb + padB),
      bend,
    }
  }

  const ROUTE_FRACS = [0, 0.12, 0.22, 0.34, 0.48, 0.65]

  /**
   * Choose a bend for the route from a to b that keeps clear of `obstacles`: the straight line when
   * it is already clear, else the cheapest of growing bends on both sides (overlap first, then the
   * size of the bend). `prefer` 1 favours the left of travel and -1 the right; `minBend` forces at
   * least that bend; `avoid` lists points ({x, y, r}) to keep clear of as well; `keep` is the bend
   * chosen last time, kept unless another is clearly better, so routes don't flip while nodes drift.
   * Returns the signed bend as a fraction of the a–b distance.
   */
  function planRoute(a, ra, b, rb, obstacles, k, { prefer = 0, minBend = 0, avoid = null, padA = 0, padB = 0, keep = null } = {}) {
    const dx = b.x - a.x
    const dy = b.y - a.y
    const L = Math.hypot(dx, dy) || 1
    const clear = 7 / k
    // The largest bend moves the curve at most half its control offset off the chord.
    const reach = 0.5 * ROUTE_FRACS.at(-1) * L + clear
    const minX = Math.min(a.x, b.x) - reach
    const maxX = Math.max(a.x, b.x) + reach
    const minY = Math.min(a.y, b.y) - reach
    const maxY = Math.max(a.y, b.y) + reach
    // Nodes overlapping an end are not obstacles: the route has to leave them anyway.
    const near = []
    let straightClear = true
    for (const o of obstacles) {
      if (o.id === a.id || o.id === b.id) continue
      if (o.x + o.r < minX || o.x - o.r > maxX || o.y + o.r < minY || o.y - o.r > maxY) continue
      if (Math.hypot(o.x - a.x, o.y - a.y) <= o.r + ra + clear || Math.hypot(o.x - b.x, o.y - b.y) <= o.r + rb + clear) continue
      const ds = distToSegment(o.x, o.y, a.x, a.y, b.x, b.y)
      if (ds >= o.r + reach) continue
      near.push(o)
      if (ds < o.r + clear) straightClear = false
    }
    const nearAvoid = avoid ? avoid.filter((p) => distToSegment(p.x, p.y, a.x, a.y, b.x, b.y) < p.r + reach) : []
    const minFrac = minBend / L
    if (!minBend && !nearAvoid.length && straightClear) return 0
    if (!near.length && !nearAvoid.length) return minBend ? (prefer || 1) * minFrac : 0

    const samples = Math.max(8, Math.min(24, Math.ceil((L * k) / 14)))
    /** Overlap of a candidate, giving up once it exceeds `cap`. */
    const overlap = (frac, cap) => {
      const r = buildRoute(a, ra, b, rb, frac, padA, padB)
      let cost = 0
      for (let i = 1; i < samples; i++) {
        const [px, py] = qPoint(r, i / samples)
        for (const o of near) {
          const lim = o.r + clear
          const ex = px - o.x
          const ey = py - o.y
          if (ex > lim || ex < -lim || ey > lim || ey < -lim) continue
          const d = Math.sqrt(ex * ex + ey * ey)
          if (d < lim) cost += (lim - d) / lim
        }
        for (const p of nearAvoid) {
          const d = Math.hypot(px - p.x, py - p.y)
          if (d < p.r) cost += (0.5 * (p.r - d)) / p.r
        }
        if (cost > cap) return cost
      }
      return cost
    }
    const score = (frac, cap = Infinity) => {
      const mag = Math.abs(frac)
      const side = Math.sign(frac) || 1
      const fixed = mag + (prefer && side !== prefer ? 0.35 : 0)
      return overlap(frac, (cap - fixed) / 10) * 10 + fixed
    }
    let best = null
    let bestCost = Infinity
    // Candidates by growing size, so once one is clear the bigger ones can be skipped.
    for (const f of ROUTE_FRACS) {
      const mag = Math.max(f, minFrac)
      if (mag >= bestCost) break
      for (const side of [1, -1]) {
        if (mag === 0 && side === -1) continue
        const frac = side * mag
        const cost = score(frac, bestCost)
        if (cost < bestCost) {
          bestCost = cost
          best = frac
        }
      }
    }
    if (best == null) return 0
    if (keep != null && keep !== best && Math.abs(keep) >= minFrac) {
      // Hysteresis: stay with last time's bend unless the new one is clearly better.
      const keepCost = score(keep, bestCost + 0.6)
      if (keepCost <= bestCost + 0.5) return keep
    }
    return best
  }

  /** Plan and build in one go (rider path arrows). */
  function routeAround(a, ra, b, rb, obstacles, k, opts = {}) {
    return buildRoute(a, ra, b, rb, planRoute(a, ra, b, rb, obstacles, k, opts), opts.padA ?? 0, opts.padB ?? 0)
  }

  // Route memory for lit links: each link re-plans at most every ROUTE_REFRESH_MS (staggered so
  // they don't all re-plan on one frame) and glides to a new bend instead of snapping to it.
  const ROUTE_REFRESH_MS = 260
  /** Past this many lit links (a big constructor hovered), links stay straight: routing them is
   * costly and a fan that size reads as a fan anyway. */
  const ROUTE_MAX_LINKS = 70
  /**
   * While a node is dragged in a sparse view (at most ROUTE_DRAG_MAX_NODES on screen and
   * ROUTE_DRAG_MAX_LINKS lit links), its links keep re-planning round the nodes as it moves,
   * every ROUTE_DRAG_REFRESH_MS. In a dense view they hold their bend until the drop.
   */
  const ROUTE_DRAG_MAX_NODES = 250
  const ROUTE_DRAG_MAX_LINKS = 12
  const ROUTE_DRAG_REFRESH_MS = 90
  /** Set when a drag starts: whether the view is sparse enough to route links during it. */
  let dragRoutesLive = false
  /** @type {Map<string, { bend: number, target: number, t: number }>} */
  const routeMemory = new Map()
  let routeRefreshTimer = null
  const linkKeyOf = (d) => `${d.source?.id ?? d.source}>${d.target?.id ?? d.target}`

  /** Draw a route as a path (wavy: a sine offset along the curve's normal). */
  function traceRoute(r, wavy, k) {
    ctx.beginPath()
    if (!wavy) {
      ctx.moveTo(r.x1, r.y1)
      if (r.bend) ctx.quadraticCurveTo(r.cx, r.cy, r.x2, r.y2)
      else ctx.lineTo(r.x2, r.y2)
      return
    }
    const WAVES = 6
    const amp = 2
    const n = Math.max(40, Math.ceil(60 / Math.max(0.3, k)))
    for (let i = 0; i <= n; i++) {
      const t = i / n
      const [px, py] = qPoint(r, t)
      const [tx, ty] = qTangent(r, t)
      const tl = Math.hypot(tx, ty) || 1
      const off = i === 0 || i === n ? 0 : Math.sin(t * WAVES * 2 * Math.PI) * amp
      const x = px + (-ty / tl) * off
      const y = py + (tx / tl) * off
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
  }

  /** Draw a flat-top hexagon centered at (x, y) with vertex radius r */
  function drawHexagon(ctx, x, y, r) {
    ctx.beginPath()
    for (let i = 0; i <= 6; i++) {
      const a = -Math.PI / 2 + (i * Math.PI / 3)
      const px = x + r * Math.cos(a)
      const py = y + r * Math.sin(a)
      if (i === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    }
    ctx.closePath()
  }

  /** Draw a flat-top hexagon with rounded corners (corner radius in px, clamped so corners don't overlap) */
  function drawRoundedHexagon(ctx, x, y, r, cornerRadius) {
    const cr = Math.min(cornerRadius, r * 0.4)
    const verts = []
    for (let i = 0; i < 6; i++) {
      const a = -Math.PI / 2 + (i * Math.PI / 3)
      verts.push([x + r * Math.cos(a), y + r * Math.sin(a)])
    }
    ctx.beginPath()
    for (let i = 0; i < 6; i++) {
      const prev = verts[(i + 5) % 6]
      const curr = verts[i]
      const next = verts[(i + 1) % 6]
      const dxPrev = curr[0] - prev[0]
      const dyPrev = curr[1] - prev[1]
      const lenPrev = Math.hypot(dxPrev, dyPrev) || 1
      const dxNext = next[0] - curr[0]
      const dyNext = next[1] - curr[1]
      const lenNext = Math.hypot(dxNext, dyNext) || 1
      const startX = curr[0] - (dxPrev / lenPrev) * cr
      const startY = curr[1] - (dyPrev / lenPrev) * cr
      const endX = curr[0] + (dxNext / lenNext) * cr
      const endY = curr[1] + (dyNext / lenNext) * cr
      if (i === 0) ctx.moveTo(startX, startY)
      ctx.arcTo(curr[0], curr[1], endX, endY, cr)
    }
    ctx.closePath()
  }

  /**
   * The chart takes its final size two frames after mount; until then draws wait, and that frame
   * draws once. A full-history draw is ~50ms on a laptop without a GPU, so drawing at mount, on
   * the first effects and again at the final size cost three of them.
   */
  let sizeReady = false

  function scheduleDraw() {
    if (!canvasEl || !ctx || !sizeReady) return
    // While the layout runs it draws every frame itself; note the request for when it stops.
    if (layoutRaf != null || layoutStepping) {
      drawAfterLayout = true
      return
    }
    if (drawScheduled) return
    drawScheduled = true
    requestAnimationFrame(() => {
      drawScheduled = false
      draw()
    })
  }

  // --- Layout loop. d3's own timer does one tick per frame and we drew after each; with ~2,000
  // nodes a tick costs several ms, so the layout settled slowly and dragged the frame rate down.
  // Here each frame runs as many ticks as fit in a time budget, then draws once. ---
  /**
   * Tick budget per frame: more while the layout is hot, less as it settles. With the frame's
   * draw it stays under 50ms (a long task) for a few hundred nodes on a slow machine.
   */
  const LAYOUT_BUDGET_HOT_MS = 12
  const LAYOUT_BUDGET_MS = 9
  let layoutRaf = null
  let layoutStepping = false
  let drawAfterLayout = false

  /** Cache key for the layout of the current seasons range and data. */
  const layoutKey = () => layoutKeyFor(dataRangeMin, dataRangeMax, simulation?.nodes().length ?? 0)

  /** Called once each time the layout settles (fits waiting for final positions). */
  const layoutSettledHooks = new Set()

  function runLayout() {
    if (layoutRaf != null || !simulation) return
    // Already settled (a layout restored from the cache): nothing to run, just draw.
    if (simulation.alpha() < LAYOUT_ALPHA_MIN) {
      scheduleDraw()
      return
    }
    layoutRaf = requestAnimationFrame(layoutStep)
  }

  function layoutStep() {
    layoutRaf = null
    if (!simulation) return
    layoutStepping = true
    const t0 = performance.now()
    // While the timeline is dragged the brush comes first: the layout settles after the release.
    const budget = simulation.alpha() > 0.3 && !$timelineDragging ? LAYOUT_BUDGET_HOT_MS : LAYOUT_BUDGET_MS
    // While a node is being dragged, one tick a frame at most: the pointer comes first.
    do simulation.tick()
    while (simulation.alpha() >= LAYOUT_ALPHA_MIN && !draggingNode && performance.now() - t0 < budget)
    drawAfterLayout = false
    drawScheduled = false
    if (sizeReady) draw()
    layoutStepping = false
    if (simulation.alpha() >= LAYOUT_ALPHA_MIN) layoutRaf = requestAnimationFrame(layoutStep)
    else {
      // Settled: keep it for this visit, then catch up on any draw asked for meanwhile.
      const center = simulation.force('center')
      if (center) saveLayout(layoutKey(), simulation.nodes(), center.x(), center.y())
      for (const f of [...layoutSettledHooks]) f()
      if (drawAfterLayout) {
        drawAfterLayout = false
        scheduleDraw()
      }
    }
  }

  /** Move the whole layout (a new chart size moves its centre); the forces don't care where it sits. */
  function shiftLayout(dx, dy) {
    if (!simulation || (!dx && !dy)) return
    for (const n of simulation.nodes()) {
      if (n.x != null) n.x += dx
      if (n.y != null) n.y += dy
      if (n.fx != null) n.fx += dx
      if (n.fy != null) n.fy += dy
    }
  }

  function stopLayout() {
    if (layoutRaf != null) cancelAnimationFrame(layoutRaf)
    layoutRaf = null
  }

  // --- Canvas visibility/opacity helpers (mirror of previous SVG attr logic) ---
  function linkStrokeOpacity(d) {
    const filter = filterNodeId
    const hover = hoveredNodeId
    const isLinkInFilter = (e) => {
      if (!filter) return true
      const sid = typeof e.source === 'object' ? e.source.id : e.source
      const tid = typeof e.target === 'object' ? e.target.id : e.target
      return sid === filter || tid === filter
    }
    const isConnectedToHover = (e) => {
      if (!hover) return true
      const sid = typeof e.source === 'object' ? e.source.id : e.source
      const tid = typeof e.target === 'object' ? e.target.id : e.target
      return sid === hover || tid === hover
    }
    const linkTouchesSearchMatch = (e) => {
      if (!matchingNodeIds) return true
      const sid = typeof e.source === 'object' ? e.source.id : e.source
      const tid = typeof e.target === 'object' ? e.target.id : e.target
      return matchingNodeIds.has(sid) || matchingNodeIds.has(tid)
    }
    if (filter && !isLinkInFilter(d)) return 0.08
    if (searchTerm && !linkTouchesSearchMatch(d)) return 0.12
    if (!linkPassesRiderFilter(d)) return 0
    if (lensActive()) {
      const sid = typeof d.source === 'object' ? d.source.id : d.source
      const tid = typeof d.target === 'object' ? d.target.id : d.target
      if (!storyLens.has(sid) && !storyLens.has(tid)) return 0.15
    }
    return 1
  }

  function linkVisible(d) {
    if ($timelinePlay?.active && $timelinePlay.year != null && $timelinePlay.rangeStart != null) {
      const start = $timelinePlay.rangeStart
      const end = $timelinePlay.year
      if (!d.years || !d.years.some((y) => y >= start && y <= end)) return false
    }
    if (!filterNodeId) return true
    const sid = typeof d.source === 'object' ? d.source.id : d.source
    const tid = typeof d.target === 'object' ? d.target.id : d.target
    return sid === filterNodeId || tid === filterNodeId
  }

  function linkHighlight(d) {
    const filter = filterNodeId
    const hover = hoveredNodeId
    if (isSeasonChampionLink(d)) return true
    if (filter) {
      const sid = typeof d.source === 'object' ? d.source.id : d.source
      const tid = typeof d.target === 'object' ? d.target.id : d.target
      if (sid === filter || tid === filter) return true
    }
    if (hover) {
      const sid = typeof d.source === 'object' ? d.source.id : d.source
      const tid = typeof d.target === 'object' ? d.target.id : d.target
      return sid === hover || tid === hover
    }
    return false
  }

  /** True if this link has at least one year in the selected timeframe [rangeMin, rangeMax]. When only timeframe links are shown or in play, all visible links are in timeframe. */
  function linkInTimeframe(d) {
    if ($timelinePlay?.active || displayOnlyTimeframeConnections) return true
    const years = d.years
    if (!years || !years.length) return true
    return years.some((y) => y >= rangeMin && y <= rangeMax)
  }

  const constructorFilterActive = $derived(
    constructorMinChampsVal > 0 || constructorMaxChampsVal < effectiveMaxConstructorChamps ||
    constructorMinWinsVal > 0 || constructorMaxWinsVal < effectiveMaxConstructorWins ||
    constructorMinRacesVal > 0 || constructorMaxRacesVal < effectiveMaxConstructorRaces ||
    selectedManufacturerIds.length > 0 ||
    selectedConstructorTypes.length > 0 ||
    constructorActiveOnly
  )

  /** Riders with a link to a constructor that passes the constructor filters (built once per change). */
  const ridersOfPassingConstructors = $derived.by(() => {
    const set = new Set()
    if (!constructorFilterActive) return set
    for (const l of effectiveLinks) {
      const sid = typeof l.source === 'object' ? l.source.id : l.source
      const tid = typeof l.target === 'object' ? l.target.id : l.target
      if (effectiveConstructorIdSet.has(sid)) set.add(tid)
      if (effectiveConstructorIdSet.has(tid)) set.add(sid)
    }
    return set
  })

  function riderConnectedToPassingConstructor(riderId) {
    if (!constructorFilterActive) return true
    return ridersOfPassingConstructors.has(riderId)
  }

  function nodeOpacity(d) {
    if (nodeIdsVisibleInPlayYear != null && !nodeIdsVisibleInPlayYear.has(d.id)) return 0
    return nodeOpacityIgnoringPlay(d)
  }

  /** Node opacity from the selection, search and filters (not from the play season). */
  function nodeOpacityIgnoringPlay(d) {
    if (filterNodeId && !(connectedToFilter && connectedToFilter.has(d.id))) return 0.12
    if (searchTerm && matchingNodeIds && !matchingNodeIds.has(d.id)) return 0.12
    // Hide (opacity 0) constructors and riders that don't pass filters (effective sets include fallback when filter would hide everyone)
    if (d.type === 'constructor' && !effectiveConstructorIdSet.has(d.id)) return 0
    if (d.type === 'rider' && !effectiveRiderIdsPassingFilter.has(d.id)) return 0
    if (d.type === 'rider' && constructorFilterActive && !riderConnectedToPassingConstructor(d.id)) return 0
    if (!riderPassesRiderFilter(d)) return 0
    if (lensActive() && !storyLens.has(d.id)) {
      if (d.type === 'constructor') return 0.2
      return storyLensNeighbours?.has(d.id) ? 0.45 : 0.12
    }
    return 1
  }

  /** Neighbours of the hovered node, worked out once per hover (not once per node per frame). */
  let hoverNeighbours = { id: null, links: null, ids: null }
  function hoveredNeighbourIds() {
    if (hoverNeighbours.id !== hoveredNodeId || hoverNeighbours.links !== effectiveLinks) {
      hoverNeighbours = { id: hoveredNodeId, links: effectiveLinks, ids: hoveredNodeId ? getConnectedNodeIds(hoveredNodeId) : null }
    }
    return hoverNeighbours.ids
  }

  function nodeStrokeWidth(d, neighbours = hoveredNeighbourIds()) {
    const base = d.type === 'constructor' ? 2 : 1.2
    if (!hoveredNodeId) return base
    return neighbours?.has(d.id) ? base * 1.8 : base
  }

  function nodeNeedsGlow(d) {
    if (hoveredNodeId && d.id === hoveredNodeId) return true
    return d.type === 'constructor'
  }

  /**
   * Career path of the isolated rider, in graph space: curved arrows from each constructor to the
   * next in career order, and under each constructor its stop numbers and seasons. Stops whose
   * constructor is not shown (out of range, filtered, not reached yet in play) are left out.
   */
  /** Ring radius round a marked node (constructors: outside the races hexagon). */
  function markRadius(n, k) {
    return n.type === 'constructor' ? Math.max(getNodeRadius(n), getRacesRadius(n)) + 7 / k : riderDrawRadius(n, k) + 5 / k
  }

  /**
   * Boxes that story pills keep off: every constructor in view (with its ring), the marked
   * riders and every riders' champion's medal (a pill beside one would read as its own). Pills
   * already placed are added as they go.
   */
  function pillBlocks(nodes, k, markedIds) {
    const blocks = []
    for (const n of nodes) {
      if (n.x == null || nodeOpacity(n) < 0.5) continue
      const otherMedal = n.type !== 'constructor' && !markedIds.has(n.id)
      if (otherMedal && !((n.champs || 0) > 0)) continue
      // Another champion's medal keeps a wider margin: a pill touching it reads as its own.
      const r = markRadius(n, k) + (otherMedal ? 14 / k : 0)
      blocks.push({ x0: n.x - r, y0: n.y - r, x1: n.x + r, y1: n.y + r, node: n.id })
    }
    // The story cards cover the chart's left: a pill there would be hidden.
    const cards = chartAreaEl?.querySelector('.net-story-cards')
    if (cards && cards.offsetWidth && cards.offsetHeight) {
      blocks.push({
        x0: zoomTransform.invertX(cards.offsetLeft - 8),
        y0: zoomTransform.invertY(cards.offsetTop - 8),
        x1: zoomTransform.invertX(cards.offsetLeft + cards.offsetWidth + 8),
        y1: zoomTransform.invertY(cards.offsetTop + cards.offsetHeight + 8),
        weight: 3,
      })
    }
    return blocks
  }

  /**
   * First candidate rect that hits no block and stays on screen; else the one with fewest hits.
   * A block for the pill's own node is ignored.
   */
  function pickSpot(cands, blocks, ownId) {
    const sx0 = zoomTransform.invertX(8)
    const sx1 = zoomTransform.invertX(W - 8)
    const sy0 = zoomTransform.invertY(8)
    const sy1 = zoomTransform.invertY(H - 8)
    let best = null
    for (const r of cands) {
      let hits = 0
      for (const b of blocks) {
        if (b.node === ownId) continue
        if (r.x0 < b.x1 && b.x0 < r.x1 && r.y0 < b.y1 && b.y0 < r.y1) hits += b.weight ?? 1
      }
      if (r.x0 < sx0 || r.x1 > sx1 || r.y0 < sy0 || r.y1 > sy1) hits += 2
      if (hits === 0) return r
      if (!best || hits < best.hits) best = { ...r, hits }
    }
    return best
  }

  /** Candidate rects of size w x h round a node: above, below, right, left (then stepped). */
  function spotsAround(n, w, h, gap, order = ['above', 'below', 'right', 'left']) {
    const out = []
    const at = (side, dy = 0) => {
      if (side === 'above') return { side, x0: n.x - w / 2, y0: n.y - gap - h + dy }
      if (side === 'below') return { side, x0: n.x - w / 2, y0: n.y + gap + dy }
      if (side === 'right') return { side, x0: n.x + gap, y0: n.y - h / 2 + dy }
      return { side, x0: n.x - gap - w, y0: n.y - h / 2 + dy }
    }
    for (const side of order) out.push(at(side))
    for (const step of [1, -1, 2, -2]) {
      for (const side of order) {
        const dy = side === 'above' ? -Math.abs(step) * (h + 4 / zoomTransform.k) : side === 'below' ? Math.abs(step) * (h + 4 / zoomTransform.k) : step * (h + 4 / zoomTransform.k)
        out.push(at(side, dy))
      }
    }
    return out.map((r) => ({ ...r, x1: r.x0 + w, y1: r.y0 + h, w, h }))
  }

  /** Ids the story pills are about: the lens's nodes and the season's champions. */
  function markedNodeIds() {
    const ids = new Set()
    if (lensActive()) for (const id of storyLens.keys()) ids.add(id)
    if (seasonChampions) {
      if (seasonChampions.riderId) ids.add(seasonChampions.riderId)
      if (seasonChampions.titleId) ids.add(seasonChampions.titleId)
    }
    return ids
  }

  /**
   * Story lens notes, laid out beside their nodes clear of the constructors, the season's
   * champion pills and each other. Done before the labels, which keep clear of them.
   */
  function layoutStoryNotes(nodes, k, blocks) {
    const fontPx = TEXT_PX.body / k
    const font = `${fontPx}px 'Space Mono', monospace`
    const out = []
    for (const n of nodes) {
      const note = storyLens.get(n.id)
      if (!note || n.x == null || nodeOpacity(n) < 0.5) continue
      const r = markRadius(n, k)
      const w = labelWidth(font, note) + 12 / k
      const h = fontPx + 8 / k
      const spot = pickSpot(spotsAround(n, w, h, r + 10 / k, ['right', 'left', 'below', 'above']), blocks, n.id)
      // No room clear of another pill or the cards (narrow screens): the ring stays, the note goes.
      if (!spot || (spot.hits ?? 0) >= 3) {
        out.push({ n, note, r, noPill: true })
        continue
      }
      blocks.push({ x0: spot.x0 - 3 / k, y0: spot.y0 - 3 / k, x1: spot.x1 + 3 / k, y1: spot.y1 + 3 / k, weight: 3 })
      out.push({ n, note, font, fontPx, r, ...spot })
    }
    return out
  }

  /** Nearest point of rect `p` to (x, y). */
  const nearestOnRect = (p, x, y) => [Math.max(p.x0, Math.min(p.x1, x)), Math.max(p.y0, Math.min(p.y1, y))]

  /** Story lens notes: a ring round each highlighted node and its note in a pill, with a leader. */
  function drawStoryNotes(layout, k) {
    const px = 1 / k
    ctx.save()
    ctx.globalAlpha = 1
    ctx.setLineDash([])
    ctx.textBaseline = 'middle'
    for (const p of layout) {
      const { n, r } = p
      // The season's champions carry their own rings.
      const champ = seasonChampions && (n.id === seasonChampions.titleId || n.id === seasonChampions.riderId)
      if (!champ) {
        ctx.beginPath()
        ctx.arc(n.x, n.y, r - 2 * px, 0, Math.PI * 2)
        ctx.strokeStyle = 'rgba(255,255,255,0.85)'
        ctx.lineWidth = 1.5 * px
        ctx.stroke()
      }
      if (p.noPill) continue
      // Leader from the ring towards the pill's nearest point.
      const [tx, ty] = nearestOnRect(p, n.x, n.y)
      const len = Math.hypot(tx - n.x, ty - n.y) || 1
      const sx = n.x + ((tx - n.x) / len) * (r - 2 * px)
      const sy = n.y + ((ty - n.y) / len) * (r - 2 * px)
      if (len > r) {
        ctx.beginPath()
        ctx.moveTo(sx, sy)
        ctx.lineTo(tx, ty)
        ctx.strokeStyle = 'rgba(255,255,255,0.6)'
        ctx.lineWidth = 1 * px
        ctx.stroke()
      }
      ctx.beginPath()
      roundRect(ctx, p.x0, p.y0, p.w, p.h, 3 * px)
      ctx.fillStyle = 'rgba(10,10,12,0.92)'
      ctx.fill()
      ctx.strokeStyle = 'rgba(255,255,255,0.7)'
      ctx.lineWidth = 1 * px
      ctx.stroke()
      ctx.font = p.font
      ctx.fillStyle = '#ffffff'
      ctx.textAlign = 'left'
      ctx.fillText(p.note, p.x0 + 6 * px, p.y0 + p.h / 2 + 0.5 * px)
    }
    ctx.restore()
  }

  /** Seasons of a move between two stops: "1973 → 1974", or one season for a mid-season switch. */
  function transitionLabel(from, to) {
    const left = from.ranges[from.ranges.length - 1][1]
    const arrived = to.ranges[0][0]
    return arrived <= left ? String(arrived) : `${left} → ${arrived}`
  }

  /**
   * Geometry for a rider's career path: one arrow per move, routed round the other nodes (and
   * round earlier arrows, so a repeated move bends further out), a seasons pill on each arrow
   * kept clear of the others, and the numbered stop badges under each constructor. Returned
   * rects ({x0, y0, x1, y1}) and points ({x, y, r}) let the node labels keep out of the way.
   */
  function layoutRiderPath(path, nodes, k, obstacles, story = null, playYear = null) {
    const byId = new Map()
    for (const n of nodes) if (n.type === 'constructor') byId.set(n.id, n)
    const shown = (n) => n && n.x != null && nodeOpacity(n) > 0.2
    const px = 1 / k
    const outerR = (n) => Math.max(getNodeRadius(n), getRacesRadius(n))
    const rects = []
    const points = []

    const arrows = []
    const drawnPts = []
    for (let i = 0; i < path.stops.length - 1; i++) {
      const a = byId.get(path.stops[i].constructorId)
      const b = byId.get(path.stops[i + 1].constructorId)
      if (!shown(a) || !shown(b) || a === b) continue
      // Play: a move shows from the season it happened.
      const year = path.stops[i + 1].ranges[0][0]
      if (playYear != null && year > playYear) break
      const ra = outerR(a)
      const rb = outerR(b)
      const len = Math.hypot(b.x - a.x, b.y - a.y) || 1
      // Close neighbours need a loop wide enough to clear both hexagons.
      const minBend = len < (ra + rb) * 2.2 ? (ra + rb) * 0.75 : 0
      const route = routeAround(a, ra, b, rb, obstacles, k, { prefer: 1, minBend, avoid: drawnPts, padA: 4 * px, padB: 5 * px })
      for (const [x, y] of routePoints(route, 14 * px)) {
        drawnPts.push({ x, y, r: 16 * px })
        points.push({ x, y, r: 4 * px })
      }
      arrows.push({ route, text: transitionLabel(path.stops[i], path.stops[i + 1]), key: `${path.id}|${i}`, path, from: path.stops[i], to: path.stops[i + 1] })
    }

    // Seasons pills: on the arrow's midpoint, or slid along it until clear of earlier pills.
    const labelPx = TEXT_PX.body / k
    ctx.save()
    ctx.font = `${labelPx}px 'Space Mono', monospace`
    const pillH = labelPx + 6 * px
    const overlaps = (r) => rects.some((q) => r.x0 < q.x1 && r.x1 > q.x0 && r.y0 < q.y1 && r.y1 > q.y0)
    for (const arrow of arrows) {
      const w = ctx.measureText(arrow.text).width + 10 * px
      let pill = null
      for (const t of [0.5, 0.4, 0.6, 0.32, 0.68, 0.25, 0.75]) {
        const [mx, my] = qPoint(arrow.route, t)
        const r = { x0: mx - w / 2, y0: my - pillH / 2, x1: mx + w / 2, y1: my + pillH / 2 }
        pill = { mx, my, w, r }
        if (!overlaps(r)) break
      }
      arrow.pill = pill
      rects.push(pill.r)
    }
    ctx.restore()

    // Stop badges under each constructor: a numbered disc and the seasons, one line per stop.
    const fontPx = TEXT_PX.small / k
    const discR = fontPx * 0.72
    const lineH = discR * 2 + 3 * px
    const badges = []
    const stopsById = new Map()
    for (const stop of path.stops) {
      if (!stopsById.has(stop.constructorId)) stopsById.set(stop.constructorId, [])
      stopsById.get(stop.constructorId).push(stop)
    }
    ctx.save()
    ctx.font = `${fontPx}px 'Space Mono', monospace`
    for (const [id, stops] of stopsById) {
      const n = byId.get(id)
      if (!shown(n)) continue
      let y = n.y + outerR(n) + 6 * px + discR
      for (const stop of stops) {
        // Play: only stops reached so far, with their seasons up to the year being played.
        if (story && playYear != null && story.stopState(stop, playYear) === 'future') continue
        const text = story && playYear != null ? story.stopSoFar(stop, playYear).years : stop.ranges.map(formatRange).join(', ')
        const total = discR * 2 + fontPx * 0.45 + ctx.measureText(text).width
        badges.push({ x: n.x, y, text, index: stop.index, total })
        rects.push({ x0: n.x - total / 2 - 3 * px, y0: y - discR - 1.5 * px, x1: n.x + total / 2 + 4 * px, y1: y + discR + 1.5 * px })
        y += lineH
      }
    }
    ctx.restore()
    return { arrows, badges, rects, points, labelPx, fontPx, discR }
  }

  function drawRiderPath(layout, k, now = 0, animate = false) {
    const px = 1 / k
    const CASING = 'rgba(0,0,0,0.85)'
    ctx.save()
    ctx.globalAlpha = 1
    ctx.setLineDash([])
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'

    // Play: each move draws in from where the rider left to where they arrived.
    let drawing = false
    for (const arrow of layout.arrows) {
      arrow.p = 1
      if (!animate) continue
      if (!storyArrowAppear.has(arrow.key)) storyArrowAppear.set(arrow.key, now)
      const t = Math.min(1, Math.max(0, (now - storyArrowAppear.get(arrow.key)) / STORY_ARROW_MS))
      arrow.p = easeInOut(t)
      if (t < 1) drawing = true
    }
    if (drawing) scheduleDraw()

    // Moves sit back behind the rider's links (soft white); the hovered one comes forward.
    const ARROW_SOFT = 'rgba(255,255,255,0.42)'
    for (const arrow of layout.arrows) {
      if (arrow.p <= 0.001) continue
      const hot = hoveredLink?.arrowKey === arrow.key
      const route = subRoute(arrow.route, arrow.p)
      traceRoute(route, false, k)
      ctx.strokeStyle = hot ? CASING : 'rgba(0,0,0,0.5)'
      ctx.lineWidth = (hot ? 6 : 4) * px
      ctx.stroke()
      ctx.strokeStyle = hot ? '#ffffff' : ARROW_SOFT
      ctx.lineWidth = (hot ? 2.5 : 1.5) * px
      ctx.stroke()
      const [tx, ty] = qTangent(route, 1)
      const ang = Math.atan2(ty, tx)
      const headLen = 10 * px
      const headHalf = 5 * px
      const bx = route.x2 - Math.cos(ang) * headLen
      const by = route.y2 - Math.sin(ang) * headLen
      ctx.beginPath()
      ctx.moveTo(route.x2, route.y2)
      ctx.lineTo(bx + Math.sin(ang) * headHalf, by - Math.cos(ang) * headHalf)
      ctx.lineTo(bx - Math.sin(ang) * headHalf, by + Math.cos(ang) * headHalf)
      ctx.closePath()
      ctx.strokeStyle = hot ? CASING : 'rgba(0,0,0,0.5)'
      ctx.lineWidth = 2 * px
      ctx.stroke()
      ctx.fillStyle = hot ? '#ffffff' : 'rgba(255,255,255,0.6)'
      ctx.fill()
    }

    // Seasons of each move, in a horizontal pill to stay legible.
    ctx.font = `${layout.labelPx}px 'Space Mono', monospace`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const { pill, text, p, key } of layout.arrows) {
      if (p < 0.6) continue
      const hot = hoveredLink?.arrowKey === key
      ctx.globalAlpha = Math.min(1, (p - 0.6) / 0.3)
      const h = layout.labelPx + 6 * px
      ctx.beginPath()
      roundRect(ctx, pill.mx - pill.w / 2, pill.my - h / 2, pill.w, h, h / 2)
      ctx.fillStyle = 'rgba(10,10,12,0.92)'
      ctx.fill()
      ctx.strokeStyle = hot ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.4)'
      ctx.lineWidth = 1 * px
      ctx.stroke()
      ctx.fillStyle = hot ? '#ffffff' : 'rgba(255,255,255,0.75)'
      ctx.fillText(text, pill.mx, pill.my + 0.5 * px)
    }
    ctx.globalAlpha = 1

    const { fontPx, discR } = layout
    const gap = fontPx * 0.45
    ctx.textBaseline = 'middle'
    for (const b of layout.badges) {
      const left = b.x - b.total / 2
      ctx.fillStyle = 'rgba(10,10,12,0.88)'
      ctx.beginPath()
      roundRect(ctx, left - 3 * px, b.y - discR - 1.5 * px, b.total + 7 * px, discR * 2 + 3 * px, discR + 1.5 * px)
      ctx.fill()
      ctx.fillStyle = '#ffffff'
      ctx.beginPath()
      ctx.arc(left + discR, b.y, discR, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#0a0a0c'
      ctx.font = `700 ${fontPx}px 'Space Mono', monospace`
      ctx.textAlign = 'center'
      ctx.fillText(String(b.index), left + discR, b.y + 0.5 * px)
      ctx.fillStyle = 'rgba(255,255,255,0.95)'
      ctx.font = `${fontPx}px 'Space Mono', monospace`
      ctx.textAlign = 'left'
      ctx.fillText(b.text, left + discR * 2 + gap, b.y + 0.5 * px)
    }
    ctx.restore()
  }

  /** Label text widths, cached by font and text. */
  const labelWidthCache = new Map()
  function labelWidth(font, text) {
    const key = font + '|' + text
    let w = labelWidthCache.get(key)
    if (w == null) {
      ctx.font = font
      w = ctx.measureText(text).width
      labelWidthCache.set(key, w)
    }
    return w
  }

  /**
   * Node labels, placed one at a time in order of importance: lit nodes (hovered, selected and
   * their neighbours, search matches, story notes), then constructors by wins, then riders by
   * titles and wins. Each label tries a few spots round its node and takes the first that
   * overlaps no label already placed, no other node and no lit link or path arrow; failing that,
   * the least crowded. A background rider whose label could only land on another label is
   * left unlabelled (hover still names it).
   */
  function drawNodeLabels(nodeStyles, k, labelScale, linkRoutes, pathLayout, topRiderId) {
    // Names at rest stay quiet, so the nodes read first: soft at the opening zoom, a little
    // stronger zoomed in. Lit names (hovered, selected, their neighbours, matches) go full.
    const zoomIn = Math.min(1, Math.max(0, (k - 0.65) / 0.85))
    const rest = (lo, hi) => lo + (hi - lo) * zoomIn
    const RIDER_LABEL_OPACITY = rest(0.38, 0.6)
    const CHAMP_LABEL_OPACITY = rest(0.62, 0.85)
    const CON_LABEL_OPACITY = rest(0.78, 0.92)
    const CON_MINOR_LABEL_OPACITY = rest(0.5, 0.75)
    const LIT_LABEL_OPACITY = 1
    // Zoomed far out, background names drop away: other riders first, then constructors
    // without a win, then riders' champions.
    const RIDER_NAMES_FROM_K = 0.45
    const MINOR_CON_NAMES_FROM_K = 0.35
    const CHAMP_NAMES_FROM_K = 0.3
    const zoomStep = Math.log2(Math.max(k, 0.05))
    const riderLabelPx = Math.min(TEXT_PX.strong, Math.max(TEXT_PX.small, TEXT_PX.body + zoomStep))
    const champLabelPx = riderLabelPx
    const conLabelPx = Math.min(16, Math.max(TEXT_PX.body, TEXT_PX.strong + 1.5 * zoomStep))
    const px = 1 / k
    const CELL = 40 / Math.min(1, Math.max(k, 0.2))
    /** @type {Map<string, any[]>} */
    const grid = new Map()
    let stamp = 0
    const cellsOf = (r, fn) => {
      const cx0 = Math.floor(r.x0 / CELL)
      const cx1 = Math.floor(r.x1 / CELL)
      const cy0 = Math.floor(r.y0 / CELL)
      const cy1 = Math.floor(r.y1 / CELL)
      for (let cx = cx0; cx <= cx1; cx++) for (let cy = cy0; cy <= cy1; cy++) fn(cx + ',' + cy)
    }
    const insert = (r) => cellsOf(r, (key) => {
      let list = grid.get(key)
      if (!list) grid.set(key, (list = []))
      list.push(r)
    })
    /** Weighted overlap of `r` with what is already in the grid (ignoring the label's own node). */
    const cost = (r, ownId) => {
      stamp += 1
      let c = 0
      cellsOf(r, (key) => {
        const list = grid.get(key)
        if (!list) return
        for (const q of list) {
          if (q.stamp === stamp || q.id === ownId) continue
          q.stamp = stamp
          if (r.x0 < q.x1 && r.x1 > q.x0 && r.y0 < q.y1 && r.y1 > q.y0) c += q.w
        }
      })
      return c
    }
    const W_LABEL = 100
    const W_PATH = 50
    const W_CONSTRUCTOR = 24
    const W_NODE = 6
    const W_LINE = 1

    const lit = (d) => d.id === hoveredNodeId ||
      (filterNodeId && connectedToFilter && connectedToFilter.has(d.id)) ||
      (matchingNodeIds && matchingNodeIds.has(d.id)) ||
      (lensActive() && storyLens.has(d.id)) ||
      (seasonChampions && (d.id === seasonChampions.riderId || d.id === seasonChampions.titleId))

    // Obstacles: nodes, lit links (as points along them), the rider path's pills and badges.
    for (const { d, op } of nodeStyles) {
      if (op <= 0.15 || d.x == null) continue
      if (d.type === 'constructor') {
        // The faint races hexagon may sit under a name; its solid core should stay clear.
        const R = Math.max(getNodeRadius(d), getRacesRadius(d))
        const c = shownStat(d, 'wins') > 0 ? getNodeRadius(d) * 0.87 : 0
        insert({ id: d.id, x0: d.x - R, y0: d.y - R, x1: d.x + R, y1: d.y + R, w: W_NODE })
        if (c > 0) insert({ id: d.id, x0: d.x - c, y0: d.y - c, x1: d.x + c, y1: d.y + c, w: W_CONSTRUCTOR })
        continue
      }
      const r = riderDrawRadius(d, k)
      insert({ id: d.id, x0: d.x - r, y0: d.y - r, x1: d.x + r, y1: d.y + r, w: W_NODE })
    }
    const dot = 2 * px
    for (const route of linkRoutes.values()) {
      for (const [x, y] of routePoints(route, 10 * px)) insert({ id: null, x0: x - dot, y0: y - dot, x1: x + dot, y1: y + dot, w: W_LINE })
    }
    if (pathLayout) {
      for (const r of pathLayout.rects) insert({ id: null, ...r, w: W_PATH })
      for (const p of pathLayout.points) insert({ id: null, x0: p.x - p.r, y0: p.y - p.r, x1: p.x + p.r, y1: p.y + p.r, w: W_LINE * 3 })
    }

    const items = []
    for (const s of nodeStyles) {
      const { d } = s
      if (d.x == null || !d.label) continue
      const isLit = lit(d)
      const pinned = d.id === hoveredNodeId || d.id === filterNodeId
      const isCon = d.type === 'constructor'
      const minor = isCon ? shownStat(d, 'wins') === 0 : (d.champs || 0) === 0
      if (!isLit && !pinned) {
        if (isCon && minor && k < MINOR_CON_NAMES_FROM_K) continue
        if (!isCon && k < (minor ? RIDER_NAMES_FROM_K : CHAMP_NAMES_FROM_K)) continue
      }
      const merit = isCon ? 2e6 + shownStat(d, 'wins') : (d.champs || 0) * 1000 + (d.winsInRange ?? d.wins ?? 0)
      const rank = pinned ? 5e6 : isLit ? 3e6 + merit : merit
      items.push({ ...s, isLit, pinned, rank, minor })
    }
    items.sort((a, b) => b.rank - a.rank)

    // Background rider names: a budget that grows with zoom, so zoomed out shows the riders who
    // matter (by titles, then wins) and zooming in brings in the rest.
    const riderBudget = Math.round(45 * Math.pow(Math.max(k, 0.2) / 0.65, 1.8))
    let riderLabels = 0
    const pad = 2.5 / k
    const placed = []
    for (const it of items) {
      const { d } = it
      const isCon = d.type === 'constructor'
      if (!isCon && !it.isLit && riderLabels >= riderBudget) continue
      // Screen size grows gently with zoom (log scale) and is clamped, so names stay readable
      // zoomed out (crowded ones are culled instead) and don't balloon zoomed in.
      const screenPx = isCon ? conLabelPx : (d.champs || 0) > 0 ? champLabelPx : riderLabelPx
      const fontPx = screenPx / k
      const font = `${(isCon && !it.minor) || (d.champs || 0) > 0 ? '700 ' : ''}${fontPx}px 'Space Mono', monospace`
      const w = labelWidth(font, d.label)
      const h = fontPx * 1.15
      const x = d.x
      const y = d.y
      const g = (isCon ? 4 : 3) / k
      const spots = []
      if (isCon) {
        const inner = getNodeRadius(d) - 5
        const R = Math.max(getNodeRadius(d), getRacesRadius(d))
        // Inside the races ring (its usual place) only while the label fits in the hexagon.
        if (w <= R * 1.7) spots.push([x, y - (inner + h * 0.9)])
        spots.push([x, y - R - g - h / 2], [x, y + R + g + h / 2], [x + R + g + w / 2, y], [x - R - g - w / 2, y])
      } else {
        const r = riderDrawRadius(d, k)
        const dg = r * 0.75 + g
        spots.push(
          [x, y - r - g - h / 2], // above, its usual place
          [x, y + r + g + h / 2],
          [x + r + g + w / 2, y],
          [x - r - g - w / 2, y],
          [x + dg + w / 2, y - dg - h / 4],
          [x - dg - w / 2, y - dg - h / 4],
          [x + dg + w / 2, y + dg + h / 4],
          [x - dg - w / 2, y + dg + h / 4],
        )
      }
      let best = null
      for (const [cx, cy] of spots) {
        const rect = { id: d.id, x0: cx - w / 2 - pad, y0: cy - h / 2 - pad / 2, x1: cx + w / 2 + pad, y1: cy + h / 2 + pad / 2 }
        const c = cost(rect, d.id)
        if (!best || c < best.c) best = { c, cx, cy, rect }
        if (c === 0) break
      }
      if (!best) continue
      // Riders whose name could only land on another name go unlabelled (hover still names them);
      // lit riders too, champions and big winners first. The hovered and selected node always keep theirs.
      // Another rider's name that would cover a constructor's solid hexagon is left off too, so
      // the hexagons stay clear; champions' names keep the usual rule.
      if (!it.pinned && !isCon && best.c >= (it.isLit || !it.minor ? W_LABEL : W_CONSTRUCTOR)) continue
      if (!isCon && !it.isLit) riderLabels += 1
      insert({ ...best.rect, w: W_LABEL })
      placed.push({ it, font, fontPx, cx: best.cx, cy: best.cy })
    }

    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.lineJoin = 'round'
    // Hovered rider last, so it sits on top.
    placed.sort((a, b) => (a.it.d.id === topRiderId) - (b.it.d.id === topRiderId))
    for (const { it, font, fontPx, cx, cy } of placed) {
      const { d, op, isLit, pinned, minor } = it
      const isRider = d.type === 'rider'
      const isChamp = isRider && (d.champs || 0) > 0
      const full = isLit || pinned
      const a = full ? LIT_LABEL_OPACITY
        : isRider ? (isChamp ? CHAMP_LABEL_OPACITY : RIDER_LABEL_OPACITY)
          : (minor ? CON_MINOR_LABEL_OPACITY : CON_LABEL_OPACITY)
      ctx.globalAlpha = op * a
      ctx.font = font
      // Dark halo so every name stays readable where it crosses a line or another node.
      ctx.strokeStyle = 'rgba(5,5,5,0.9)'
      ctx.lineWidth = fontPx * 0.36
      ctx.strokeText(d.label, cx, cy)
      // At rest a constructor's name takes a little of its brand colour; lit, it is plain white.
      ctx.fillStyle = isChamp ? CHAMP_LABEL
        : full ? '#ffffff'
          : isRider ? DRAW_WHITE : tintToWhite(d.color, 0.62)
      ctx.fillText(d.label, cx, cy)
    }
    ctx.globalAlpha = 1
  }

  function draw() {
    if (!canvasEl || !ctx || !simulation) return
    const nodes = simulation.nodes()
    const edgeData = simulation.force('link').links()
    const k = zoomTransform.k
    // Constructor titles + champ numbers (constructor & rider): fixed screen size from 1.1 down to 0.6, then scale; from zoom 1 onward keep graph-space size fixed (don't shrink when zooming in)
    const labelScale = k >= 1
      ? LABEL_ZOOM_ANCHOR
      : (k >= CHIP_ZOOM_SCALE_BELOW ? LABEL_ZOOM_ANCHOR / k : LABEL_ZOOM_ANCHOR / CHIP_ZOOM_SCALE_BELOW)
    const panel2 = cssVar('--panel2')
    const strokeColorFallback = panel2 || DRAW_PALETTE.dark

    ctx.clearRect(0, 0, W, H)
    ctx.save()
    ctx.setTransform(k, 0, 0, k, zoomTransform.x, zoomTransform.y)

    // Precompute link visibility/opacity/highlight once
    const playing = !!$timelinePlay?.active
    const now = performance.now()
    // Play with a rider selected: that rider's season, for the story marks below.
    const story = playing && $timelinePlay.year != null && typeof filterNodeId === 'string' && filterNodeId.startsWith('r_')
      ? riderStory(filterNodeId)
      : null
    const storyBeat = story ? story.beat($timelinePlay.year) : null
    /** A frame of the layout settling (the last one, settled, draws in full). */
    const layoutMoving = layoutStepping && simulation.alpha() >= LAYOUT_ALPHA_MIN
    const visibleLinks = []
    for (const d of edgeData) {
      if (!linkVisible(d)) continue
      const storyLink = story && (d.source?.id === story.id || d.target?.id === story.id)
      const op = linkStrokeOpacity(d) * (playing && !storyLink ? playFade(playLinkAppear, playLinkKey(d), now) : 1)
      if (op <= 0) continue
      visibleLinks.push({ d, op, highlight: linkHighlight(d) })
    }

    // Lit links bend around the nodes they would otherwise cross; faint background links stay
    // straight. Routes are kept for the link chips and for label placement.
    const obstacles = routeObstacles(nodes)
    /** @type {Map<object, any>} */
    const linkRoutes = new Map()
    {
      const nowMs = performance.now()
      let gliding = false
      let stale = false
      const seen = new Set()
      let lit = 0
      for (const { d, highlight } of visibleLinks) if (highlight) lit++
      const routing = lit <= ROUTE_MAX_LINKS
      // While the layout is moving, or a node is dragged in a dense view, keep each link's bend
      // and only re-plan once things are still. Dragged in a sparse view, links re-plan as it moves.
      const dragLive = !!draggingNode && dragRoutesLive && lit <= ROUTE_DRAG_MAX_LINKS
      const frozen = (!!draggingNode && !dragLive) || (simulation && simulation.alpha() > 0.05)
      const refreshMs = dragLive ? ROUTE_DRAG_REFRESH_MS : ROUTE_REFRESH_MS
      for (const { d, highlight } of visibleLinks) {
        if (!routing || !highlight || d.source?.x == null || d.target?.x == null) continue
        const key = linkKeyOf(d)
        seen.add(key)
        let mem = routeMemory.get(key)
        if (mem && frozen) {
          mem.bend = mem.target
          stale = true
        } else if (!mem || nowMs - mem.t >= refreshMs) {
          const target = planRoute(d.source, 0, d.target, 0, obstacles, k, { keep: mem?.target ?? null })
          if (mem) {
            mem.target = target
            mem.t = nowMs
          } else {
            // A new link starts on its planned bend; its next re-plan lands somewhere in the window.
            mem = { bend: target, target, t: nowMs - Math.random() * ROUTE_REFRESH_MS }
            routeMemory.set(key, mem)
          }
        } else {
          stale = true
        }
        const gap = mem.target - mem.bend
        if (Math.abs(gap) > 0.004) {
          mem.bend += gap * 0.3
          gliding = true
        } else {
          mem.bend = mem.target
        }
        linkRoutes.set(d, buildRoute(d.source, 0, d.target, 0, mem.bend))
      }
      for (const key of routeMemory.keys()) if (!seen.has(key)) routeMemory.delete(key)
      if (gliding) scheduleDraw()
      else if (stale && !routeRefreshTimer) {
        // Nodes may have moved since a reused plan: re-plan once more when it is due.
        routeRefreshTimer = setTimeout(() => {
          routeRefreshTimer = null
          scheduleDraw()
        }, ROUTE_REFRESH_MS)
      }
    }

    // When hovering a rider, draw that rider and its links last (on top)
    const hoveredIsRider = hoveredNodeId && nodes.some((n) => n.type === 'rider' && n.id === hoveredNodeId)
    const topRiderId = hoveredIsRider ? hoveredNodeId : null

    const isLinkIncidentToRider = (linkDatum, riderId) => {
      if (!riderId) return false
      const src = linkDatum.source
      const tgt = linkDatum.target
      const riderEnd = src.type === 'rider' ? src : tgt
      return riderEnd?.id === riderId
    }

    const drawLinks = (list) => {
      for (const { d, op, highlight } of list) {
        const src = d.source
        const tgt = d.target
        const riderNode = src.type === 'rider' ? src : tgt
        const constructorNode = src.type === 'constructor' ? src : tgt
        const conId = constructorNode.id
        const winsForLink = (riderNode.winsByConstructor || {})[conId] ?? 0
        const lineStyle = d.lineStyle
        const isDashedOrDotted = lineStyle === 'dotted' || lineStyle === 'dashed'
        ctx.lineWidth = (highlight && isDashedOrDotted) ? 2 / k : getLinkWidth(winsForLink, conId) / k
        const x1 = src.x ?? 0
        const y1 = src.y ?? 0
        const x2 = tgt.x ?? 0
        const y2 = tgt.y ?? 0
        // While the layout moves, faint dotted links go solid at half the alpha: without a GPU the
        // dashes are most of a frame's cost, and the dots can't be read while nodes move anyway.
        const dotted = isDashedOrDotted && !(layoutMoving && !highlight)
        if (dotted) ctx.setLineDash([4, 4])
        else ctx.setLineDash([])
        const inTimeframe = linkInTimeframe(d)
        if (inTimeframe) {
          ctx.strokeStyle = highlight ? (constructorNode.color || DRAW_PALETTE.pink) : DRAW_LINK_OPACITY
          ctx.globalAlpha = op
        } else {
          ctx.strokeStyle = highlight ? (darken25x(constructorNode.color) || DRAW_PALETTE.dark) : 'rgba(255,255,255,0.10)'
          ctx.globalAlpha = op / 1.2
        }
        if (isDashedOrDotted && !dotted) ctx.globalAlpha *= 0.5
        if (hoveredLink?.d === d) {
          // The link under the pointer: full colour, a little thicker.
          ctx.setLineDash(isDashedOrDotted ? [4 / k, 4 / k] : [])
          ctx.strokeStyle = constructorNode.color || DRAW_PALETTE.pink
          ctx.globalAlpha = 1
          ctx.lineWidth = Math.max(ctx.lineWidth * 1.6, 3 / k)
        } else if (isSeasonChampionLink(d)) {
          // The season's champion and the bike they won on.
          ctx.setLineDash([])
          ctx.strokeStyle = constructorNode.color || DRAW_PALETTE.pink
          ctx.globalAlpha = 1
          ctx.lineWidth = Math.max(ctx.lineWidth, 3.5 / k)
        }
        let route = linkRoutes.get(d) ?? { x1, y1, cx: (x1 + x2) / 2, cy: (y1 + y2) / 2, x2, y2, bend: 0 }
        if (storyBeat && riderNode.id === story.id) {
          // The story rider: this season's team in full colour, earlier teams faded; a new link
          // grows out of the rider towards the constructor.
          const current = storyBeat.cids.includes(conId)
          ctx.strokeStyle = constructorNode.color || DRAW_PALETTE.pink
          ctx.globalAlpha = linkStrokeOpacity(d) * (current ? 1 : 0.35)
          if (current) ctx.lineWidth = Math.max(ctx.lineWidth, 3.5 / k)
          const t0 = playLinkAppear.get(playLinkKey(d))
          const grow = t0 == null ? 1 : easeInOut(Math.min(1, Math.max(0, (now - t0) / STORY_LINK_MS)))
          if (grow < 1) {
            if (grow <= 0.001) continue
            route = subRoute(src === riderNode ? route : reverseRoute(route), grow)
            scheduleDraw()
          }
        }
        traceRoute(route, lineStyle === 'wavy', k)
        ctx.stroke()
      }
      ctx.setLineDash([])
      ctx.globalAlpha = 1
    }

    // Split links so hovered rider links (and the hovered link) render on top
    const onTop = (d) => isLinkIncidentToRider(d, topRiderId) || hoveredLink?.d === d
    const baseLinks = topRiderId || hoveredLink?.d ? visibleLinks.filter(({ d }) => !onTop(d)) : visibleLinks
    const topLinks = topRiderId || hoveredLink?.d ? visibleLinks.filter(({ d }) => onTop(d)) : []
    // Kept for hovering: the links worth pointing at and the routes they were drawn on.
    linkHitList = visibleLinks.filter(({ op }) => op >= 0.35).map(({ d }) => d)
    linkHitRoutes = linkRoutes

    // Links — line thickness by rider wins with this constructor; style: solid | dotted | wavy (when d.lineStyle set)
    drawLinks(baseLinks)
    if (topLinks.length) drawLinks(topLinks)

    if (playing) drawPlayChampion(nodes, k, now, 'under')
    if (seasonChampions) drawSeasonChampions(nodes, k, now, 'under', [])

    // Precompute node opacities and stroke widths once
    const nodeStyles = []
    const hoverIds = hoveredNeighbourIds()
    for (const d of nodes) {
      const op = nodeOpacity(d) * (playing ? playFade(playAppear, d.id, now) : 1)
      if (op <= 0) continue
      nodeStyles.push({ d, op, strokeWidth: nodeStrokeWidth(d, hoverIds) })
    }

    // Nodes — constructors: pink/purple; riders: hollow white or gold (champion)
    const topNodeStyle = topRiderId ? nodeStyles.find((s) => s.d.id === topRiderId) : null
    const baseNodeStyles = topNodeStyle ? nodeStyles.filter((s) => s.d.id !== topRiderId) : nodeStyles

    const drawNode = ({ d, op, strokeWidth: lw }) => {
      ctx.globalAlpha = op
      const x = d.x ?? 0
      const y = d.y ?? 0
      const r = getNodeRadius(d)

      if (d.type === 'constructor') {
        const rRaces = getRacesRadius(d)
        const fillColor = d.color || DRAW_PALETTE.pink
        const strokeColor = strokeColorFallback
        const strokePx = 2
        // Races hexagon (behind): the constructor's footprint, a faint fill with a brand-colour
        // edge, so the solid wins-and-titles hexagon in front reads first; 4px rounded corners
        ctx.globalAlpha = op * 0.3
        ctx.fillStyle = fillColor
        drawRoundedHexagon(ctx, x, y, rRaces, 4)
        ctx.fill()
        // Dark 2px outline keeps it apart from the links behind, then a thin brand-colour edge
        ctx.strokeStyle = strokeColor
        ctx.lineWidth = strokePx
        ctx.globalAlpha = op
        ctx.stroke()
        ctx.strokeStyle = fillColor
        ctx.lineWidth = 1.25
        ctx.globalAlpha = op * 0.75
        ctx.stroke()
        // Wins hexagon (front): only if constructor has wins; 4px rounded corners
        if (shownStat(d, 'wins') > 0) {
          ctx.globalAlpha = op
          ctx.fillStyle = fillColor
          ctx.lineWidth = 0
          drawRoundedHexagon(ctx, x, y, r, 4)
          ctx.fill()
          // Stroke wins hexagon with 1px of 2.5× darker fill color at 80% opacity
          ctx.strokeStyle = darken25x(fillColor)
          ctx.lineWidth = 1
          ctx.globalAlpha = op * 0.8
          drawRoundedHexagon(ctx, x, y, r, 4)
          ctx.stroke()
        }
        // Championship count in center (constructor only: fixed screen size from 1.1 down to 0.6, then scales)
        const conChamps = shownRangeTitles(d)
        // Title count: sized to the wins hexagon, so it grows and shrinks with it as you zoom.
        // A count may spill from a small wins hexagon onto the races one behind it.
        const countPx = conChamps > 0 ? nodeCountPx(r * k, 0.62, 32, conChamps > 9 ? 11 : 8.5, Math.max(r, rRaces) * k) : null
        if (countPx) {
          ctx.globalAlpha = op
          ctx.fillStyle = isColorLight(fillColor) ? '#000000' : '#ffffff'
          ctx.font = `700 ${countPx / k}px 'Space Mono', monospace`
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          ctx.fillText(String(conChamps), x, y + (countPx / k) * 0.04)
        }
      } else {
        const isRiderHovered = d.id === hoveredNodeId
        // The story rider turns gold with their first title, and counts up from there.
        const champs = storyBeat && d.id === story.id ? storyBeat.titlesSoFar : (d.champs || 0)
        if (champs > 0) {
          // Riders' champion: a solid gold medal (it grows with titles) with a dark rim and the
          // title count in dark ink. Solid fill reads at any zoom, where a thin ring did not.
          const rm = riderDrawRadius(d, k)
          ctx.globalAlpha = op
          ctx.fillStyle = isRiderHovered ? CHAMP_GOLD_HOVER : CHAMP_GOLD
          ctx.strokeStyle = CHAMP_RIM
          ctx.lineWidth = Math.max(lw, 1.2 / k)
          ctx.beginPath()
          ctx.arc(x, y, rm, 0, Math.PI * 2)
          ctx.fill()
          ctx.stroke()
          // Inner engraved ring: the coin look, only where the medal is big enough on screen.
          if (rm * k >= 10) {
            ctx.strokeStyle = 'rgba(70,52,0,0.45)'
            ctx.lineWidth = 1 / k
            ctx.beginPath()
            ctx.arc(x, y, rm - 2.2 / k - lw, 0, Math.PI * 2)
            ctx.stroke()
          }
          // Count: riders' titles in the selected seasons (the medal itself is all-time), sized
          // to the medal so it zooms with it (never under 12px); left off when there are none in
          // these seasons or the medal is too small on screen to hold it.
          // The story rider keeps counting their career titles as the story plays.
          const inRange = storyBeat && d.id === story.id ? storyBeat.titlesSoFar : riderRangeTitles(d)
          const countPx = inRange > 0 ? nodeCountPx(rm * k, inRange > 9 ? 0.8 : 1, 24, 8.5) : null
          if (countPx) {
            const fontGraph = countPx / k
            ctx.fillStyle = CHAMP_INK
            ctx.font = `700 ${fontGraph}px 'Space Mono', monospace`
            ctx.textAlign = 'center'
            ctx.textBaseline = 'middle'
            ctx.fillText(String(inRange), x, y + fontGraph * 0.04)
          }
        } else {
          // Other riders: dark fill, white border.
          const fillOp = op * (isRiderHovered ? 0.9 : 0.8)
          const strokeOp = op * (isRiderHovered ? 0.9 : 0.45)
          ctx.fillStyle = `rgba(10,10,10,${fillOp})`
          ctx.strokeStyle = `rgba(255,255,255,${strokeOp})`
          ctx.lineWidth = lw
          ctx.beginPath()
          ctx.arc(x, y, r, 0, Math.PI * 2)
          ctx.fill()
          ctx.stroke()
        }
      }
    }

    for (const s of baseNodeStyles) drawNode(s)
    if (topNodeStyle) drawNode(topNodeStyle)
    ctx.globalAlpha = 1

    // Isolated rider with more than one constructor: lay out their career path first, so the
    // labels can keep clear of its arrows, pills and badges; it is drawn over them below.
    const riderPath = typeof filterNodeId === 'string' && filterNodeId.startsWith('r_') ? getRiderPath(filterNodeId) : null
    const pathDrawn = !!(riderPath && riderPath.stops.length > 1)
    const pathLayout = pathDrawn ? layoutRiderPath(riderPath, nodes, k, obstacles, story, story ? $timelinePlay.year : null) : null
    arrowHitList = pathLayout ? pathLayout.arrows : []

    // Labels keep clear of the path and of a riders' title pill during a rider's story.
    const titlePill = storyBeat ? storyTitlePill(nodes, k, story, storyBeat) : null
    // Story pills (the season's champions, then the lens's notes) keep off the constructors and
    // each other; the labels keep off them.
    const lensOn = lensActive()
    const pillBlockList = seasonChampions || lensOn ? pillBlocks(nodes, k, markedNodeIds()) : []
    const champPills = seasonChampions ? seasonChampionPills(nodes, k, pillBlockList) : []
    const notesLayout = lensOn ? layoutStoryNotes(nodes, k, pillBlockList) : []
    const extraRects = [...(titlePill ? [titlePill] : []), ...champPills, ...notesLayout.filter((p) => !p.noPill)]
    const labelAvoid = extraRects.length ? { rects: [...(pathLayout?.rects ?? []), ...extraRects], points: pathLayout?.points ?? [] } : pathLayout
    drawNodeLabels(nodeStyles, k, labelScale, linkRoutes, labelAvoid, topRiderId)

    if (lensOn) drawStoryNotes(notesLayout, k)
    if (seasonChampions) drawSeasonChampions(nodes, k, now, 'over', champPills)
    if (playing) drawPlayChampion(nodes, k, now, 'over')
    if (pathLayout) drawRiderPath(pathLayout, k, now, !!story)
    // Over the path, so a title pill is never covered by a move's seasons pill.
    if (storyBeat) drawStoryMarks(nodes, k, now, story, storyBeat)

    // Single chip per link when rider is hovered or selected: wins and championships for this Rider<->Constructor link only (not totals)
    // Draw after links/nodes/labels so it sits above everything else.
    // Size: fixed screen size from zoom CHIP_ZOOM_ANCHOR (1.5) down to CHIP_ZOOM_SCALE_BELOW (0.6); below 0.6 the chicklet scales with zoom.
    const selectedIsRider = filterNodeId && nodes.some((n) => n.type === 'rider' && n.id === filterNodeId)
    const riderHighlightId = hoveredIsRider ? hoveredNodeId : selectedIsRider ? filterNodeId : null
    // The path card lists wins per stop, and the chips would cover the path's arrows.
    // During a rider's story the career card carries the numbers season by season.
    if (riderHighlightId && !(pathDrawn && riderHighlightId === filterNodeId) && !(story && riderHighlightId === story.id)) {
      const riderNode = nodes.find((n) => n.type === 'rider' && n.id === riderHighlightId)
      if (riderNode) {
        const chipScale = k >= CHIP_ZOOM_SCALE_BELOW
          ? CHIP_ZOOM_ANCHOR / k
          : CHIP_ZOOM_ANCHOR / CHIP_ZOOM_SCALE_BELOW
        const fontPx = TEXT_PX.small / k
        const padding = 8 / k
        const chipH = fontPx + 6 / k
        const gapFromNode = 16 * chipScale
        ctx.font = `${fontPx}px 'Space Mono', monospace`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        for (const { d } of visibleLinks) {
          const src = d.source
          const tgt = d.target
          const riderEnd = src.type === 'rider' ? src : tgt
          const constructorEnd = src.type === 'constructor' ? src : tgt
          if (riderEnd.id !== riderHighlightId) continue
          const conId = constructorEnd.id
          const winsByCon = riderEnd.winsByConstructorInRange || riderEnd.winsByConstructor || {}
          const champsByCon = riderEnd.champsByConstructorInRange || riderEnd.champsByConstructor || {}
          const winsForThisLink = winsByCon[conId] ?? 0
          const champsForThisLink = champsByCon[conId] ?? 0
          const chipText = champsForThisLink > 0
            ? `${winsForThisLink} win${winsForThisLink !== 1 ? 's' : ''} | ${champsForThisLink} Rider champ${champsForThisLink !== 1 ? 's' : ''}.`
            : `${winsForThisLink} win${winsForThisLink !== 1 ? 's' : ''}`
          const chipW = ctx.measureText(chipText).width + padding
          const riderR = riderDrawRadius(riderEnd, k)
          const distFromRider = riderR + gapFromNode + chipW / 2
          // Sit the chip on the link as drawn (it may bend round a node), that far from the rider.
          const route = linkRoutes.get(d) ?? { x1: src.x ?? 0, y1: src.y ?? 0, cx: ((src.x ?? 0) + (tgt.x ?? 0)) / 2, cy: ((src.y ?? 0) + (tgt.y ?? 0)) / 2, x2: tgt.x ?? 0, y2: tgt.y ?? 0, bend: 0 }
          const fromRider = src === riderEnd
          const rx = riderEnd.x ?? 0
          const ry = riderEnd.y ?? 0
          let t = 0
          for (let i = 1; i <= 50; i++) {
            t = i / 50
            const [px, py] = qPoint(route, fromRider ? t : 1 - t)
            if (Math.hypot(px - rx, py - ry) >= distFromRider) break
          }
          const tt = fromRider ? t : 1 - t
          const [cx, cy] = qPoint(route, tt)
          const [tdx, tdy] = qTangent(route, tt)
          let angle = Math.atan2(tdy, tdx)
          if (angle > Math.PI / 2) angle -= Math.PI
          else if (angle < -Math.PI / 2) angle += Math.PI
          const boxLeft = cx - chipW / 2
          const boxTop = cy - chipH / 2
          const chipInTimeframe = linkInTimeframe(d)
          ctx.fillStyle = 'rgba(20,20,28,0.92)'
          ctx.strokeStyle = chipInTimeframe ? 'rgba(255,255,255,0.4)' : 'rgba(255,255,255,0.27)'
          ctx.lineWidth = 1 * chipScale
          ctx.save()
          ctx.translate(cx, cy)
          ctx.rotate(angle)
          ctx.translate(-cx, -cy)
          ctx.beginPath()
          roundRect(ctx, boxLeft, boxTop, chipW, chipH, 4 * chipScale)
          ctx.fill()
          ctx.stroke()
          ctx.fillStyle = chipInTimeframe ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.63)'
          ctx.fillText(chipText, cx, cy)
          ctx.restore()
        }
      }
    }

    // Play mode: show current year and era at top center (screen space)
    if ($timelinePlay?.active && $timelinePlay?.year != null) {
      ctx.save()
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      // Below any toolbar row that crosses the middle of the chart, so the year is never covered.
      let topY = 20
      if (canvasEl && chartAreaEl) {
        const cr = canvasEl.getBoundingClientRect()
        for (const el of chartAreaEl.querySelectorAll('.net-chart-controls')) {
          const b = el.getBoundingClientRect()
          if (b.height && b.left - cr.left < W / 2 + 140 && b.right - cr.left > W / 2 - 140) topY = Math.max(topY, b.bottom - cr.top + 14)
        }
      }
      const fontFamily = cssVar('--font-mono') || "'Space Mono', 'Courier New', monospace"
      ctx.textAlign = 'center'
      ctx.textBaseline = 'top'
      ctx.font = `bold 1.6rem ${fontFamily}`
      ctx.fillStyle = 'rgba(255, 255, 255, 0.7)'
      ctx.fillText(String($timelinePlay.year), W / 2, topY)
      const eraLabel = $timelinePlay.year >= 2002 ? 'MotoGP era' : 'Pre-MotoGP era'
      ctx.font = `0.875rem ${fontFamily}`
      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)'
      ctx.fillText(eraLabel, W / 2, topY + 32)
      // The season's constructors' champion: brand-colour swatch and name.
      const champNode = playChampion.id ? simulation.nodes().find((d) => d.type === 'constructor' && d.id === playChampion.id) : null
      const champName = champNode?.label ?? allConstructors.find((c) => c.id === playChampion.id)?.name
      if (champName) {
        const champColor = champNode?.color ?? allConstructors.find((c) => c.id === playChampion.id)?.color ?? DRAW_WHITE
        const a = easeInOut(Math.min(1, Math.max(0, (performance.now() - playChampion.since) / PLAY_CHAMPION_FADE_MS)))
        ctx.font = `0.8125rem ${fontFamily}`
        const label = `${champName} · constructors' champion`
        const sw = 10
        const tw = ctx.measureText(label).width
        const x0 = W / 2 - (sw + 8 + tw) / 2
        const cy = topY + 60
        ctx.globalAlpha = a
        ctx.fillStyle = champColor
        ctx.beginPath()
        ctx.roundRect(x0, cy - sw / 2, sw, sw, 2)
        ctx.fill()
        ctx.fillStyle = 'rgba(255, 255, 255, 0.85)'
        ctx.textAlign = 'left'
        ctx.textBaseline = 'middle'
        ctx.fillText(label, x0 + sw + 8, cy + 1)
        ctx.globalAlpha = 1
        ctx.textAlign = 'center'
        ctx.textBaseline = 'top'
      }
      // Progress through the selected seasons, moving continuously between season steps.
      const { rangeStart: ps, rangeEnd: pe, year: py, stepMs } = $timelinePlay
      if (ps != null && pe != null) {
        const seasons = pe - ps + 1
        const within = Math.min(1, (performance.now() - playStepStart) / (stepMs ?? 600))
        const frac = Math.min(1, (py - ps + (py >= pe ? 1 : within)) / seasons)
        const barW = 160
        const barY = topY + 82
        ctx.fillStyle = 'rgba(255, 255, 255, 0.15)'
        ctx.fillRect(W / 2 - barW / 2, barY, barW, 2)
        ctx.fillStyle = 'rgba(255, 255, 255, 0.75)'
        ctx.fillRect(W / 2 - barW / 2, barY, barW * frac, 2)
        ctx.font = `0.75rem ${fontFamily}`
        ctx.fillStyle = 'rgba(255, 255, 255, 0.35)'
        ctx.textBaseline = 'middle'
        ctx.textAlign = 'right'
        ctx.fillText(String(ps), W / 2 - barW / 2 - 8, barY + 1)
        ctx.textAlign = 'left'
        ctx.fillText(String(pe), W / 2 + barW / 2 + 8, barY + 1)
      }
      ctx.restore()
    }

    ctx.restore()
  }

  /** Theme variables, read once: getComputedStyle every frame was a needless style lookup. */
  const cssVarCache = new Map()
  function cssVar(name) {
    if (!cssVarCache.has(name)) {
      cssVarCache.set(name, typeof document !== 'undefined' ? getComputedStyle(document.documentElement).getPropertyValue(name).trim() : '')
    }
    return cssVarCache.get(name)
  }

  function getCanvasPoint(event) {
    if (!canvasEl) return null
    const rect = canvasEl.getBoundingClientRect()
    const x = (event.clientX - rect.left) * (canvasEl.width / rect.width)
    const y = (event.clientY - rect.top) * (canvasEl.height / rect.height)
    return zoomTransform.invert([x, y])
  }

  function getNodeAt(graphX, graphY) {
    if (!simulation) return null
    const nodes = simulation.nodes()
    let best = null
    let bestDist = Infinity
    for (const d of nodes) {
      const x = d.x ?? 0
      const y = d.y ?? 0
      // Small rider discs keep a hit target of at least 7px on screen.
      const r = d.type === 'constructor'
        ? Math.max(getNodeRadius(d), getRacesRadius(d))
        : Math.max(riderDrawRadius(d, zoomTransform.k), 7 / zoomTransform.k)
      const dist = Math.hypot(graphX - x, graphY - y)
      if (dist <= r && dist < bestDist) {
        bestDist = dist
        best = d
      }
    }
    return best
  }

  /** Above zoom threshold: fixed size (11). Below: scale with node radius so clickable area keeps ratio when zoomed out */
  function getRidersButtonRadius(nodeR) {
    if (zoomTransform.k >= RIDERS_BUTTON_ZOOM_THRESHOLD) return 11
    return Math.max(6, nodeR * 0.4)
  }






  /**
   * Tooltip card for a node (graphTooltips.js). Figures cover the range in view; while Play runs,
   * the seasons from the start of the range up to the year being played.
   */
  function getTooltipContent(node) {
    const play = $timelinePlay
    const playing = !!(play?.active && play.year != null)
    const scope = {
      from: playing ? (play.rangeStart ?? rangeMin) : rangeMin,
      to: playing ? play.year : rangeMax,
      playYear: playing ? play.year : null,
      currentYear: CURRENT_YEAR,
    }
    const fallback = { html: `<div class="tt-name">${node.label ?? node.name ?? node.id}</div>`, kind: node.type === 'constructor' ? 'constructor' : 'rider', accent: node.color || 'var(--accent)' }
    if (node.type === 'constructor') return constructorTooltip(node, scope) ?? fallback
    const highlightId = filterNodeId && constructors.some((c) => c.id === filterNodeId) ? filterNodeId : ''
    return riderTooltip(node, { ...scope, selected: selectedManufacturerIds.length > 0 ? selectedManufacturerIdSet : null, highlightId }) ?? fallback
  }

  // --- Hovering a line: a rider's link to a constructor, or a move on a rider's career path. ---
  /** @type {{ d?: object, arrowKey?: string } | null} */
  let hoveredLink = null
  let linkHitList = []
  /** @type {Map<object, any>} */
  let linkHitRoutes = new Map()
  let arrowHitList = []

  /** Distance from (x, y) to a route (sampled), or Infinity when outside its padded box. */
  function routeDistance(r, x, y, tol) {
    const minX = Math.min(r.x1, r.x2, r.cx) - tol
    const maxX = Math.max(r.x1, r.x2, r.cx) + tol
    const minY = Math.min(r.y1, r.y2, r.cy) - tol
    const maxY = Math.max(r.y1, r.y2, r.cy) + tol
    if (x < minX || x > maxX || y < minY || y > maxY) return Infinity
    const pts = routePoints(r, 6 / zoomTransform.k)
    let best = Infinity
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1]
      const [bx, by] = pts[i]
      const dx = bx - ax
      const dy = by - ay
      const len2 = dx * dx + dy * dy || 1
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2))
      best = Math.min(best, Math.hypot(x - (ax + t * dx), y - (ay + t * dy)))
    }
    return best
  }

  /** The move arrow or link under (gx, gy): arrows (and their seasons pills) first. */
  function getLineAt(gx, gy) {
    const tol = 6 / zoomTransform.k
    for (const a of arrowHitList) {
      const p = a.pill?.r
      if (p && gx >= p.x0 && gx <= p.x1 && gy >= p.y0 && gy <= p.y1) return { arrowKey: a.key, arrow: a }
    }
    let best = null
    for (const a of arrowHitList) {
      const dist = routeDistance(a.route, gx, gy, tol)
      if (dist <= tol && (!best || dist < best.dist)) best = { arrowKey: a.key, arrow: a, dist }
    }
    if (best) return best
    for (const d of linkHitList) {
      const s = d.source
      const t = d.target
      if (s?.x == null || t?.x == null) continue
      const r = linkHitRoutes.get(d) ?? { x1: s.x, y1: s.y, cx: (s.x + t.x) / 2, cy: (s.y + t.y) / 2, x2: t.x, y2: t.y }
      const dist = routeDistance(r, gx, gy, tol)
      if (dist <= tol && (!best || dist < best.dist)) best = { d, dist }
    }
    return best
  }

  let linkTipTimer = null
  function setHoveredLink(hit, event) {
    const same = hit && hoveredLink && (hit.arrowKey ? hit.arrowKey === hoveredLink.arrowKey : hit.d === hoveredLink.d)
    if (same) return
    hoveredLink = hit ? { d: hit.d, arrowKey: hit.arrowKey } : null
    if (linkTipTimer) clearTimeout(linkTipTimer)
    linkTipTimer = null
    hideNodeTooltip()
    scheduleDraw()
    if (!hit) return
    const warm = performance.now() - tooltipClosedAt < TOOLTIP_WARM_WINDOW_MS
    const at = { clientX: event.clientX, clientY: event.clientY }
    linkTipTimer = setTimeout(() => {
      linkTipTimer = null
      if (!hoveredLink || draggingNode) return
      const tip = hit.arrow ? arrowTip(hit.arrow) : linkTip(hit.d)
      if (!tip) return
      const rect = canvasEl?.getBoundingClientRect()
      showTooltip(tip.html, at, {
        kind: tip.kind,
        accent: tip.accent,
        badge: tip.badge,
        anchorX: at.clientX + 10,
        anchorY: at.clientY,
        bounds: rect ? { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom } : null,
        avoidRects: [{ left: at.clientX - 12, top: at.clientY - 12, right: at.clientX + 12, bottom: at.clientY + 12 }],
      })
      tooltipOpen = true
    }, warm ? TOOLTIP_WARM_DELAY_MS : TOOLTIP_DELAY_MS)
  }

  function linkTip(d) {
    const rider = d.source?.type === 'rider' ? d.source : d.target
    const con = d.source?.type === 'constructor' ? d.source : d.target
    if (!rider || !con) return null
    const play = $timelinePlay
    const playing = !!(play?.active && play.year != null)
    const scope = { from: playing ? (play.rangeStart ?? rangeMin) : rangeMin, to: playing ? play.year : rangeMax, playYear: playing ? play.year : null }
    return linkTooltip(rider, con, scope, { lineStyle: d.lineStyle })
  }

  function arrowTip(a) {
    return moveTooltip(a.path, a.from, a.to, a.text)
  }

  function handleCanvasPointer(event) {
    if (draggingNode) return
    const pt = getCanvasPoint(event)
    if (!pt) return
    const [gx, gy] = pt
    const node = getNodeAt(gx, gy)
    if (node && nodeOpacity(node) === 1) {
      canvasEl.style.cursor = 'pointer'
      if (hoveredLink) setHoveredLink(null, event)
      if (hoveredNodeId !== node.id) {
        hoveredNodeId = node.id
        hoveredConstructor = node.type === 'constructor' ? { id: node.id, label: node.label } : null
        if (hoveredConstructorTimeout) clearTimeout(hoveredConstructorTimeout)
        hoveredConstructorTimeout = null
        // The node and its links light up at once; the card follows after a short pause.
        queueNodeTooltip(node, event)
        scheduleDraw()
      }
      return
    }
    // A line under the pointer (when no node is): its card after the usual pause.
    const line = getLineAt(gx, gy)
    canvasEl.style.cursor = line ? 'help' : 'default'
    if (line) {
      if (hoveredNodeId != null) leaveHoveredNode()
      setHoveredLink(line, event)
      return
    }
    if (hoveredLink) setHoveredLink(null, event)
    // Over empty space: act only when leaving a node, not on every mouse move (each one used to
    // redraw the whole graph and reset the tooltip).
    if (hoveredNodeId == null) return
    leaveHoveredNode()
  }

  function leaveHoveredNode() {
    hideNodeTooltip()
    hoveredNodeId = null
    if (hoveredConstructorTimeout) clearTimeout(hoveredConstructorTimeout)
    hoveredConstructorTimeout = setTimeout(() => {
      hoveredConstructor = null
      scheduleDraw()
    }, 2000)
    scheduleDraw()
  }

  /**
   * Tooltip delay: the card shows once the pointer rests on a node, so sweeping across the graph
   * doesn't flash a card for every node passed. Moving straight from one card to the next node
   * waits less, as the reader is already reading cards.
   */
  const TOOLTIP_DELAY_MS = 360
  const TOOLTIP_WARM_DELAY_MS = 160
  const TOOLTIP_WARM_WINDOW_MS = 500
  let tooltipTimer = null
  let tooltipOpen = false
  let tooltipClosedAt = -Infinity

  function queueNodeTooltip(node, event) {
    const warm = tooltipOpen || performance.now() - tooltipClosedAt < TOOLTIP_WARM_WINDOW_MS
    hideNodeTooltip()
    const at = { clientX: event.clientX, clientY: event.clientY }
    tooltipTimer = setTimeout(() => {
      tooltipTimer = null
      if (hoveredNodeId !== node.id || draggingNode) return
      showNodeTooltip(node, at)
    }, warm ? TOOLTIP_WARM_DELAY_MS : TOOLTIP_DELAY_MS)
  }

  function hideNodeTooltip() {
    if (tooltipTimer) clearTimeout(tooltipTimer)
    tooltipTimer = null
    if (!tooltipOpen) return
    hideTooltip()
    tooltipOpen = false
    tooltipClosedAt = performance.now()
  }

  /** The node's card, placed beside it, clear of the node and its links. */
  function showNodeTooltip(node, event) {
    const tip = getTooltipContent(node)
    const rect = canvasEl?.getBoundingClientRect()
    let anchorX = event.clientX
    let anchorY = event.clientY
    let avoidSegments = null
    let avoidRects = null
    let around = null
    if (rect && node.x != null && node.y != null && canvasEl?.width && canvasEl?.height) {
      const sx = rect.width / canvasEl.width
      const sy = rect.height / canvasEl.height
      if (node.type === 'constructor') {
        const outerR = getRacesRadius(node)
        const [cx, cy] = zoomTransform.apply([node.x + outerR, node.y])
        anchorX = rect.left + cx * sx + 2
        anchorY = rect.top + cy * sy
      } else {
        const outerR = riderDrawRadius(node, zoomTransform.k)
        const [cx, cy] = zoomTransform.apply([node.x + outerR, node.y])
        anchorX = rect.left + cx * sx + 2
        anchorY = rect.top + cy * sy
      }

      // Node bounding rects (in client px): the card goes beside the hovered node and never over
      // it, nor over the selected node when that is another one.
      const boxOf = (n) => {
        const r = n.type === 'constructor'
          ? Math.max(getNodeRadius(n), getRacesRadius(n))
          : riderDrawRadius(n, zoomTransform.k)
        const halfW = r * zoomTransform.k * sx
        const halfH = r * zoomTransform.k * sy
        const pad = 6
        const [ncx, ncy] = zoomTransform.apply([n.x, n.y])
        const x = rect.left + ncx * sx
        const y = rect.top + ncy * sy
        return { left: x - halfW - pad, top: y - halfH - pad, right: x + halfW + pad, bottom: y + halfH + pad }
      }
      around = boxOf(node)
      avoidRects = [around]
      const selected = filterNodeId && filterNodeId !== node.id
        ? simulation?.nodes().find((n) => n.id === filterNodeId)
        : null
      if (selected && selected.x != null && selected.y != null) avoidRects.push(boxOf(selected))

      // Connection segments (in client px) to help the tooltip avoid covering lines.
      // Limit count to keep it cheap on big constructors.
      try {
        const edgeData = simulation?.force('link')?.links?.() || []
        const segs = []
        const MAX_SEGS = 40
        for (const l of edgeData) {
          const s = l.source
          const t = l.target
          const sid = s?.id
          const tid = t?.id
          if (sid !== node.id && tid !== node.id) continue
          if (s?.x == null || s?.y == null || t?.x == null || t?.y == null) continue
          const [sxg, syg] = zoomTransform.apply([s.x, s.y])
          const [txg, tyg] = zoomTransform.apply([t.x, t.y])
          segs.push({
            x1: rect.left + sxg * sx,
            y1: rect.top + syg * sy,
            x2: rect.left + txg * sx,
            y2: rect.top + tyg * sy,
          })
          if (segs.length >= MAX_SEGS) break
        }
        avoidSegments = segs.length ? segs : null
      } catch (e) {
        avoidSegments = null
      }
    }
    showTooltip(tip.html, event, {
      kind: tip.kind,
      accent: tip.accent,
      badge: tip.badge,
      anchorX,
      anchorY,
      bounds: rect ? { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom } : null,
      avoidSegments,
      avoidRects,
      around,
    })
    tooltipOpen = true
  }

  function handleCanvasLeave() {
    if (draggingNode) return
    if (linkTipTimer) clearTimeout(linkTipTimer)
    linkTipTimer = null
    if (hoveredLink) {
      hoveredLink = null
      scheduleDraw()
    }
    hideNodeTooltip()
    hoveredNodeId = null
    if (hoveredConstructorTimeout) clearTimeout(hoveredConstructorTimeout)
    hoveredConstructorTimeout = setTimeout(() => {
      hoveredConstructor = null
      scheduleDraw()
    }, 2000)
    if (canvasEl) canvasEl.style.cursor = 'default'
    scheduleDraw()
  }

  function handleCanvasMousedown(event) {
    if (event.button !== 0 || !canvasEl || !simulation) return
    const pt = getCanvasPoint(event)
    if (!pt) return
    const node = getNodeAt(pt[0], pt[1])
    if (!node) return
    event.preventDefault()
    event.stopPropagation()
    draggingNode = node
    dragRoutesLive = nodesInView() <= ROUTE_DRAG_MAX_NODES
    hideNodeTooltip()
    dragStart = { x: event.clientX, y: event.clientY }
    dragMoved = false
    node.fx = node.x
    node.fy = node.y
    // No reheating while dragging: only the dragged node moves, so every frame stays cheap.
    window.addEventListener('mousemove', handleDragMove)
    window.addEventListener('mouseup', handleDragEnd)
  }

  /** Nodes shown inside the chart at the current zoom and pan. */
  function nodesInView() {
    if (!simulation) return 0
    const x0 = zoomTransform.invertX(0)
    const x1 = zoomTransform.invertX(W)
    const y0 = zoomTransform.invertY(0)
    const y1 = zoomTransform.invertY(H)
    let n = 0
    for (const d of simulation.nodes()) {
      if (d.x == null || d.x < x0 || d.x > x1 || d.y < y0 || d.y > y1) continue
      if (nodeOpacity(d) > 0.15) n++
    }
    return n
  }

  function handleDragMove(event) {
    if (!draggingNode || !canvasEl) return
    // A few pixels of wobble is still a click; past that it is a drag and won't select the node.
    if (!dragMoved && dragStart && Math.hypot(event.clientX - dragStart.x, event.clientY - dragStart.y) > 4) dragMoved = true
    const pt = getCanvasPoint(event)
    if (pt) {
      // Move the node itself, not only its pin: a settled layout runs no ticks to carry it there.
      draggingNode.fx = draggingNode.x = pt[0]
      draggingNode.fy = draggingNode.y = pt[1]
      draggingNode.vx = 0
      draggingNode.vy = 0
      scheduleDraw()
    }
  }

  function handleDragEnd() {
    if (!draggingNode) return
    window.removeEventListener('mousemove', handleDragMove)
    window.removeEventListener('mouseup', handleDragEnd)
    draggingNode = null
    // A short, gentle settle so the neighbours make room round the node where it was dropped.
    if (dragMoved) simulation.alpha(Math.max(simulation.alpha(), 0.035)).restart()
    scheduleDraw()
  }

  /** Click a node to isolate it and its links; click it again to clear. Dragging doesn't select. */
  function handleCanvasClick(event) {
    if (dragMoved) {
      dragMoved = false
      return
    }
    // The second click of a double-click would undo the first.
    if (event.detail > 1) return
    const pt = getCanvasPoint(event)
    if (!pt) return
    const [gx, gy] = pt
    const node = getNodeAt(gx, gy)
    if (!node) {
      // Empty space closes the profile drawer, if open.
      if (panelConstructor) closeRidersPanel()
      return
    }
    event.preventDefault()
    event.stopPropagation()
    // With the profile drawer open, a constructor click shows that constructor's profile.
    if (panelConstructor && node.type === 'constructor') {
      if (panelConstructor.id !== node.id) openRidersPanel({ id: node.id, label: node.label })
      if (filterNodeId !== node.id) {
        filterNodeIdStore.set(node.id)
        filterNodeId = node.id
        connectedToFilter = getConnectedNodeIds(node.id)
        scheduleDraw()
      }
      return
    }
    if (panelConstructor) closeRidersPanel()
    if (filterNodeId === node.id) {
      resetFilter()
      return
    }
    filterNodeIdStore.set(node.id)
    filterNodeId = node.id
    connectedToFilter = getConnectedNodeIds(node.id)
    scheduleDraw()
  }

  function resetView() {
    if (!canvasEl) return
    zoomToScale(0.65)
  }

  function zoomToScale(scale) {
    if (!canvasEl || !zoomBehavior) return
    const t = d3.zoomIdentity
      .translate((1 - scale) * W / 2, (1 - scale) * H / 2)
      .scale(scale)
    d3.select(canvasEl)
      .transition().duration(500)
      .call(zoomBehavior.transform, t)
    if (simulation) {
      // Only nodes pinned by dragging need the layout to run again; otherwise just zoom.
      let pinned = false
      for (const n of simulation.nodes()) {
        if (n.fx != null || n.fy != null) pinned = true
        n.fx = null
        n.fy = null
      }
      if (pinned) simulation.alpha(0.2).restart()
    }
    scheduleDraw()
  }

  const ZOOM_MIN = 0.2
  const ZOOM_MAX = 4
  const ZOOM_STEP = 0.2

  function zoomIn() {
    if (!canvasEl || !zoomBehavior) return
    const newK = Math.min(ZOOM_MAX, zoomTransform.k + ZOOM_STEP)
    zoomScaleDisplay = newK
    const [cx, cy] = zoomTransform.invert([W / 2, H / 2])
    const newT = d3.zoomIdentity.translate(W / 2 - cx * newK, H / 2 - cy * newK).scale(newK)
    d3.select(canvasEl).transition().duration(200).call(zoomBehavior.transform, newT)
    scheduleDraw()
  }

  function zoomOut() {
    if (!canvasEl || !zoomBehavior) return
    const newK = Math.max(ZOOM_MIN, zoomTransform.k - ZOOM_STEP)
    zoomScaleDisplay = newK
    const [cx, cy] = zoomTransform.invert([W / 2, H / 2])
    const newT = d3.zoomIdentity.translate(W / 2 - cx * newK, H / 2 - cy * newK).scale(newK)
    d3.select(canvasEl).transition().duration(200).call(zoomBehavior.transform, newT)
    scheduleDraw()
  }

  function resetFilter() {
    filterNodeIdStore.set(null)
    filterNodeId = null
    connectedToFilter = null
    scheduleDraw()
  }

  let isFullscreen = $state(false)
  /** Called when exiting fullscreen to re-measure and redraw so layout fits viewport */
  let requestChartResize = () => {}
  let fullscreenExitScrollGuardCleanup = null

  function toggleFullscreen() {
    if (!containerEl) return
    const inFs = document.fullscreenElement ?? document.webkitFullscreenElement
    if (!inFs) {
      const req = containerEl.requestFullscreen ?? containerEl.webkitRequestFullscreen
      req?.call(containerEl).catch(() => {})
    } else {
      const exit = document.exitFullscreen ?? document.webkitExitFullscreen
      exit?.call(document)
    }
  }

  function resetPageScroll() {
    window.scrollTo(0, 0)
    document.documentElement.scrollTop = 0
    document.documentElement.scrollLeft = 0
    document.body.scrollTop = 0
    document.body.scrollLeft = 0
    const main = containerEl?.closest?.('.main')
    if (main) {
      main.scrollTop = 0
      main.scrollLeft = 0
    }
  }

  function onFullscreenChange() {
    const nowFullscreen = !!(document.fullscreenElement ?? document.webkitFullscreenElement)
    if (!nowFullscreen) {
      const main = containerEl?.closest?.('.main')
      // 1) Lock scroll immediately so browser cannot apply offset when fullscreen element is restored to layout
      const prevMainOverflow = main?.style?.overflow
      const prevBodyOverflow = document.body.style.overflow
      const prevHtmlOverflow = document.documentElement.style.overflow
      if (main) main.style.overflow = 'hidden'
      document.body.style.overflow = 'hidden'
      document.documentElement.style.overflow = 'hidden'

      resetPageScroll()
      requestChartResize()

      // 2) Scroll guard: force scroll back to 0 for a short period so we win over any late browser scroll
      function forceScrollZero() {
        resetPageScroll()
      }
      const guardDuration = 600
      const guardInterval = setInterval(forceScrollZero, 16) // ~60fps for 600ms
      fullscreenExitScrollGuardCleanup = () => {
        clearInterval(guardInterval)
        if (main) main.style.overflow = prevMainOverflow ?? ''
        document.body.style.overflow = prevBodyOverflow ?? ''
        document.documentElement.style.overflow = prevHtmlOverflow ?? ''
      }
      setTimeout(() => {
        if (fullscreenExitScrollGuardCleanup) {
          fullscreenExitScrollGuardCleanup()
          fullscreenExitScrollGuardCleanup = null
        }
      }, guardDuration)

      // 3) After layout settles, reset scroll again and unlock (overflow restored by guard cleanup)
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          resetPageScroll()
          requestChartResize()
        })
      })
      ;[50, 100, 200, 400].forEach((ms) => setTimeout(resetPageScroll, ms))
    }
    isFullscreen = nowFullscreen
  }

  let ridersPanelTab = $state('overlay')
  let panelProfile = $state(null)

  function openRidersPanel(con) {
    panelConstructor = con
    panelProfile = constructors.find((c) => c.id === con.id) || null
    panelRiders = getRidersForConstructor(con.id)
    ridersPanelTab = 'overlay'
    explorerConstructor.set(con.id)
    // The profile drawer covers the chart's right: bring the constructor into the part left open.
    setTimeout(() => panBesideDrawer(con.id), 60)
  }

  /** Pans (no zoom) so a constructor sits in the chart's open part, between the cards and the drawer. */
  function panBesideDrawer(id) {
    if (!canvasEl || !zoomBehavior || !simulation || panelConstructor?.id !== id) return
    const drawer = chartAreaEl?.querySelector('.cp-overlay')
    const n = simulation.nodes().find((d) => d.id === id)
    if (!drawer || !n || n.x == null) return
    const cards = chartAreaEl.querySelector('.net-story-cards')
    const left = cards && cards.offsetWidth && cards.offsetHeight ? cards.offsetLeft + cards.offsetWidth + 16 : 16
    const right = drawer.offsetLeft - 16
    if (right - left < 160) return
    const sx = zoomTransform.applyX(n.x)
    const sy = zoomTransform.applyY(n.y)
    // Leave it be when it already sits well inside the open part: its riders fan out around it.
    const margin = (right - left) * 0.25
    if (sx >= left + margin && sx <= right - margin && sy >= 120 && sy <= H - 120) return
    const tx = (left + right) / 2
    const ty = Math.min(H - 120, Math.max(120, sy))
    const t = d3.zoomIdentity.translate(zoomTransform.x + (tx - sx), zoomTransform.y + (ty - sy)).scale(zoomTransform.k)
    d3.select(canvasEl).transition().duration(450).ease(d3.easeCubicInOut).call(zoomBehavior.transform, t)
  }

  function closeRidersPanel() {
    panelConstructor = null
    panelProfile = null
    panelRiders = []
    explorerConstructor.set(null)
  }

  // Riders panel follows the shared store, so a URL (or back/forward) can open or close it.
  $effect(() => {
    const id = $explorerConstructor
    untrack(() => {
      if (!id) {
        if (panelConstructor) closeRidersPanel()
        return
      }
      if (panelConstructor?.id === id) return
      const con = constructors.find((c) => c.id === id) ?? allConstructors.find((c) => c.id === id)
      if (!con) {
        explorerConstructor.set(null)
        return
      }
      openRidersPanel({ id, label: con.name })
    })
  })

  onMount(() => {
    document.addEventListener('fullscreenchange', onFullscreenChange)
    document.addEventListener('webkitfullscreenchange', onFullscreenChange)
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange)
      document.removeEventListener('webkitfullscreenchange', onFullscreenChange)
      if (fullscreenExitScrollGuardCleanup) {
        fullscreenExitScrollGuardCleanup()
        fullscreenExitScrollGuardCleanup = null
      }
    }
  })

  onMount(() => {
    function getSize() {
      const el = chartAreaEl || containerEl
      if (!el) return { W: 900, H: 600 }
      const rect = el.getBoundingClientRect()
      return {
        W: Math.max(300, Math.round(rect.width || el.clientWidth || 900)),
        H: Math.max(300, Math.round(rect.height || el.clientHeight || 600))
      }
    }

    function initSize() {
      const size = getSize()
      W = size.W
      H = size.H
    }

    if (!canvasEl) return
    ctx = canvasEl.getContext('2d')
    initSize()
    canvasEl.width = W
    canvasEl.height = H
    canvasEl.style.display = 'block'

    const constructorNodes = constructors.map(c => ({
      id: c.id, label: c.name, wins: c.wins, races: c.races, champion: c.champion, champs: c.champs ?? 0, champsInRange: c.champsInRange ?? 0, color: c.color, colorDark: c.colorDark, strokeColor: c.strokeColor, type: 'constructor',
    }))
    const riderNodes = riders.map(r => ({ ...r, type: 'rider' }))
    const allNodes = [...constructorNodes, ...riderNodes]
    // Back on the explorer in this visit: place the nodes where they settled last time.
    const restoredLayout = loadLayout(layoutKeyFor(dataRangeMin, dataRangeMax, allNodes.length), allNodes, W / 2, H / 2)
    // Same shape as the range effect builds: Play filters links by their years.
    const edgeData = effectiveLinks.map(l => ({
      source: l.source,
      target: l.target,
      lineStyle: l.lineStyle,
      ...(l.years != null && { years: l.years })
    }))

    zoomBehavior = d3.zoom().scaleExtent([0.2, 4])
      .filter((event) => {
        // We handle double-click ourselves (clear selection, zoom to 0.5); prevent D3 from zooming in
        if (event.type === 'dblclick') return false
        // Allow pan only when not over a node, so drag can rearrange nodes
        if (event.type === 'mousedown' && event.button === 0) {
          const pt = getCanvasPoint(event)
          if (pt && getNodeAt(pt[0], pt[1])) return false
        }
        return true
      })
      .on('zoom', (e) => {
        zoomTransform = e.transform
        zoomScaleDisplay = e.transform.k
        scheduleDraw()
      })
    d3.select(canvasEl).call(zoomBehavior)
    // Start zoomed out a bit so the graph fits the view instead of feeling zoomed in
    const initialScale = 0.65
    const initialTransform = d3.zoomIdentity
      .translate((1 - initialScale) * W / 2, (1 - initialScale) * H / 2)
      .scale(initialScale)
    d3.select(canvasEl).call(zoomBehavior.transform, initialTransform)
    zoomTransform = initialTransform
    zoomScaleDisplay = initialScale

    // Run on our frame loop, not d3's timer: every restart() (range change, reset, resize) goes there.
    simulation = createLayout(allNodes, edgeData, W / 2, H / 2)
    simulation.restart = () => {
      runLayout()
      return simulation
    }
    if (restoredLayout) simulation.alpha(0)
    runLayout()

    // Manual drag (capture phase so we grab the node before zoom can pan)
    canvasEl.addEventListener('mousedown', handleCanvasMousedown, true)

    canvasEl.addEventListener('mousemove', handleCanvasPointer)
    canvasEl.addEventListener('mouseleave', handleCanvasLeave)
    canvasEl.addEventListener('click', handleCanvasClick)

    let resizeTimeout = null
    function onResize() {
      const size = getSize()
      if (size.W === W && size.H === H) return
      // A new size only moves the centre: shift the layout to it, no need to run it again.
      shiftLayout((size.W - W) / 2, (size.H - H) / 2)
      W = size.W
      H = size.H
      canvasEl.width = W
      canvasEl.height = H
      simulation.force('center', d3.forceCenter(W / 2, H / 2))
      scheduleDraw()
    }

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        // Gone already (left the explorer within two frames): nothing to size.
        if (!canvasEl || !simulation) return
        const prevW = W
        const prevH = H
        initSize()
        canvasEl.width = W
        canvasEl.height = H
        simulation.force('center', d3.forceCenter(W / 2, H / 2))
        if (restoredLayout) shiftLayout((W - prevW) / 2, (H - prevH) / 2)
        else simulation.alpha(0.5).restart()
        sizeReady = true
        draw()
      })
    })

    const ro = new ResizeObserver(() => {
      if (resizeTimeout) clearTimeout(resizeTimeout)
      resizeTimeout = setTimeout(() => {
        resizeTimeout = null
        onResize()
      }, 100)
    })
    ro.observe(chartAreaEl || containerEl)

    requestChartResize = () => {
      const el = chartAreaEl || containerEl
      if (el) void el.offsetHeight /* force reflow so layout is up to date */
      requestAnimationFrame(() => {
        onResize()
      })
    }

    return () => {
      if (resizeTimeout) clearTimeout(resizeTimeout)
      if (routeRefreshTimer) clearTimeout(routeRefreshTimer)
      ro.disconnect()
      canvasEl.removeEventListener('mousedown', handleCanvasMousedown, true)
      canvasEl.removeEventListener('mousemove', handleCanvasPointer)
      canvasEl.removeEventListener('mouseleave', handleCanvasLeave)
      canvasEl.removeEventListener('click', handleCanvasClick)
      window.removeEventListener('mousemove', handleDragMove)
      window.removeEventListener('mouseup', handleDragEnd)
      stopLayout()
      simulation.stop()
    }
  })
</script>

<div class="net-section" class:maximize={maximizeChart}>
  {#if !maximizeChart}
    <SectionHeader moduleId="04" title="Rider–Constructor Network"
      subtitle="Multi-manufacturer riders · node size = championships · drag to rearrange (stays until reset) · scroll to zoom · click a node to isolate it">
    </SectionHeader>
  {/if}
  <div class="net-layout">
    <div class="net-wrap" bind:this={containerEl}>
      <!-- Chart row: overlay panel + chart area (panel bottom = top of timeline) -->
      <div class="net-chart-row">
        <!-- Filter overlay: inside net-wrap so visible in fullscreen; height = chart row only -->
        <aside class="net-filter-aside" class:open={filterPanelOpen}>
          {#if filterPanelOpen}
            <div class="net-filter-panel">
              <div class="net-filter-head">
                <header class="net-filter-panel-header">
                  <h2 class="net-filter-panel-title">Filter data</h2>
                  <button type="button" class="net-filter-panel-close" onclick={() => filterPanelOpen = false} aria-label="Close filter panel">
                    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18"/><path d="M6 6l12 12"/></svg>
                  </button>
                </header>
                <p class="net-filter-result" aria-live="polite">
                  Showing <strong>{shownConstructorCount}</strong> of {constructors.length} constructors
                  and <strong>{shownRiderCount}</strong> of {riders.length} riders, {seasonsText}
                </p>
                {#if filtersMatchNothing}
                  <p class="net-filter-warn">Nothing matches all of these, so the graph shows everyone. Remove a filter.</p>
                {/if}
                {#if activeFilters.length}
                  <div class="net-filter-chips" role="group" aria-label="Filters in use">
                    {#each activeFilters as f (f.key)}
                      <button type="button" class="net-filter-chip" onclick={() => clearFilter(f)} aria-label="Remove filter: {f.label}" title="Remove">
                        {f.label}<span class="net-filter-chip-x" aria-hidden="true">×</span>
                      </button>
                    {/each}
                    {#if activeFilters.length > 1}
                      <button type="button" class="net-filter-clear-all" onclick={resetAllFilters}>Clear all</button>
                    {/if}
                  </div>
                {/if}
              </div>

      <div class="net-panel-section">
        <div class="net-panel-section-title">Quick picks</div>
        <div class="net-chip-row" role="group" aria-label="Quick picks">
          {#each QUICK_PICKS as q (q.key)}
            <button type="button" class="net-chip" class:on={quickPickOn(q.key)} aria-pressed={quickPickOn(q.key)} title={q.hint} onclick={() => toggleQuickPick(q.key)}>{q.label}</button>
          {/each}
        </div>
      </div>

      <div class="net-panel-section">
        <label for="net-search-input-sidebar" class="net-panel-section-title net-panel-section-label">Find</label>
        <div class="net-search net-search-btn-style net-panel-search">
          <input
            id="net-search-input-sidebar"
            type="search"
            class="net-search-input"
            placeholder="Rider or constructor…"
            bind:value={searchQuery}
            autocomplete="off"
            aria-label="Find a rider or constructor"
          />
          {#if searchQuery}
            <button type="button" class="net-search-clear" onclick={() => searchQuery = ''} aria-label="Clear search">
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18"/><path d="M6 6l12 12"/></svg>
            </button>
          {/if}
        </div>
        <p class="net-panel-hint">
          {#if searchTerm}
            {matchingNodeIds?.size ? `${matchingNodeIds.size} ${matchingNodeIds.size === 1 ? 'match' : 'matches'} stay bright; the rest fade.` : 'No rider or constructor by that name in these seasons.'}
          {:else}
            Highlights matches without hiding anything.
          {/if}
        </p>
      </div>

      <div class="net-panel-section">
        <div class="net-panel-section-title">Constructors</div>
        <div class="net-panel-field">
          <div class="net-panel-field-label">Type <span class="net-panel-field-note">{selectedConstructorTypes.length ? 'any picked' : 'all shown'}</span></div>
          <div class="net-chip-row" role="group" aria-label="Constructor type">
            {#each CONSTRUCTOR_TYPES as type (type)}
              <button type="button" class="net-chip" class:on={selectedConstructorTypes.includes(type)} aria-pressed={selectedConstructorTypes.includes(type)}
                onclick={() => toggleConstructorType(type)}>
                {TYPE_LABEL[type]}<span class="net-chip-n">{constructorCountByType[type] ?? 0}</span>
              </button>
            {/each}
          </div>
        </div>
          <label class="net-panel-row net-panel-row-switch net-switch-row">
            <span class="net-switch net-panel-row-control" class:on={constructorActiveOnly}>
              <input type="checkbox" class="net-switch-input" bind:checked={constructorActiveOnly} aria-label="Only constructors still racing in {CURRENT_YEAR}" />
              <span class="net-switch-track"><span class="net-switch-thumb"></span></span>
            </span>
            <span class="net-panel-row-label">Still racing in {CURRENT_YEAR} ({activeConstructorCount})</span>
          </label>
        <div class="net-panel-wins-range">
          <div class="net-panel-slider-block">
            <div class="net-panel-slider-title">
              <span>Constructors' titles</span>
              <span class="net-range-val" class:on={rangeText(constructorMinChamps, constructorMaxChamps, effectiveMaxConstructorChamps) !== 'Any'}>{rangeText(constructorMinChamps, constructorMaxChamps, effectiveMaxConstructorChamps)}</span>
            </div>
            <div class="net-wins-slider-row net-panel-slider-full">
              <input type="number" class="net-slider-num" min={0} max={effectiveMaxConstructorChamps} step="1" bind:value={constructorMinChamps}
                oninput={() => { if (Number(constructorMinChamps) > Number(constructorMaxChamps)) constructorMaxChamps = constructorMinChamps; tick().then(() => scheduleDraw()); }}
                aria-label="Constructors' titles, at least" />
              <div class="net-wins-track-wrap" bind:this={constructorChampsTrackWrap} role="group" aria-label="Constructors' titles range"
                onmousemove={constructorChampsSliderMove} onmouseleave={() => constructorChampsMinOnTop = true}
                class:min-on-top={constructorChampsMinOnTop} class:max-on-top={!constructorChampsMinOnTop}>
                <div class="net-wins-track">
                  <div class="net-wins-track-inner" style="left: {(Number(constructorMinChamps) / effectiveMaxConstructorChamps) * 100}%; right: {(1 - Number(constructorMaxChamps) / effectiveMaxConstructorChamps) * 100}%"></div>
                  <input type="range" class="net-wins-thumb net-wins-thumb-min" min={0} max={effectiveMaxConstructorChamps} step="1" bind:value={constructorMinChamps}
                    oninput={() => { if (Number(constructorMinChamps) > Number(constructorMaxChamps)) constructorMaxChamps = constructorMinChamps; tick().then(() => scheduleDraw()); }} />
                  <input type="range" class="net-wins-thumb net-wins-thumb-max" min={0} max={effectiveMaxConstructorChamps} step="1" bind:value={constructorMaxChamps}
                    oninput={() => { if (Number(constructorMaxChamps) < Number(constructorMinChamps)) constructorMinChamps = constructorMaxChamps; tick().then(() => scheduleDraw()); }} />
                </div>
              </div>
              <input type="number" class="net-slider-num" min={0} max={effectiveMaxConstructorChamps} step="1" value={constructorMaxChamps}
                oninput={(e) => { const v = parseInt(e.currentTarget?.value, 10); if (Number.isFinite(v)) { constructorMaxChamps = v; if (Number(constructorMaxChamps) < Number(constructorMinChamps)) constructorMinChamps = constructorMaxChamps; tick().then(() => scheduleDraw()); } }}
                aria-label="Constructors' titles, at most" />
            </div>
          </div>
          <div class="net-panel-slider-block">
            <div class="net-panel-slider-title">
              <span>Race wins</span>
              <span class="net-range-val" class:on={rangeText(constructorMinWins, constructorMaxWins, effectiveMaxConstructorWins) !== 'Any'}>{rangeText(constructorMinWins, constructorMaxWins, effectiveMaxConstructorWins)}</span>
            </div>
            <div class="net-wins-slider-row net-panel-slider-full">
              <input type="number" class="net-slider-num" min={0} max={effectiveMaxConstructorWins} step="1" bind:value={constructorMinWins}
                oninput={() => { if (Number(constructorMinWins) > Number(constructorMaxWins)) constructorMaxWins = constructorMinWins; tick().then(() => scheduleDraw()); }}
                aria-label="Constructor wins, at least" />
              <div class="net-wins-track-wrap" bind:this={constructorWinsTrackWrap} role="group" aria-label="Constructor race wins range"
                onmousemove={constructorWinsSliderMove} onmouseleave={() => constructorWinsMinOnTop = true}
                class:min-on-top={constructorWinsMinOnTop} class:max-on-top={!constructorWinsMinOnTop}>
                <div class="net-wins-track">
                  <div class="net-wins-track-inner" style="left: {(Number(constructorMinWins) / effectiveMaxConstructorWins) * 100}%; right: {(1 - Number(constructorMaxWins) / effectiveMaxConstructorWins) * 100}%"></div>
                  <input type="range" class="net-wins-thumb net-wins-thumb-min" min={0} max={effectiveMaxConstructorWins} step="1" bind:value={constructorMinWins}
                    oninput={() => { if (Number(constructorMinWins) > Number(constructorMaxWins)) constructorMaxWins = constructorMinWins; tick().then(() => scheduleDraw()); }} />
                  <input type="range" class="net-wins-thumb net-wins-thumb-max" min={0} max={effectiveMaxConstructorWins} step="1" bind:value={constructorMaxWins}
                    oninput={() => { if (Number(constructorMaxWins) < Number(constructorMinWins)) constructorMinWins = constructorMaxWins; tick().then(() => scheduleDraw()); }} />
                </div>
              </div>
              <input type="number" class="net-slider-num" min={0} max={effectiveMaxConstructorWins} step="1" value={constructorMaxWins}
                oninput={(e) => { const v = parseInt(e.currentTarget?.value, 10); if (Number.isFinite(v)) { constructorMaxWins = v; if (Number(constructorMaxWins) < Number(constructorMinWins)) constructorMinWins = constructorMaxWins; tick().then(() => scheduleDraw()); } }}
                aria-label="Constructor wins, at most" />
            </div>
          </div>
          <div class="net-panel-slider-block">
            <div class="net-panel-slider-title">
              <span>Races</span>
              <span class="net-range-val" class:on={rangeText(constructorMinRaces, constructorMaxRaces, effectiveMaxConstructorRaces) !== 'Any'}>{rangeText(constructorMinRaces, constructorMaxRaces, effectiveMaxConstructorRaces)}</span>
            </div>
            <div class="net-wins-slider-row net-panel-slider-full">
              <input type="number" class="net-slider-num" min={0} max={effectiveMaxConstructorRaces} step="1" bind:value={constructorMinRaces}
                oninput={() => { if (Number(constructorMinRaces) > Number(constructorMaxRaces)) constructorMaxRaces = constructorMinRaces; tick().then(() => scheduleDraw()); }}
                aria-label="Constructor races, at least" />
              <div class="net-wins-track-wrap" bind:this={constructorRacesTrackWrap} role="group" aria-label="Constructor races range"
                onmousemove={constructorRacesSliderMove} onmouseleave={() => constructorRacesMinOnTop = true}
                class:min-on-top={constructorRacesMinOnTop} class:max-on-top={!constructorRacesMinOnTop}>
                <div class="net-wins-track">
                  <div class="net-wins-track-inner" style="left: {(Number(constructorMinRaces) / effectiveMaxConstructorRaces) * 100}%; right: {(1 - Number(constructorMaxRaces) / effectiveMaxConstructorRaces) * 100}%"></div>
                  <input type="range" class="net-wins-thumb net-wins-thumb-min" min={0} max={effectiveMaxConstructorRaces} step="1" bind:value={constructorMinRaces}
                    oninput={() => { if (Number(constructorMinRaces) > Number(constructorMaxRaces)) constructorMaxRaces = constructorMinRaces; tick().then(() => scheduleDraw()); }} />
                  <input type="range" class="net-wins-thumb net-wins-thumb-max" min={0} max={effectiveMaxConstructorRaces} step="1" bind:value={constructorMaxRaces}
                    oninput={() => { if (Number(constructorMaxRaces) < Number(constructorMinRaces)) constructorMinRaces = constructorMaxRaces; tick().then(() => scheduleDraw()); }} />
                </div>
              </div>
              <input type="number" class="net-slider-num" min={0} max={effectiveMaxConstructorRaces} step="1" value={constructorMaxRaces}
                oninput={(e) => { const v = parseInt(e.currentTarget?.value, 10); if (Number.isFinite(v)) { constructorMaxRaces = v; if (Number(constructorMaxRaces) < Number(constructorMinRaces)) constructorMinRaces = constructorMaxRaces; tick().then(() => scheduleDraw()); } }}
                aria-label="Constructor races, at most" />
            </div>
          </div>
        </div>
      </div>

      <div class="net-panel-section">
        <div class="net-panel-section-title">Riders</div>
        <div class="net-panel-options" role="group" aria-label="Rider filters">
          <label class="net-panel-row net-panel-row-switch net-switch-row">
            <span class="net-switch net-panel-row-control" class:on={filterChampionsOnly}>
              <input type="checkbox" class="net-switch-input" bind:checked={filterChampionsOnly} aria-label="Only riders who won the riders' title in these seasons" />
              <span class="net-switch-track"><span class="net-switch-thumb"></span></span>
            </span>
            <span class="net-panel-row-label">Riders' champions only ({championsOnlyCount})</span>
          </label>
          <label class="net-panel-row net-panel-row-switch net-switch-row">
            <span class="net-switch net-panel-row-control" class:on={filterRodeForNManufacturers}>
              <input type="checkbox" class="net-switch-input" bind:checked={filterRodeForNManufacturers} aria-label="Only riders who rode for this many constructors or more" />
              <span class="net-switch-track"><span class="net-switch-thumb"></span></span>
            </span>
            <span class="net-panel-row-label">Rode for <input type="number" class="net-filter-n-inline" min="1" max={10} bind:value={riderFilterN}
              oninput={() => { filterRodeForNManufacturers = true }}
              aria-label="Minimum number of constructors" />+ constructors ({rodeForNCount})</span>
          </label>
          <div class="net-panel-slider-block">
            <div class="net-panel-slider-title">
              <span>Race wins</span>
              <span class="net-range-val" class:on={rangeText(winsMin, winsMax, effectiveMaxWins) !== 'Any'}>{rangeText(winsMin, winsMax, effectiveMaxWins)}</span>
            </div>
            <div class="net-wins-slider-row net-panel-slider-full">
              <input type="number" class="net-slider-num" min={0} max={effectiveMaxWins} step="1" bind:value={winsMin}
                oninput={() => { if (Number(winsMin) > Number(winsMax)) winsMax = winsMin; tick().then(() => scheduleDraw()); }}
                aria-label="Rider wins, at least" />
              <div class="net-wins-track-wrap" bind:this={winsTrackWrap} role="group" aria-label="Rider race wins range"
                onmousemove={winsSliderMove} onmouseleave={() => winsSliderMinOnTop = true}
                class:min-on-top={winsSliderMinOnTop} class:max-on-top={!winsSliderMinOnTop}>
                <div class="net-wins-track">
                  <div class="net-wins-track-inner" style="left: {(Number(winsMin) / effectiveMaxWins) * 100}%; right: {(1 - Number(winsMax) / effectiveMaxWins) * 100}%"></div>
                  <input type="range" class="net-wins-thumb net-wins-thumb-min" min={0} max={effectiveMaxWins} step="1" bind:value={winsMin}
                    oninput={() => { if (Number(winsMin) > Number(winsMax)) winsMax = winsMin; tick().then(() => scheduleDraw()); }} />
                  <input type="range" class="net-wins-thumb net-wins-thumb-max" min={0} max={effectiveMaxWins} step="1" bind:value={winsMax}
                    oninput={() => { if (Number(winsMax) < Number(winsMin)) winsMin = winsMax; tick().then(() => scheduleDraw()); }} />
                </div>
              </div>
              <input type="number" class="net-slider-num" min={0} max={effectiveMaxWins} step="1" value={winsMax}
                oninput={(e) => { const v = parseInt(e.currentTarget?.value, 10); if (Number.isFinite(v)) { winsMax = v; if (Number(winsMax) < Number(winsMin)) winsMin = winsMax; tick().then(() => scheduleDraw()); } }}
                aria-label="Rider wins, at most" />
            </div>
          </div>
        </div>
      </div>

      <div class="net-panel-section">
        <div class="net-panel-section-title">Show</div>
          <label class="net-panel-row net-panel-row-switch net-switch-row net-panel-row-wide">
            <span class="net-switch net-panel-row-control" class:on={excludeRidersWithZeroFinishes}>
              <input type="checkbox" class="net-switch-input" bind:checked={excludeRidersWithZeroFinishes} aria-label="Hide riders and constructors that never finished a race" />
              <span class="net-switch-track"><span class="net-switch-thumb"></span></span>
            </span>
            <span class="net-panel-row-label">Hide anyone who never finished a race ({excludeZeroFinishesExcludedCount})</span>
          </label>
          <label class="net-panel-row net-panel-row-switch net-switch-row net-panel-row-wide">
            <span class="net-switch net-panel-row-control" class:on={displayOnlyTimeframeConnections}>
              <input type="checkbox" class="net-switch-input" bind:checked={displayOnlyTimeframeConnections} aria-label="Only draw pairings from the selected seasons" />
              <span class="net-switch-track"><span class="net-switch-thumb"></span></span>
            </span>
            <span class="net-panel-row-label">Only pairings from {seasonsText}</span>
          </label>
        <p class="net-panel-hint">{displayOnlyTimeframeConnections ? `Pairings from before ${rangeMin} are hidden.` : `Pairings from before ${rangeMin} show as faint lines.`}</p>
      </div>

            </div>
          {/if}
        </aside>

        <div class="net-chart-area" bind:this={chartAreaEl}>
  <div class="net-story-cards" class:beside-filters={filterPanelOpen}>
    <ExplorerPresetCard />
    <RiderPathCard />
    <ConstructorCard onOpenProfile={(id, label) => openRidersPanel({ id, label })} />
  </div>

  <!-- The selected constructor's full profile: a drawer on the chart's right, the graph beside it. -->
  <ConstructorProfile
    open={!!panelConstructor}
    constructor={panelConstructor}
    onClose={closeRidersPanel}
  />

  <div class="net-chart-controls net-chart-controls-left">
    {#if !isFullscreen}
      <button
        type="button"
        class="net-btn net-back-to-story-btn"
        onclick={backToStory}
        title="Back to the story"
        aria-label="Back to story">
        <span class="net-back-arrow" aria-hidden="true">←</span>
        <span class="net-back-long">Back to story</span>
        <span class="net-back-short">Story</span>
      </button>
    {/if}
    <StoryGuideMenu />
    {#if !filterPanelOpen}
      <button
        type="button"
        class="net-btn net-filter-options-btn"
        class:net-filter-options-btn-active={hasAnyFilterApplied}
        onclick={() => filterPanelOpen = true}
        title="Open filtering options"
        aria-label="Open filtering options">
        <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4h16v2.172a2 2 0 0 1 -.586 1.414l-4.414 4.414v7l-6 2v-8.5l-4.48 -4.928a2 2 0 0 1 -.52 -1.345v-2.227z"/></svg>
        <span class="net-btn-text">FILTERING OPTIONS</span>
      </button>
    {/if}
    <div class="net-manufacturer-dropdown-wrap" class:net-manufacturer-dropdown-active={selectedManufacturerIds.length > 0} bind:this={manufacturerDropdownEl}>
      <button
        type="button"
        class="net-btn net-manufacturer-dropdown-btn"
        onclick={() => manufacturerDropdownOpen = !manufacturerDropdownOpen}
        aria-expanded={manufacturerDropdownOpen}
        aria-haspopup="listbox">
        <svg class="net-manufacturer-dropdown-icon" xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 6h16"/><path d="M4 12h16"/><path d="M4 18h16"/></svg>
        <span class="sr-only">Filter by constructor:</span>
        <span class="net-btn-text">
          {#if selectedManufacturerIds.length === 0}
            Constructors
          {:else if selectedManufacturerIds.length === 1}
            {constructors.find(c => c.id === selectedManufacturerIds[0])?.name ?? '1 selected'}
          {:else}
            {selectedManufacturerIds.length} constructors
          {/if}
        </span>
        <svg class="net-manufacturer-dropdown-chevron" xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
      </button>
      {#if manufacturerDropdownOpen}
        <div class="net-manufacturer-dropdown-panel" role="listbox">
          <div class="net-constructor-dropdown-search-wrap">
            <input
              type="search"
              class="net-constructor-dropdown-search-input"
              placeholder="Search constructors…"
              aria-label="Search constructors"
              bind:value={constructorDropdownSearch}
              onkeydown={(e) => e.stopPropagation()}
              onclick={(e) => e.stopPropagation()} />
            {#if constructorDropdownSearch}
              <button type="button" class="net-constructor-dropdown-search-clear" onclick={() => constructorDropdownSearch = ''} aria-label="Clear search">×</button>
            {/if}
          </div>
          <div class="net-manufacturer-dropdown-actions">
            {#if selectedManufacturerIds.length > 0}
              <button type="button" class="net-manufacturer-clear" onclick={clearManufacturerSelection}>
                Clear ({selectedManufacturerIds.length})
              </button>
            {:else}
              <span class="net-manufacturer-hint">Select one or more</span>
            {/if}
          </div>
          <div class="net-manufacturer-dropdown-list">
            {#each constructorsFilteredBySearch as c (c.id)}
              <label class="net-panel-option net-manufacturer-option">
                <input
                  type="checkbox"
                  checked={selectedManufacturerIds.includes(c.id)}
                  onchange={() => toggleManufacturer(c.id)}
                />
                <span>{c.name}</span>
              </label>
            {:else}
              <span class="net-manufacturer-dropdown-empty">No constructors match</span>
            {/each}
          </div>
        </div>
      {/if}
    </div>
  </div>
  <div class="net-chart-controls">
    {#if $filterNodeIdStore}
      <button class="net-btn net-btn-filter" onclick={resetFilter} title="Clear node selection">
        <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18"/><path d="M6 6l12 12"/></svg>
        <span class="net-btn-text">RESET SELECTION</span>
      </button>
    {/if}
    <button class="net-btn" onclick={resetView} title="Reset zoom and pan">
      <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3.06 13a9 9 0 1 0 .49 -4.087"/><path d="M3 4.001v5h5"/><path d="M12 12m-1 0a1 1 0 1 0 2 0a1 1 0 1 0 -2 0"/></svg>
      <span class="net-btn-text">RESET VIEW</span>
    </button>
    {#if maximizeChart}
      <button
        type="button"
        class="net-btn net-fullscreen-btn"
        onclick={toggleFullscreen}
        aria-label={isFullscreen ? 'Exit full screen' : 'Full screen'}
        title={isFullscreen ? 'Exit full screen' : 'Full screen'}
      >
        <span
          class="net-fullscreen-btn-icon"
          class:icon-arrows-maximize={!isFullscreen}
          class:icon-arrows-minimize={isFullscreen}
          aria-hidden="true"
        ></span>
      </button>
    {/if}
  </div>

  <canvas bind:this={canvasEl}></canvas>

  <div class="net-chart-bottom-left">
    <button
      type="button"
      class="net-btn net-legend-btn"
      onclick={() => legendModalOpen = true}
      aria-label="Open legend"
      aria-expanded={legendModalOpen}
    >
      <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.986 3.51a9 9 0 1 0 1.514 16.284c2.489 -1.437 4.181 -3.978 4.5 -6.794"/><path d="M10 10h.01"/><path d="M14 8h.01"/><path d="M12 15c1 -1.333 2 -2 3 -2"/><path d="M20 9v.01"/><path d="M20 6a2.003 2.003 0 0 0 .914 -3.782a1.98 1.98 0 0 0 -2.414 .483"/></svg>
      <span class="net-btn-text">Legend</span>
    </button>
  </div>

  <div class="net-chart-bottom-right">
    <span class="net-zoom-readout" aria-hidden="true">{zoomScaleDisplay.toFixed(2)}</span>
    <button
      type="button"
      class="net-btn"
      onclick={zoomOut}
      title="Zoom out"
      aria-label="Zoom out"
      disabled={zoomScaleDisplay <= ZOOM_MIN}
    >
      <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M5 12h14"/></svg>
    </button>
    <button
      type="button"
      class="net-btn"
      onclick={zoomIn}
      title="Zoom in"
      aria-label="Zoom in"
      disabled={zoomScaleDisplay >= ZOOM_MAX}
    >
      <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M5 12h14"/><path d="M12 5v14"/></svg>
    </button>
  </div>

  {#if legendModalOpen}
    <div
      class="net-legend-backdrop"
      role="presentation"
      onclick={closeLegendModal}
    >
      <div
        class="net-legend-modal"
        role="dialog"
        aria-labelledby="net-legend-modal-title"
        tabindex="-1"
        onclick={(e) => e.stopPropagation()}
        onkeydown={(e) => { if (e.key === 'Escape') closeLegendModal(); e.stopPropagation(); }}
      >
        <header class="net-legend-modal-header">
          <div class="net-legend-modal-title-wrap">
            <h2 id="net-legend-modal-title" class="net-legend-modal-title">How to read the network</h2>
            <p class="net-legend-modal-subtitle">Riders are linked to constructors they raced for. Line style shows how successful that partnership was.</p>
          </div>
          <button
            type="button"
            class="net-legend-modal-close"
            onclick={closeLegendModal}
            aria-label="Close legend"
          >
            ✕
          </button>
        </header>
        <div class="net-legend-modal-body">
          <section class="net-legend-section">
            <h3 class="net-legend-section-title">Connections</h3>
            <div class="net-legend-row">
              <svg class="net-legend-preview net-legend-line" width="48" height="12" viewBox="0 0 48 12" fill="none">
                <line x1="2" y1="6" x2="46" y2="6" stroke="rgba(255,255,255,0.55)" stroke-width="1"/>
              </svg>
              <div class="net-legend-text">
                <span class="net-legend-label">Solid</span>
                <span class="net-legend-desc">Rider won races and constructor won at least one title in their shared seasons</span>
              </div>
            </div>
            <div class="net-legend-row">
              <svg class="net-legend-preview net-legend-line" width="48" height="12" viewBox="0 0 48 12" fill="none">
                <path d="M 2 6 Q 8 2 14 6 Q 20 10 26 6 Q 32 2 38 6 Q 44 10 46 6" stroke="rgba(255,255,255,0.55)" stroke-width="1" fill="none"/>
              </svg>
              <div class="net-legend-text">
                <span class="net-legend-label">Wavy</span>
                <span class="net-legend-desc">Rider won races but constructor never won the title in their shared seasons</span>
              </div>
            </div>
            <div class="net-legend-row">
              <svg class="net-legend-preview net-legend-line" width="48" height="12" viewBox="0 0 48 12" fill="none">
                <line x1="2" y1="6" x2="46" y2="6" stroke="rgba(255,255,255,0.55)" stroke-width="1" stroke-dasharray="4 4"/>
              </svg>
              <div class="net-legend-text">
                <span class="net-legend-label">Dotted — no wins</span>
                <span class="net-legend-desc">Rider never won a race with this constructor</span>
              </div>
            </div>
          </section>
          <section class="net-legend-section">
            <h3 class="net-legend-section-title">Nodes</h3>
            <div class="net-legend-row net-legend-constructor-row">
              <svg class="net-legend-constructor-preview" viewBox="0 0 80 80" aria-hidden="true">
                <polygon
                  points="40,16 61,28 61,52 40,64 19,52 19,28"
                  fill="rgba(96,128,144,0.3)"
                  stroke="rgba(96,128,144,0.75)"
                  stroke-width="1.5"
                />
                <polygon
                  points="40,25 53,32.5 53,47.5 40,55 27,47.5 27,32.5"
                  fill="#608090"
                  stroke="#2a0c62"
                  stroke-width="1.5"
                />
                <text x="40" y="40" text-anchor="middle" dominant-baseline="central" fill="#ffffff" font-size="13" font-weight="700" font-family="var(--font-mono), monospace">5</text>
              </svg>
              <ul class="net-legend-constructor-list">
                <li><strong>Outer hex</strong> — all its races, up to the last season in view</li>
                <li><strong>Inner hex</strong> — its race wins and constructors’ titles up to then: the more of both, the bigger</li>
                <li><strong>Number</strong> — constructors’ titles won in the selected seasons</li>
                <li><strong>Color</strong> — brand / constructor</li>
              </ul>
            </div>
            <div class="net-legend-row">
              <svg class="net-legend-preview" width="32" height="32" viewBox="0 0 32 32">
                <circle cx="16" cy="16" r="10" fill="#ffcc00" stroke="#7a5c00" stroke-width="1.2"/>
                <circle cx="16" cy="16" r="7.6" fill="none" stroke="rgba(70,52,0,0.45)" stroke-width="1"/>
                <text x="16" y="16.4" text-anchor="middle" dominant-baseline="central" fill="#1f1700" font-size="12" font-weight="700" font-family="var(--font-mono), monospace">3</text>
              </svg>
              <div class="net-legend-text">
                <span class="net-legend-label">Riders’ champion (gold medal)</span>
                <span class="net-legend-desc">Number = riders’ titles in the selected seasons; the medal’s size counts all their titles up to the last season in view; name in gold</span>
              </div>
            </div>
            <div class="net-legend-row">
              <svg class="net-legend-preview" width="32" height="32" viewBox="0 0 32 32">
                <circle cx="16" cy="16" r="8" fill="rgba(10,10,10,0.9)" stroke="rgba(255,255,255,0.55)" stroke-width="1"/>
              </svg>
              <div class="net-legend-text">
                <span class="net-legend-label">Other riders</span>
                <span class="net-legend-desc">Raced in the class but did not win a championship; a little bigger with more race wins</span>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  {/if}

        </div>
      </div>

      <!-- Timeline brush: panel bottom aligns to top of this section -->
      <div class="net-brush-bar">
        <TimelineBrush />
      </div>

      <!-- Tooltip inside fullscreen container so it is visible when .net-wrap is fullscreened -->
      {#if isFullscreen}
        <Tooltip />
      {/if}
    </div>

  <!-- Riders panel outside net-wrap so fixed backdrop covers viewport and closes on canvas/backdrop click -->
  </div>
</div>

<style>
  .net-section {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
  }
  .net-section > :first-child {
    flex-shrink: 0;
  }
  .net-section.maximize {
    min-height: 0;
  }
  .net-section.maximize .net-wrap {
    flex: 1;
    min-height: 0;
    height: auto;
    max-height: none;
  }

  .net-layout {
    position: relative;
    display: flex;
    flex: 1;
    min-height: 0;
    overflow: hidden;
  }

  .net-filter-aside {
    position: absolute;
    left: 0;
    top: 0;
    bottom: 0;
    z-index: 20;
    display: flex;
    flex-direction: column;
    width: 280px;
    max-width: 85vw;
    background: var(--panel2);
    border-right: 1px solid var(--border2);
    overflow: hidden;
    box-shadow: 4px 0 20px rgba(0, 0, 0, 0.15);
    transition: transform 0.25s ease-out;
    transform: translateX(-100%);
    pointer-events: none;
  }
  .net-filter-aside.open {
    transform: translateX(0);
    pointer-events: auto;
  }

  .net-filter-panel {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    padding: 0.6rem;
    font-family: var(--font-mono);
    overflow-y: auto;
    flex: 1;
    min-height: 0;
    min-width: 260px;
  }
  .net-filter-panel > * {
    margin-bottom: 5px;
  }
  .net-filter-panel > *:last-child {
    margin-bottom: 0;
  }
  .net-filter-panel .net-panel-section > * {
    margin-bottom: 5px;
  }
  .net-filter-panel .net-panel-section > *:last-child {
    margin-bottom: 0;
  }

  .net-filter-panel-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    margin-bottom: 0.15rem;
  }
  .net-filter-panel-title {
    font-size: 0.85rem;
    font-weight: 600;
    color: var(--text);
    margin: 0;
    letter-spacing: 0.02em;
  }
  .net-panel-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    min-height: 1.6rem;
  }
  .net-panel-row-switch {
    width: 100%;
    flex-wrap: nowrap;
  }
  .net-switch-row {
    flex-direction: row-reverse;
    justify-content: flex-start;
    gap: 10px;
    cursor: pointer;
  }
  .net-switch-row .net-panel-row-label {
    min-width: 0;
    text-align: left;
  }
  .net-switch-row .net-panel-row-control {
    flex-shrink: 0;
    margin-left: auto;
  }
  .net-panel-row-label {
    flex: 0 1 auto;
    min-width: 0;
    font-size: 0.8125rem;
    color: var(--text);
  }
  .net-panel-row-control {
    flex-shrink: 0;
    margin-left: auto;
  }
  .net-panel-row-wide .net-panel-row-label {
    flex: 1;
  }
  .net-panel-slider-block {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    width: 100%;
    margin-bottom: 0.35rem;
  }
  .net-panel-slider-block:last-child {
    margin-bottom: 0;
  }
  .net-panel-slider-title {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.5rem;
    font-size: 0.75rem;
    color: var(--text2);
  }
  .net-range-val {
    font-size: 0.6875rem;
    color: var(--muted);
  }
  .net-range-val.on { color: var(--cyan); }

  /* Panel head: what the filters leave on the graph, and the filters in use. Stays put while the panel scrolls. */
  .net-filter-head {
    position: sticky;
    top: -0.6rem;
    z-index: 2;
    margin: -0.6rem -0.6rem 0;
    padding: 0.6rem 0.6rem 0.55rem;
    background: var(--panel2);
    border-bottom: 1px solid var(--border);
  }
  .net-filter-result {
    margin: 0.1rem 0 0;
    font-size: 0.75rem;
    line-height: 1.5;
    color: var(--muted);
  }
  .net-filter-result strong { color: var(--text); font-weight: 700; }
  .net-filter-warn {
    margin: 0.4rem 0 0;
    padding: 0.35rem 0.5rem;
    font-size: 0.6875rem;
    line-height: 1.45;
    color: var(--text);
    border: 1px solid color-mix(in srgb, #ffcc00 55%, transparent);
    border-radius: 4px;
    background: color-mix(in srgb, #ffcc00 8%, transparent);
  }
  .net-filter-chips {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.3rem;
    margin-top: 0.5rem;
  }
  .net-filter-chip {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.2rem 0.3rem 0.2rem 0.5rem;
    font: inherit;
    font-size: 0.6875rem;
    color: var(--text);
    background: color-mix(in srgb, var(--cyan) 12%, transparent);
    border: 1px solid color-mix(in srgb, var(--cyan) 55%, transparent);
    border-radius: 999px;
    cursor: pointer;
  }
  .net-filter-chip:hover { border-color: var(--cyan); }
  .net-filter-chip-x { font-size: 0.85rem; line-height: 1; color: var(--muted); }
  .net-filter-chip:hover .net-filter-chip-x { color: var(--text); }
  .net-filter-clear-all {
    padding: 0.2rem 0.25rem;
    font: inherit;
    font-size: 0.6875rem;
    color: var(--muted);
    background: none;
    border: 0;
    text-decoration: underline;
    text-underline-offset: 2px;
    cursor: pointer;
  }
  .net-filter-clear-all:hover { color: var(--text); }

  /* Toggle chips: quick picks and constructor types. */
  .net-chip-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
  }
  .net-chip {
    display: inline-flex;
    align-items: baseline;
    gap: 0.35rem;
    padding: 0.3rem 0.55rem;
    font: inherit;
    font-size: 0.75rem;
    color: var(--text2);
    background: var(--panel);
    border: 1px solid var(--border2);
    border-radius: 4px;
    cursor: pointer;
    transition: border-color 0.15s ease, background 0.15s ease, color 0.15s ease;
  }
  .net-chip:hover { color: var(--text); border-color: var(--text2); }
  .net-chip.on {
    color: var(--text);
    border-color: var(--cyan);
    background: color-mix(in srgb, var(--cyan) 14%, var(--panel));
  }
  .net-chip:focus-visible,
  .net-filter-chip:focus-visible { outline: 1px solid var(--text); outline-offset: 2px; }
  .net-chip-n { font-size: 0.6875rem; color: var(--muted); }
  .net-chip.on .net-chip-n { color: var(--text2); }

  .net-panel-field { display: flex; flex-direction: column; gap: 0.35rem; margin-bottom: 0.45rem; }
  .net-panel-field-label { font-size: 0.75rem; color: var(--text2); }
  .net-panel-field-note { margin-left: 0.35rem; font-size: 0.6875rem; color: var(--muted); }
  .net-panel-hint {
    margin: 0.3rem 0 0;
    font-size: 0.6875rem;
    line-height: 1.45;
    color: var(--muted);
  }
  .net-panel-section-label { display: block; }
  .net-panel-search { width: 100%; }
  .net-panel-slider-full {
    width: 100%;
    margin-top: 0;
    margin-bottom: 0;
  }
  .net-panel-slider-full .net-wins-track-wrap {
    flex: 1;
    min-width: 0;
  }
  .net-filter-panel-close {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    padding: 0;
    background: transparent;
    border: 1px solid transparent;
    border-radius: 4px;
    color: var(--text2);
    cursor: pointer;
  }
  .net-filter-panel-close:hover {
    background: var(--panel);
    border-color: var(--border2);
    color: var(--text);
  }

  .net-panel-section {
    padding-top: 0.35rem;
  }


  .net-panel-section-title {
    font-size: 0.75rem;
    font-weight: 600;
    color: var(--muted2);
    letter-spacing: 0.08em;
    margin-bottom: 0.4rem;
    padding-bottom: 0.3rem;
    text-transform: uppercase;
    border-bottom: 1px solid var(--border);
  }
  .net-panel-options {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
  }
  .net-panel-option {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    font-size: 0.8125rem;
    color: var(--text);
    cursor: pointer;
  }
  .net-switch {
    position: relative;
    display: inline-flex;
    flex-shrink: 0;
    cursor: pointer;
    align-items: center;
  }
  .net-switch-input {
    position: absolute;
    opacity: 0;
    width: 0;
    height: 0;
    margin: 0;
    pointer-events: none;
  }
  .net-switch-track {
    display: flex;
    align-items: center;
    width: 2rem;
    height: 1.05rem;
    border-radius: 999px;
    background: var(--border2);
    transition: background 0.2s ease, box-shadow 0.2s ease;
    padding: 0.12rem;
  }
  .net-switch-thumb {
    width: 0.8rem;
    height: 0.8rem;
    border-radius: 50%;
    background: var(--bg);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.3);
    transition: transform 0.2s ease;
  }
  .net-switch.on .net-switch-track {
    background: var(--cyan);
    box-shadow: 0 0 0 1px var(--cyan);
  }
  .net-switch.on .net-switch-thumb {
    transform: translateX(0.95rem);
  }
  .net-filter-n-inline {
    width: 2rem;
    font-size: 0.8125rem;
    padding: 0.1rem 0.2rem;
    margin: 0 0.1rem;
    vertical-align: middle;
    background: var(--panel);
    border: 1px solid var(--border2);
    border-radius: 4px;
    color: var(--text);
    -moz-appearance: textfield;
    appearance: textfield;
  }
  .net-filter-n-inline::-webkit-outer-spin-button,
  .net-filter-n-inline::-webkit-inner-spin-button {
    -webkit-appearance: none;
    appearance: none;
    margin: 0;
  }

  .net-manufacturer-clear {
    font-size: 0.8125rem;
    padding: 0;
    background: none;
    border: none;
    color: var(--cyan);
    cursor: pointer;
    text-decoration: underline;
  }
  .net-manufacturer-clear:hover {
    color: var(--text);
  }
  .net-manufacturer-hint {
    font-size: 0.8125rem;
    color: var(--text2);
  }
  .net-manufacturer-option {
    flex-shrink: 0;
  }

  /* Filter options button: highlight when any sidepanel filter is applied */
  .net-filter-options-btn.net-filter-options-btn-active {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 12%, var(--panel));
  }

  /* Manufacturers dropdown on canvas */
  .net-manufacturer-dropdown-wrap {
    position: relative;
  }
  .net-manufacturer-dropdown-wrap.net-manufacturer-dropdown-active .net-manufacturer-dropdown-btn {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 12%, var(--panel));
  }
  .net-manufacturer-dropdown-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
  }
  .net-manufacturer-dropdown-chevron {
    flex-shrink: 0;
    opacity: 0.8;
    transition: transform 0.15s ease;
  }
  .net-manufacturer-dropdown-wrap:has(button[aria-expanded="true"]) .net-manufacturer-dropdown-chevron {
    transform: rotate(180deg);
  }
  .net-manufacturer-dropdown-panel {
    position: absolute;
    top: 100%;
    left: 0;
    margin-top: 0.25rem;
    min-width: 12rem;
    max-width: 20rem;
    max-height: 16rem;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    background: var(--panel);
    border: 1px solid var(--border2);
    border-radius: 6px;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.25);
    z-index: 20;
  }
  .net-constructor-dropdown-search-wrap {
    display: flex;
    align-items: center;
    gap: 0.25rem;
    padding: 0.35rem 0.5rem;
    border-bottom: 1px solid var(--border2);
    background: var(--panel2);
  }
  .net-constructor-dropdown-search-input {
    flex: 1;
    min-width: 0;
    padding: 0.3rem 0.4rem;
    font-family: var(--font-mono);
    font-size: 0.8125rem;
    color: var(--text);
    background: var(--panel);
    border: 1px solid var(--border2);
    border-radius: 4px;
    outline: none;
  }
  .net-constructor-dropdown-search-input::placeholder {
    color: var(--muted2);
  }
  .net-constructor-dropdown-search-input::-webkit-search-cancel-button,
  .net-constructor-dropdown-search-input::-webkit-search-decoration {
    appearance: none;
    -webkit-appearance: none;
  }
  .net-constructor-dropdown-search-input[type="search"] {
    appearance: none;
  }
  .net-constructor-dropdown-search-clear {
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 1.4rem;
    height: 1.4rem;
    padding: 0;
    font-size: 1.1rem;
    line-height: 1;
    color: var(--muted2);
    background: none;
    border: none;
    border-radius: 2px;
    cursor: pointer;
  }
  .net-constructor-dropdown-search-clear:hover {
    color: var(--text);
    background: var(--border2);
  }
  .net-manufacturer-dropdown-actions {
    padding: 0.35rem 0.5rem;
    border-bottom: 1px solid var(--border2);
    min-height: 1.4rem;
  }
  .net-manufacturer-dropdown-list {
    overflow-y: auto;
    padding: 0.35rem 0.5rem;
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    max-height: 14rem;
  }
  .net-manufacturer-dropdown-list::-webkit-scrollbar {
    width: 6px;
  }
  .net-manufacturer-dropdown-list::-webkit-scrollbar-thumb {
    background: var(--border2);
    border-radius: 3px;
  }
  .net-manufacturer-dropdown-empty {
    font-size: 0.8125rem;
    color: var(--muted2);
    padding: 0.5rem 0;
  }

  .net-wins-slider-row {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    margin-top: 0.5rem;
    margin-bottom: 1rem;
  }

  .net-slider-num {
    width: 2.8rem;
    font-size: 0.8125rem;
    padding: 0.15rem 0.25rem;
    font-weight: 600;
    color: var(--text);
    background: var(--panel);
    border: 1px solid var(--border2);
    border-radius: 4px;
    padding: 0.2rem 0.35rem;
    flex-shrink: 0;
    -moz-appearance: textfield;
    appearance: textfield;
  }
  .net-slider-num::-webkit-outer-spin-button,
  .net-slider-num::-webkit-inner-spin-button {
    -webkit-appearance: none;
    appearance: none;
    margin: 0;
  }

  .net-wins-track-wrap {
    flex: 1;
    min-width: 0;
  }

  /* Stack the thumb under the cursor on top so both min and max are draggable */
  .net-wins-track-wrap.min-on-top .net-wins-thumb-min { z-index: 2; }
  .net-wins-track-wrap.min-on-top .net-wins-thumb-max { z-index: 1; }
  .net-wins-track-wrap.max-on-top .net-wins-thumb-min { z-index: 1; }
  .net-wins-track-wrap.max-on-top .net-wins-thumb-max { z-index: 2; }

  .net-wins-track {
    position: relative;
    height: 2px;
    background: rgba(255, 255, 255, 0.1);
    border-radius: 6px;
  }

  .net-wins-track-inner {
    position: absolute;
    top: 0;
    bottom: 0;
    background: var(--muted2);
    border-radius: 6px;
    pointer-events: none;
  }

  .net-wins-thumb {
    position: absolute;
    top: 50%;
    transform: translateY(-50%);
    width: 100%;
    height: 28px;
    margin: 0;
    pointer-events: none;
    -webkit-appearance: none;
    appearance: none;
    background: transparent;
  }

  .net-wins-thumb-min,
  .net-wins-thumb-max {
    pointer-events: auto;
  }

  .net-wins-thumb::-webkit-slider-thumb {
    -webkit-appearance: none;
    appearance: none;
    width: 20px;
    height: 20px;
    border-radius: 50%;
    background: var(--panel2);
    border: 2px solid var(--border2);
    cursor: pointer;
    pointer-events: auto;
    box-shadow: 0 1px 3px rgba(0,0,0,0.3);
  }

  .net-wins-thumb::-webkit-slider-thumb:hover {
    background: var(--panel);
    border-color: var(--muted2);
  }

  .net-wins-thumb::-moz-range-thumb {
    width: 20px;
    height: 20px;
    border-radius: 50%;
    background: var(--panel2);
    border: 2px solid var(--border2);
    cursor: pointer;
    box-shadow: 0 1px 3px rgba(0,0,0,0.3);
  }

  .net-wins-thumb::-moz-range-thumb:hover {
    background: var(--panel);
    border-color: var(--muted2);
  }


  /* Fixed viewport height so the chart never expands vertically */
  .net-wrap {
    position: relative;
    flex: 1;
    min-height: 400px;
    background: var(--panel);
    border: 1px solid var(--border);
    overflow: hidden;
    display: flex;
    flex-direction: column;
  }

  /* Chart row: overlay panel + chart area; panel bottom = top of timeline */
  .net-chart-row {
    position: relative;
    flex: 1;
    min-height: 0;
    display: flex;
  }

  /* Story answer card and rider path card, stacked over the graph's top-left corner. */
  .net-story-cards {
    position: absolute;
    left: 1rem;
    top: 3.75rem;
    z-index: 11;
    width: min(22rem, calc(100% - 2rem));
    max-height: calc(100% - 9rem);
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    pointer-events: none;
  }
  .net-story-cards > :global(*) {
    pointer-events: auto;
  }
  /* With the filter panel open (280px), the cards move to its right instead of showing
     through at its edge; where there is no room beside it, they wait until it closes. */
  .net-story-cards {
    transition: left 0.25s ease-out;
  }
  .net-story-cards.beside-filters {
    left: calc(280px + 1rem);
    width: min(22rem, calc(100% - 280px - 2rem));
  }
  @media (max-width: 760px) {
    .net-story-cards.beside-filters {
      visibility: hidden;
    }
  }
  @media (max-width: 640px) {
    .net-story-cards {
      max-height: 42%;
    }
  }
  .net-chart-area {
    flex: 1;
    min-height: 0;
    position: relative;
  }

  .net-chart-controls {
    position: absolute;
    top: 1rem;
    right: 1rem;
    display: flex;
    flex-wrap: wrap;
    gap: 0.2rem;
    z-index: 10;
  }
  .net-chart-controls-left {
    right: auto;
    left: 1rem;
    /* Above the story cards (z 11), so the story guide and constructor menus open over them. */
    z-index: 12;
    align-items: center;
  }
  .net-brush-bar {
    flex-shrink: 0;
    border-top: 1px solid var(--border);
    background: var(--panel);
  }

  .net-brush-bar :global(.timeline-brush-wrap) {
    border-top: none;
    padding: 0.4rem 1rem;
  }

  canvas { position: relative; z-index: 1; display: block; }

  .net-chart-bottom-left {
    position: absolute;
    bottom: 1rem;
    left: 1rem;
    z-index: 10;
    display: flex;
    align-items: flex-end;
    gap: 0.5rem;
  }

  .net-chart-bottom-right {
    position: absolute;
    bottom: 1rem;
    right: 1rem;
    z-index: 10;
    display: flex;
    align-items: center;
    gap: 2px;
  }

  .net-zoom-readout {
    font-family: var(--font-mono), monospace;
    font-size: 0.75rem;
    letter-spacing: 0.12em;
    color: var(--muted2);
    opacity: 0.5;
    margin-right: 8px;
  }

  .net-legend-btn {
    flex-shrink: 0;
    display: none; /* visible only on mobile */
  }

  .net-legend-backdrop {
    position: fixed;
    inset: 0;
    z-index: 100;
    background: rgba(0, 0, 0, 0.5);
    cursor: default;
  }

  .net-legend-modal {
    position: fixed;
    left: 1rem;
    top: 1rem;
    bottom: 9rem; /* above Legend button (chart bottom-left at 1rem + button height) */
    z-index: 101;
    width: min(340px, calc(100vw - 2rem));
    display: flex;
    flex-direction: column;
    overflow: hidden;
    background: var(--panel2);
    border: 1px solid var(--border2);
    border-radius: 4px;
    font-family: var(--font-mono), monospace;
    color: var(--text2);
    box-shadow: 0 8px 32px rgba(0, 0, 0, 0.4);
  }

  .net-legend-modal-header {
    flex-shrink: 0;
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.5rem;
    padding: 0.75rem 0.85rem;
    border-bottom: 1px solid var(--border2);
  }

  .net-legend-modal-title-wrap {
    min-width: 0;
  }

  .net-legend-modal-title {
    margin: 0 0 0.25rem 0;
    font-size: 0.8125rem;
    font-weight: 600;
    letter-spacing: 0.02em;
    color: var(--text);
  }

  .net-legend-modal-subtitle {
    margin: 0;
    font-size: 0.75rem;
    line-height: 1.4;
    color: var(--muted2);
    font-weight: 400;
  }

  .net-legend-modal-close {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    padding: 0;
    background: transparent;
    border: 1px solid transparent;
    border-radius: 4px;
    color: var(--text2);
    font-size: 1rem;
    line-height: 1;
    cursor: pointer;
  }

  .net-legend-modal-close:hover {
    background: var(--panel);
    border-color: var(--border2);
    color: var(--text);
  }

  .net-legend-modal-body {
    flex: 1;
    overflow-y: auto;
    padding: 0.75rem;
    font-size: 0.8125rem;
  }

  .net-legend-section {
    margin-bottom: 1rem;
  }

  .net-legend-section:last-child {
    margin-bottom: 0;
  }

  .net-legend-section-title {
    margin: 0 0 0.5rem 0;
    font-size: 0.8125rem;
    font-weight: 600;
    letter-spacing: 0.08em;
    color: var(--muted2);
  }

  .net-legend-row {
    display: flex;
    align-items: flex-start;
    gap: 0.6rem;
    margin-bottom: 1rem;
  }

  .net-legend-row:last-child {
    margin-bottom: 0;
  }

  .net-legend-preview {
    flex-shrink: 0;
    min-width: 64px;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .net-legend-constructor-row {
    display: flex;
    align-items: flex-start;
    gap: 0.6rem;
    margin-bottom: 0.75rem;
  }

  .net-legend-constructor-preview {
    flex-shrink: 0;
    width: 64px;
    height: 64px;
  }

  .net-legend-constructor-list {
    margin: 0;
    padding: 0;
    list-style: none;
    font-size: 0.75rem;
    line-height: 1.5;
    color: var(--muted2);
  }

  .net-legend-constructor-list li {
    margin-bottom: 0.25rem;
  }

  .net-legend-constructor-list li:last-child {
    margin-bottom: 0;
  }

  .net-legend-constructor-list strong {
    color: var(--text2);
    font-weight: 600;
  }

  .net-legend-line {
    margin-top: 4px;
  }

  .net-legend-text {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    min-width: 0;
  }

  .net-legend-label {
    font-size: 0.8125rem;
    color: var(--text2);
  }

  .net-legend-desc {
    font-size: 0.8125rem;
    color: var(--muted2);
    line-height: 1.35;
  }

  .net-search {
    display: flex;
    align-items: center;
    z-index: 10;
    background: var(--panel2);
    border: 1px solid var(--border2);
    padding: 0 0.5rem;
    min-width: 200px;
    max-width: 280px;
  }
  /* Button-style search in chart (matches .net-btn) */
  .net-search-btn-style {
    gap: 0.4rem;
    padding: 1px 0.8rem;
    font-family: var(--font-mono);
    font-size: 0.75rem;
    letter-spacing: 0.05rem;
    color: var(--muted2);
    transition: border-color 0.2s, box-shadow 0.2s;
  }
  .net-search-btn-style:hover {
    border-color: var(--cyan);
    box-shadow: 0 0 10px rgba(255,255,255,0.2);
  }
  .net-search-btn-style .net-search-input {
    font-family: inherit;
    font-size: inherit;
    letter-spacing: inherit;
    color: var(--text);
    min-width: 0;
    padding: 0.4rem 0;
  }
  .net-search-btn-style .net-search-input::placeholder {
    color: var(--muted2);
  }
  /* Hide browser's default clear on search input; .net-search-clear is the only clear */
  .net-search-input::-webkit-search-cancel-button,
  .net-search-input::-webkit-search-decoration {
    appearance: none;
    -webkit-appearance: none;
  }
  .net-search-input[type="search"] {
    appearance: none;
  }
  .net-search-input {
    flex: 1;
    background: transparent;
    border: none;
    padding: 0.5rem 0.25rem 0.5rem 0;
    outline: none;
  }
  .net-search-input::placeholder {
    color: var(--muted2);
  }
  .net-search-clear {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0.25rem;
    background: none;
    border: none;
    color: var(--muted2);
    cursor: pointer;
    border-radius: 2px;
  }
  .net-search-clear:hover {
    color: var(--text);
  }

  .net-manufacturer-dropdown-icon {
    display: none;
  }

  @media (max-width: 768px) {
    .net-btn-text {
      display: none;
    }
    .net-manufacturer-dropdown-btn .net-btn-text {
      display: inline-block; /* constructor filter: same on all sizes */
    }
    .net-legend-btn {
      display: flex;
    }
    .net-fullscreen-btn {
      display: none;
    }
  }

  /* Phones: the constructor filter shrinks to its icon so the control row fits without overlaps. */
  @media (max-width: 480px) {
    .net-manufacturer-dropdown-btn .net-btn-text {
      display: none;
    }
    .net-manufacturer-dropdown-icon {
      display: inline-block;
    }
  }

  .net-fullscreen-btn .net-fullscreen-btn-icon {
    width: 1.125rem;
    height: 1.125rem;
    background-color: currentColor;
    -webkit-mask-size: contain;
    mask-size: contain;
    -webkit-mask-repeat: no-repeat;
    mask-repeat: no-repeat;
    -webkit-mask-position: center;
    mask-position: center;
    flex-shrink: 0;
  }
  .net-fullscreen-btn .net-fullscreen-btn-icon.icon-arrows-maximize {
    -webkit-mask-image: url("https://cdn.jsdelivr.net/npm/@tabler/icons@3.31.0/icons/outline/arrows-maximize.svg");
    mask-image: url("https://cdn.jsdelivr.net/npm/@tabler/icons@3.31.0/icons/outline/arrows-maximize.svg");
  }
  .net-fullscreen-btn .net-fullscreen-btn-icon.icon-arrows-minimize {
    -webkit-mask-image: url("https://cdn.jsdelivr.net/npm/@tabler/icons@3.31.0/icons/outline/arrows-minimize.svg");
    mask-image: url("https://cdn.jsdelivr.net/npm/@tabler/icons@3.31.0/icons/outline/arrows-minimize.svg");
  }

  /* Fullscreen: chart fills viewport */
  .net-wrap:fullscreen,
  .net-wrap:-webkit-full-screen,
  .net-wrap:-moz-full-screen {
    width: 100vw;
    height: 100vh;
    max-height: none;
    min-height: 0;
    border: none;
  }

  /* .net-btn-filter {
    border-color: var(--gold-dim);
    color: var(--gold);
  }
  .net-btn-filter:hover {
    border-color: var(--gold);
    color: var(--gold);
    box-shadow: 0 0 10px var(--gold-dim);
  } */

  .net-btn {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    height: 28px;
    box-sizing: border-box;
    background: var(--panel2);
    border: 1px solid var(--border2);
    color: var(--muted2);
    font-family: var(--font-mono);
    font-size: 0.75rem;
    letter-spacing: 0.12em;
    padding: 0 0.5rem;
    cursor: pointer;
    transition: all 0.2s;
    text-transform: uppercase;
  }
  .net-btn:hover:not(:disabled) {
    color: var(--cyan);
    border-color: var(--cyan);
    box-shadow: 0 0 10px rgba(255,255,255,0.2);
  }
  .net-back-to-story-btn {
    color: var(--accent);
  }
  .net-back-arrow {
    font-size: 0.8125rem;
    line-height: 1;
  }
  .net-back-short {
    display: none;
  }
  @media (max-width: 768px) {
    .net-back-long {
      display: none;
    }
    .net-back-short {
      display: inline;
    }
  }
  .net-btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

</style>

<script>
  import { onMount, tick } from 'svelte'
  import { writable, get } from 'svelte/store'
  import * as d3 from 'd3'
  import { getConstructorsForYearRange, getConstructorsForYearRangeWithHistoricalStats, getNetworkForYearRange, getNetworkForYearRangeWithLinkYears, getNetworkForYearRangeWithLinkYearsAndHistoricalStats, MIN_YEAR, CURRENT_YEAR } from '../../data/index.js'
  import { yearMin, yearMax, timelinePlay, timeRangeResetTrigger, navMenuOpen, showTooltip, hideTooltip } from '../stores/ui.js'
  import SectionHeader from './SectionHeader.svelte'
  import NetworkRidersPanel from './NetworkRidersPanel.svelte'
  import TimelineBrush from './TimelineBrush.svelte'
  import Tooltip from './Tooltip.svelte'

  /** When true (explorer page), hide header/search/controls/legend/brush to maximize chart area */
  let { maximizeChart = false } = $props()

  const rangeMin = $derived($yearMin ?? MIN_YEAR)
  const rangeMax = $derived($yearMax ?? CURRENT_YEAR)
  /** When play is active, use full play range for data; else use brush year range */
  const dataRangeMin = $derived($timelinePlay?.active ? $timelinePlay.rangeStart : rangeMin)
  const dataRangeMax = $derived($timelinePlay?.active ? $timelinePlay.rangeEnd : rangeMax)
  /** Constructors: when not playing, visible in range with stats from all history to max year; when playing, from play range. */
  const constructors = $derived(
    $timelinePlay?.active
      ? getConstructorsForYearRange(dataRangeMin, dataRangeMax)
      : getConstructorsForYearRangeWithHistoricalStats(rangeMin, rangeMax)
  )
  /** Network: when not playing, visible nodes/links in range with historical stats to max year; when playing, play range with link years. */
  const networkData = $derived(
    $timelinePlay?.active
      ? getNetworkForYearRangeWithLinkYears(dataRangeMin, dataRangeMax)
      : getNetworkForYearRangeWithLinkYearsAndHistoricalStats(rangeMin, rangeMax)
  )
  const riders = $derived(networkData.riders)
  const links = $derived(networkData.links)
  /** When not playing, optional set of all historical rider–constructor links (same nodes, full .years). */
  const linksAllHistorical = $derived(networkData.linksAllHistorical ?? null)
  /** When not playing, links with .years capped at maxYear (data up to max year selected). */
  const linksUpToMaxYear = $derived(networkData.linksUpToMaxYear ?? null)
  const getRidersForConstructor = $derived(networkData.getRidersForConstructor)
  /** When play: use timeframe links. When not play: use timeframe-only or links up to max year per toggle. */
  const effectiveLinks = $derived(
    $timelinePlay?.active ? links : (displayOnlyTimeframeConnections ? links : (linksUpToMaxYear ?? links))
  )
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

  // Shared state for hover (highlight connections) and filter (double-click)
  let hoveredNodeId = null
  const filterNodeIdStore = writable(null)
  let filterNodeId = null
  let connectedToFilter = null // Set of node ids visible when filtered

  // Constructor hover: show "See riders" button; panel: open side panel for that constructor
  let hoveredConstructor = null
  let hoveredConstructorTimeout = null
  let panelConstructor = $state(null)
  let panelRiders = $state([])

  // Play mode: programmatic highlights on random constructors with custom color (4 highlights, 4s each)
  const PLAY_HIGHLIGHT_COUNT = 4
  const PLAY_HIGHLIGHT_DURATION_MS = 4000
  const PLAYBACK_SPEED_MS = 600
  /** Fallback color in constructors.js for constructors not in CONSTRUCTOR_META; used to detect "custom color". */
  const DEFAULT_CONSTRUCTOR_COLOR = '#608090'
  let playHighlightConstructorId = $state(null)
  let playHighlightTimeouts = []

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
  // • Rider selection (double-click) or other filters: max per constructor over visible/passing links only.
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
      const rider = riders.find((r) => r.id === riderId)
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
  const CONSTRUCTOR_TYPES = ['factory', 'privateer', 'semi-factory']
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
  /** Count of constructors that are active (running in current year). */
  const activeConstructorCount = $derived(constructors.filter((c) => (c.segments || []).some(([s, e]) => e >= CURRENT_YEAR)).length)
  const championsOnlyCount = $derived(riders.filter((r) => (r.champs || 0) > 0).length)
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
        (!constructorActiveOnly || (c.segments && c.segments.some(([s, e]) => e >= CURRENT_YEAR))) &&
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
    excludeRidersWithZeroFinishes === true ||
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

  filterNodeIdStore.subscribe(v => { filterNodeId = v })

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
    $timelinePlay?.active
    if (!simulation) return
    const constructorNodes = constructors.map(c => ({
      id: c.id, label: c.name, wins: c.wins, races: c.races, champion: c.champion, champs: c.champs ?? 0, color: c.color, colorDark: c.colorDark, strokeColor: c.strokeColor, type: 'constructor',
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
    const isFullRange = !$timelinePlay?.active && dataRangeMin === MIN_YEAR && dataRangeMax === CURRENT_YEAR

    if (isFullRange) {
      for (const n of allNodes) {
        n.vx = 0
        n.vy = 0
        n.fx = null
        n.fy = null
        // leave x, y undefined so D3 initializes randomly like initial render
      }
    } else {
      const oldNodes = simulation.nodes()
      const oldPos = new Map(oldNodes.map((n) => [n.id, { x: n.x ?? 0, y: n.y ?? 0 }]))
      for (const n of allNodes) {
        const prev = oldPos.get(n.id)
        if (prev != null) {
          n.x = prev.x
          n.y = prev.y
          n.vx = 0
          n.vy = 0
        } else {
          n.x = cx
          n.y = cy
        }
      }
    }

    simulation.nodes(allNodes)
    simulation.force('link').links(edgeData)
    simulation.alpha(0.5).alphaDecay(0.045).restart()
    scheduleDraw()
  })

  // When only play year changes, redraw without touching the simulation (smooth animation)
  $effect(() => {
    $timelinePlay?.active
    $timelinePlay?.year
    scheduleDraw()
  })

  // When play starts, zoom out to 0.2 so the full cumulative graph is visible
  let didZoomForPlay = $state(false)
  $effect(() => {
    const active = $timelinePlay?.active ?? false
    if (active) {
      if (!didZoomForPlay) {
        didZoomForPlay = true
        zoomToScale(0.2)
      }
    } else {
      didZoomForPlay = false
    }
  })

  // When play starts: schedule 4 highlights (4s each). At each time, pick a random custom-color constructor visible at current play year.
  let didSchedulePlayHighlights = $state(false)
  $effect(() => {
    const active = $timelinePlay?.active ?? false
    if (!active) {
      didSchedulePlayHighlights = false
      playHighlightTimeouts.forEach((id) => clearTimeout(id))
      playHighlightTimeouts = []
      if (playHighlightConstructorId != null) {
        hideTooltip()
        hoveredNodeId = null
        hoveredConstructor = null
        playHighlightConstructorId = null
        scheduleDraw()
      }
      zoomToScale(0.65)
      return
    }
    if (didSchedulePlayHighlights) return
    const rangeStart = $timelinePlay?.rangeStart
    const rangeEnd = $timelinePlay?.rangeEnd
    if (rangeStart == null || rangeEnd == null) return
    didSchedulePlayHighlights = true
    const totalDuration = (rangeEnd - rangeStart + 1) * PLAYBACK_SPEED_MS
    const times = [0.1, 0.35, 0.6, 0.85].map((frac) => frac * totalDuration)
    times.forEach((t) => {
      const id1 = setTimeout(() => pickAndShowPlayHighlight(), t)
      playHighlightTimeouts.push(id1)
      const id2 = setTimeout(() => clearPlayHighlight(), t + PLAY_HIGHLIGHT_DURATION_MS)
      playHighlightTimeouts.push(id2)
    })
  })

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

  const CONSTRUCTOR_SCALE = 2.4
  /** Below this zoom scale (k), the sidepanel button radius scales with the node to keep ratio; above it, fixed size */
  const RIDERS_BUTTON_ZOOM_THRESHOLD = 1
  /** Ride chicklet (win | champ.) size is tuned for this zoom; from here down to CHIP_ZOOM_SCALE_BELOW it stays fixed on screen; below that it scales with zoom */
  const CHIP_ZOOM_ANCHOR = 1.5
  const CHIP_ZOOM_SCALE_BELOW = 0.6
  /** Constructor node titles and champ number only: fixed screen size from this zoom down to CHIP_ZOOM_SCALE_BELOW; below that they scale with zoom. Rider nodes unchanged. */
  const LABEL_ZOOM_ANCHOR = 1.1
  /** Constructor info button: fixed screen size from this zoom down to CONSTRUCTOR_BUTTON_SCALE_BELOW; below that it scales with zoom */
  const CONSTRUCTOR_BUTTON_ZOOM_ANCHOR = 1.8
  const CONSTRUCTOR_BUTTON_SCALE_BELOW = 0.6
  /** Graph-space gap between constructor node edge and info button (scaled by getConstructorButtonScale) */
  const CONSTRUCTOR_BUTTON_GAP_FROM_NODE = 6
  const DRAW_PALETTE = { pink: '#ff018f', gold: '#ffcc00', purple: '#2a0c62', dark: '#11012e' }
  const DRAW_WHITE = 'rgba(255,255,255,0.95)'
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
  function getNodeRadius(d) {
    return d.type === 'constructor' ? Math.sqrt(d.wins) * CONSTRUCTOR_SCALE + 5 : Math.sqrt((d.champs || 0) + 1) * 4 + 4
  }
  function getRacesRadius(d) {
    return d.type === 'constructor' ? Math.sqrt(d.races || 0) * CONSTRUCTOR_SCALE + 5 : 0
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

  function scheduleDraw() {
    if (!canvasEl || !ctx || drawScheduled) return
    drawScheduled = true
    requestAnimationFrame(() => {
      drawScheduled = false
      draw()
    })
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

  function riderConnectedToPassingConstructor(riderId) {
    if (!constructorFilterActive) return true
    return effectiveLinks.some((l) => {
      const sid = typeof l.source === 'object' ? l.source.id : l.source
      const tid = typeof l.target === 'object' ? l.target.id : l.target
      const otherId = sid === riderId ? tid : tid === riderId ? sid : null
      return otherId != null && effectiveConstructorIdSet.has(otherId)
    })
  }

  function nodeOpacity(d) {
    if (nodeIdsVisibleInPlayYear != null && !nodeIdsVisibleInPlayYear.has(d.id)) return 0
    if (filterNodeId && !(connectedToFilter && connectedToFilter.has(d.id))) return 0.12
    if (searchTerm && matchingNodeIds && !matchingNodeIds.has(d.id)) return 0.12
    // Hide (opacity 0) constructors and riders that don't pass filters (effective sets include fallback when filter would hide everyone)
    if (d.type === 'constructor' && !effectiveConstructorIdSet.has(d.id)) return 0
    if (d.type === 'rider' && !effectiveRiderIdsPassingFilter.has(d.id)) return 0
    if (d.type === 'rider' && constructorFilterActive && !riderConnectedToPassingConstructor(d.id)) return 0
    if (!riderPassesRiderFilter(d)) return 0
    return 1
  }

  function nodeStrokeWidth(d) {
    const base = d.type === 'constructor' ? 2 : 1.2
    if (!hoveredNodeId) return base
    if (d.id === hoveredNodeId) return base * 1.8
    const connected = effectiveLinks.some(l => {
      const s = typeof l.source === 'object' ? l.source.id : l.source
      const t = typeof l.target === 'object' ? l.target.id : l.target
      return (s === d.id && t === hoveredNodeId) || (t === d.id && s === hoveredNodeId)
    })
    return connected ? base * 1.8 : base
  }

  function nodeNeedsGlow(d) {
    if (hoveredNodeId && d.id === hoveredNodeId) return true
    return d.type === 'constructor'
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
    const panel2 = typeof document !== 'undefined'
      ? getComputedStyle(document.documentElement).getPropertyValue('--panel2').trim()
      : ''
    const strokeColorFallback = panel2 || DRAW_PALETTE.dark

    ctx.clearRect(0, 0, W, H)
    ctx.save()
    ctx.setTransform(k, 0, 0, k, zoomTransform.x, zoomTransform.y)

    // Precompute link visibility/opacity/highlight once
    const visibleLinks = []
    for (const d of edgeData) {
      if (!linkVisible(d)) continue
      const op = linkStrokeOpacity(d)
      if (op <= 0) continue
      visibleLinks.push({ d, op, highlight: linkHighlight(d) })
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
        if (isDashedOrDotted) ctx.setLineDash([4, 4])
        else ctx.setLineDash([])
        const inTimeframe = linkInTimeframe(d)
        if (inTimeframe) {
          ctx.strokeStyle = highlight ? (constructorNode.color || DRAW_PALETTE.pink) : DRAW_LINK_OPACITY
          ctx.globalAlpha = op
        } else {
          ctx.strokeStyle = highlight ? (darken25x(constructorNode.color) || DRAW_PALETTE.dark) : 'rgba(255,255,255,0.10)'
          ctx.globalAlpha = op / 1.2
        }
        ctx.beginPath()
        if (lineStyle === 'wavy') {
          const dx = x2 - x1
          const dy = y2 - y1
          const len = Math.hypot(dx, dy) || 1
          const nx = -dy / len
          const ny = dx / len
          const waveAmplitude = 2
          const WAVY_LINK_WAVE_COUNT = 6
          const step = Math.min(0.02, 0.08 / Math.max(0.3, k))
          ctx.moveTo(x1, y1)
          for (let t = step; t < 1; t += step) {
            const phase = t * WAVY_LINK_WAVE_COUNT * 2 * Math.PI
            const x = x1 + t * dx + Math.sin(phase) * waveAmplitude * nx
            const y = y1 + t * dy + Math.sin(phase) * waveAmplitude * ny
            ctx.lineTo(x, y)
          }
          ctx.lineTo(x2, y2)
        } else {
          ctx.moveTo(x1, y1)
          ctx.lineTo(x2, y2)
        }
        ctx.stroke()
      }
      ctx.setLineDash([])
      ctx.globalAlpha = 1
    }

    // Split links so hovered rider links render on top
    const baseLinks = topRiderId ? visibleLinks.filter(({ d }) => !isLinkIncidentToRider(d, topRiderId)) : visibleLinks
    const topLinks = topRiderId ? visibleLinks.filter(({ d }) => isLinkIncidentToRider(d, topRiderId)) : []

    // Links — line thickness by rider wins with this constructor; style: solid | dotted | wavy (when d.lineStyle set)
    drawLinks(baseLinks)
    if (topLinks.length) drawLinks(topLinks)

    // Precompute node opacities and stroke widths once
    const nodeStyles = []
    for (const d of nodes) {
      const op = nodeOpacity(d)
      if (op <= 0) continue
      nodeStyles.push({ d, op, strokeWidth: nodeStrokeWidth(d) })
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
        // Races hexagon (behind): same color, dimmer; 4px rounded corners
        ctx.globalAlpha = op * 0.6
        ctx.fillStyle = fillColor
        drawRoundedHexagon(ctx, x, y, rRaces, 4)
        ctx.fill()
        // Stroke races hexagon with 2px dark variant
        ctx.strokeStyle = strokeColor
        ctx.lineWidth = strokePx
        ctx.globalAlpha = op
        drawRoundedHexagon(ctx, x, y, rRaces, 4)
        ctx.stroke()
        // Wins hexagon (front): only if constructor has wins; 4px rounded corners
        if ((d.wins || 0) > 0) {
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
        const conChamps = d.champs ?? 0
        if (conChamps > 0) {
          ctx.globalAlpha = op
          ctx.fillStyle = isColorLight(fillColor) ? '#000000' : '#ffffff'
          ctx.font = `600 ${9 * labelScale}px 'Space Mono', monospace`
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          ctx.fillText(String(conChamps), x, y)
        }
      } else {
        // Rider: same styling for all — dark fill + white border; champions get ring on top
        const isRiderHovered = d.id === hoveredNodeId
        const fillOp = op * (isRiderHovered ? 0.9 : 0.8)
        const strokeOp = op * (isRiderHovered ? 0.9 : 0.45)
        ctx.fillStyle = `rgba(10,10,10,${fillOp})`
        ctx.strokeStyle = `rgba(255,255,255,${strokeOp})`
        ctx.lineWidth = lw
        ctx.beginPath()
        ctx.arc(x, y, r, 0, Math.PI * 2)
        ctx.fill()
        ctx.stroke()
        // Champion ring: 1 champ = full circle; N champs = N segments around the node (dotted line)
        const champs = d.champs || 0
        if (champs > 0) {
          const ringRadius = r + 3
          ctx.strokeStyle = `rgba(255,204,0,${op * 0.95})`
          ctx.lineWidth = 2
          ctx.lineCap = 'round'
          if (champs === 1) {
            ctx.beginPath()
            ctx.arc(x, y, ringRadius, 0, Math.PI * 2)
            ctx.stroke()
          } else {
            const segmentRatio = 0.82
            const segmentSpan = (2 * Math.PI / champs) * segmentRatio
            const gapStart = (2 * Math.PI / champs) * (1 - segmentRatio) / 2
            for (let i = 0; i < champs; i++) {
              const startAngle = (i * 2 * Math.PI / champs) + gapStart
              const endAngle = startAngle + segmentSpan
              ctx.beginPath()
              ctx.arc(x, y, ringRadius, startAngle, endAngle)
              ctx.stroke()
            }
          }
        }
        // Championship count in center (riders): same resizing as constructor titles/champ (labelScale from 1.1 down to 0.6, then scales)
        const riderChamps = d.champs ?? 0
        if (riderChamps > 0) {
          ctx.globalAlpha = op
          ctx.fillStyle = 'rgba(255,255,255,0.95)'
          ctx.font = `${9 * labelScale}px 'Space Mono', monospace`
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          ctx.fillText(String(riderChamps), x, y)
        }
      }
    }

    for (const s of baseNodeStyles) drawNode(s)
    if (topNodeStyle) drawNode(topNodeStyle)
    ctx.globalAlpha = 1

    // Labels — constructors: resized from zoom 1.1 to 0.6 then scale; riders: fixed size
    const RIDER_LABEL_OPACITY = 0.4
    const RIDER_LABEL_OPACITY_HOVER = 0.9
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const drawLabel = ({ d, op }) => {
      const x = d.x ?? 0
      const y = d.y ?? 0
      const dy = d.type === 'constructor'
        ? -(Math.sqrt(d.wins) * CONSTRUCTOR_SCALE + 9 * labelScale)
        : -(Math.sqrt((d.champs || 0) + 1) * 4 + 8)
      const isRider = d.type === 'rider'
      const isHoveredOrSelected = d.id === hoveredNodeId ||
        (filterNodeId && connectedToFilter && connectedToFilter.has(d.id)) ||
        (matchingNodeIds && matchingNodeIds.has(d.id))
      const labelAlpha = isRider
        ? (isHoveredOrSelected ? op * RIDER_LABEL_OPACITY_HOVER : op * RIDER_LABEL_OPACITY)
        : op
      ctx.globalAlpha = labelAlpha
      ctx.fillStyle = d.type === 'constructor' ? '#ffffff' : DRAW_WHITE
      ctx.font = d.type === 'constructor' ? `${10 * labelScale}px 'Space Mono', monospace` : "8px 'Space Mono', monospace"
      ctx.fillText(d.label ?? '', x, y + dy)
    }
    const topLabelStyle = topRiderId ? nodeStyles.find((s) => s.d.id === topRiderId) : null
    const baseLabelStyles = topLabelStyle ? nodeStyles.filter((s) => s.d.id !== topRiderId) : nodeStyles
    for (const s of baseLabelStyles) drawLabel(s)
    if (topLabelStyle) drawLabel(topLabelStyle)
    ctx.globalAlpha = 1

    // Single chip per link when rider is hovered or selected: wins and championships for this Rider<->Constructor link only (not totals)
    // Draw after links/nodes/labels so it sits above everything else.
    // Size: fixed screen size from zoom CHIP_ZOOM_ANCHOR (1.5) down to CHIP_ZOOM_SCALE_BELOW (0.6); below 0.6 the chicklet scales with zoom.
    const selectedIsRider = filterNodeId && nodes.some((n) => n.type === 'rider' && n.id === filterNodeId)
    const riderHighlightId = hoveredIsRider ? hoveredNodeId : selectedIsRider ? filterNodeId : null
    if (riderHighlightId) {
      const riderNode = nodes.find((n) => n.type === 'rider' && n.id === riderHighlightId)
      if (riderNode) {
        const chipScale = k >= CHIP_ZOOM_SCALE_BELOW
          ? CHIP_ZOOM_ANCHOR / k
          : CHIP_ZOOM_ANCHOR / CHIP_ZOOM_SCALE_BELOW
        const padding = 10 * chipScale
        const chipH = 10 * chipScale + 2 /* 1px top + 1px bottom padding */
        const gapFromNode = 16 * chipScale
        const fontPx = 9 * chipScale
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
          const x1 = src.x ?? 0
          const y1 = src.y ?? 0
          const x2 = tgt.x ?? 0
          const y2 = tgt.y ?? 0
          const dx = x2 - x1
          const dy = y2 - y1
          const len = Math.hypot(dx, dy) || 1
          const chipText = champsForThisLink > 0
            ? `${winsForThisLink} win${winsForThisLink !== 1 ? 's' : ''} | ${champsForThisLink} Rider champ${champsForThisLink !== 1 ? 's' : ''}.`
            : `${winsForThisLink} win${winsForThisLink !== 1 ? 's' : ''}`
          const chipW = ctx.measureText(chipText).width + padding
          const riderR = getNodeRadius(riderEnd)
          const distFromRider = riderR + gapFromNode + chipW / 2
          const t = Math.min(1, distFromRider / len)
          const cx = x1 + t * dx
          const cy = y1 + t * dy
          let angle = Math.atan2(dy, dx)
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

    if (hoveredConstructor) {
      const d = nodes.find(n => n.type === 'constructor' && n.id === hoveredConstructor.id)
      if (d) {
        const r = Math.max(getNodeRadius(d), getRacesRadius(d))
        const btnScale = getConstructorButtonScale()
        const gapFromNode = CONSTRUCTOR_BUTTON_GAP_FROM_NODE * btnScale
        const bx = d.x - r - gapFromNode
        const by = d.y
        const btnRadius = getConstructorButtonRadius()
        const scale = 0.9
        const rDraw = btnRadius * scale

        // Info-hexagon button (hexagon with slight rounding) at 90% size; size/gap fixed on screen from zoom 1.8 to 0.6, then scales
        const fillColor = d.color || DRAW_PALETTE.pink
        const iconColor = d.colorDark || darken25x(fillColor)
        ctx.save()
        ctx.fillStyle = fillColor
        ctx.strokeStyle = strokeColorFallback
        ctx.lineWidth = 1.5 * btnScale
        drawRoundedHexagon(ctx, bx, by, rDraw, 2 * btnScale)
        ctx.fill()
        ctx.stroke()

        // Inner icon: smaller hexagon outline + "i" letter (same as node color but darker for contrast)
        const innerR = rDraw * 0.6
        ctx.strokeStyle = iconColor
        ctx.lineWidth = 1 * btnScale
        drawHexagon(ctx, bx, by, innerR)
        ctx.stroke()

        ctx.fillStyle = iconColor
        ctx.font = `${7 * btnScale}px 'Space Mono', monospace`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText('i', bx, by + 0.5 * btnScale)
        ctx.restore()
      }
    }

    // Play mode: show current year and era at top center (screen space)
    if ($timelinePlay?.active && $timelinePlay?.year != null) {
      ctx.save()
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      const topY = 20
      const fontFamily =
        (typeof document !== 'undefined' && getComputedStyle(document.documentElement).getPropertyValue('--font-mono').trim()) ||
        "'Space Mono', 'Courier New', monospace"
      ctx.textAlign = 'center'
      ctx.textBaseline = 'top'
      ctx.font = `bold 1.6rem ${fontFamily}`
      ctx.fillStyle = 'rgba(255, 255, 255, 0.7)'
      ctx.fillText(String($timelinePlay.year), W / 2, topY)
      const eraLabel = $timelinePlay.year >= 2002 ? 'MotoGP era' : 'Pre-MotoGP era'
      ctx.font = `0.8rem ${fontFamily}`
      ctx.fillStyle = 'rgba(255, 255, 255, 0.4)'
      ctx.fillText(eraLabel, W / 2, topY + 32)
      ctx.restore()
    }

    ctx.restore()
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
      const r = d.type === 'constructor'
        ? Math.max(getNodeRadius(d), getRacesRadius(d))
        : getNodeRadius(d)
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

  /** Constructor info button: fixed screen size from CONSTRUCTOR_BUTTON_ZOOM_ANCHOR (1.8) down to CONSTRUCTOR_BUTTON_SCALE_BELOW (0.6); below that scales with zoom. Returns graph-space radius. */
  function getConstructorButtonRadius() {
    const k = zoomTransform.k
    const baseGraphR = 11
    const screenRAtAnchor = baseGraphR * CONSTRUCTOR_BUTTON_ZOOM_ANCHOR
    if (k >= CONSTRUCTOR_BUTTON_SCALE_BELOW) return screenRAtAnchor / k
    return screenRAtAnchor / CONSTRUCTOR_BUTTON_SCALE_BELOW
  }

  /** Scale factor for constructor button (gap, stroke, font): same zoom logic as getConstructorButtonRadius. */
  function getConstructorButtonScale() {
    const k = zoomTransform.k
    if (k >= CONSTRUCTOR_BUTTON_SCALE_BELOW) return CONSTRUCTOR_BUTTON_ZOOM_ANCHOR / k
    return CONSTRUCTOR_BUTTON_ZOOM_ANCHOR / CONSTRUCTOR_BUTTON_SCALE_BELOW
  }

  function isOverRidersButton(graphX, graphY) {
    if (!hoveredConstructor || !simulation) return false
    const d = simulation.nodes().find(n => n.type === 'constructor' && n.id === hoveredConstructor.id)
    if (!d) return false
    const r = Math.max(getNodeRadius(d), getRacesRadius(d))
    const gapFromNode = CONSTRUCTOR_BUTTON_GAP_FROM_NODE * getConstructorButtonScale()
    const bx = d.x - r - gapFromNode
    const by = d.y
    const btnRadius = getConstructorButtonRadius()
    return Math.hypot(graphX - bx, graphY - by) <= btnRadius
  }

  /** Build tooltip content for a node (constructor or rider). */
  function getTooltipContent(node) {
    const filteredManuId = (filterNodeId && constructors.some((c) => c.id === filterNodeId) ? filterNodeId : '')
    const constructorsById = new Map(constructors.map((c) => [c.id, c]))
    const conName = (cid) => constructorsById.get(cid)?.name ?? cid
    const conColor = (cid) => constructorsById.get(cid)?.color ?? 'rgba(255,255,255,0.75)'
    const fmtManu = (cid) => `<span class="tt-manu" style="color:${conColor(cid)}">${conName(cid)}</span>`
    const rowClass = (cid) => (filteredManuId ? (cid === filteredManuId ? 'tooltip-highlight' : 'tooltip-dim') : '')
    const limitRows = (rows, max = 9) => (rows.length <= max ? rows : [...rows.slice(0, max), ['__more__', rows.length - max]])
    const hasTimeRange = !$timelinePlay?.active && rangeMin != null && rangeMax != null
    const timeRangeHeader = hasTimeRange ? `<div class="tt-range">${rangeMin} – ${rangeMax}</div>` : ''

    if (node.type === 'constructor') {
      const wins = node.wins ?? 0
      const races = node.races ?? 0
      const champs = node.champs ?? 0
      const hasInRange = node.winsInRange !== undefined
      const champsInRange = node.champsInRange ?? champs
      const winsInRange = node.winsInRange ?? wins
      const racesInRange = node.racesInRange ?? races
      const showChamps = hasInRange ? champsInRange : champs
      const showWins = hasInRange ? winsInRange : wins
      const showRaces = hasInRange ? racesInRange : races
      const champChip = showChamps > 0 ? `<div class="tt-sub"><span class="gold">${showChamps}× Champion</span></div>` : ''
      const con = constructorsById.get(node.id)
      const segments = con?.segments ?? []
      const isActive = segments.some(([start, end]) => end >= CURRENT_YEAR)
      const html =
        timeRangeHeader +
        `<div class="tt-name">${node.label ?? node.name}</div>` +
        champChip +
        `<div class="tt-section tt-section-totals">` +
          `<div class="tt-section-title">Totals</div>` +
          `<div class="tt-kv">` +
            `<div class="tt-k">Championships</div><div class="tt-v">${showChamps}</div>` +
            `<div class="tt-k">Wins</div><div class="tt-v">${showWins}</div>` +
            `<div class="tt-k">Races</div><div class="tt-v">${showRaces}</div>` +
          `</div>` +
        `</div>`
      return { html, kind: 'constructor', accent: node.color || 'var(--accent)', badge: isActive ? 'Active' : '' }
    }

    const wins = node.wins ?? 0
    const total = node.totalRaces ?? 0
    const champs = node.champs ?? 0
    const hasInRange = node.winsInRange !== undefined
    const winsInRange = node.winsInRange ?? wins
    const totalRacesInRange = node.totalRacesInRange ?? total
    const champsInRange = node.champsInRange ?? champs
    const winsByConInRange = node.winsByConstructorInRange || node.winsByConstructor || {}
    const racesByConInRange = node.racesByConstructorInRange || node.racesByConstructor || {}
    const champsByConInRange = node.champsByConstructorInRange || node.champsByConstructor || {}
    const tooltipConIdSet = selectedManufacturerIds.length > 0 ? selectedManufacturerIdSet : null
    let winsEntries = (hasInRange ? Object.entries(winsByConInRange) : Object.entries(node.winsByConstructor || {})).filter(([, w]) => Number(w) > 0).sort((a, b) => b[1] - a[1])
    let racesEntries = (hasInRange ? Object.entries(racesByConInRange) : Object.entries(node.racesByConstructor || {})).filter(([, n]) => Number(n) > 0).sort((a, b) => b[1] - a[1])
    let titlesEntries = (hasInRange ? Object.entries(champsByConInRange) : Object.entries(node.champsByConstructor || {})).filter(([, n]) => Number(n) > 0).sort((a, b) => b[1] - a[1])
    if (tooltipConIdSet) {
      winsEntries = winsEntries.filter(([cid]) => tooltipConIdSet.has(cid))
      racesEntries = racesEntries.filter(([cid]) => tooltipConIdSet.has(cid))
      titlesEntries = titlesEntries.filter(([cid]) => tooltipConIdSet.has(cid))
    }
    const showWins = tooltipConIdSet ? winsEntries.reduce((s, [, w]) => s + Number(w), 0) : (hasInRange ? winsInRange : wins)
    const showTotal = tooltipConIdSet ? racesEntries.reduce((s, [, n]) => s + Number(n), 0) : (hasInRange ? totalRacesInRange : total)
    const showChamps = tooltipConIdSet ? titlesEntries.reduce((s, [, n]) => s + Number(n), 0) : (hasInRange ? champsInRange : champs)
    const champChip = showChamps > 0 ? `<div class="tt-sub"><span class="gold">${showChamps}× Champion</span></div>` : ''
    const winsRows = limitRows(winsEntries).map(([cid, w]) =>
      cid === '__more__' ? `<div class="tt-row"><span class="tt-k">+${w} more</span><span class="tt-v"></span></div>` : `<div class="tt-row ${rowClass(cid)}"><span>${fmtManu(cid)}</span><span class="tt-v">${w}</span></div>`
    ).join('')
    const racesRows = limitRows(racesEntries).map(([cid, n]) =>
      cid === '__more__' ? `<div class="tt-row"><span class="tt-k">+${n} more</span><span class="tt-v"></span></div>` : `<div class="tt-row ${rowClass(cid)}"><span>${fmtManu(cid)}</span><span class="tt-v">${n}</span></div>`
    ).join('')
    const titlesRows = limitRows(titlesEntries, 7).map(([cid, n]) =>
      cid === '__more__' ? `<div class="tt-row"><span class="tt-k">+${n} more</span><span class="tt-v"></span></div>` : `<div class="tt-row ${rowClass(cid)}"><span>${fmtManu(cid)}</span><span class="tt-v">${n}</span></div>`
    ).join('')
    let rodeForChampionConstructorIds = Object.entries(node.rodeForChampionConstructorByConstructor || {}).filter(([, v]) => v === true).map(([cid]) => cid)
    if (tooltipConIdSet) rodeForChampionConstructorIds = rodeForChampionConstructorIds.filter((cid) => tooltipConIdSet.has(cid))
    const rodeChampRows = limitRows(rodeForChampionConstructorIds.map((cid) => [cid, 1]), 7).map(([cid, n]) =>
      cid === '__more__' ? `<div class="tt-row"><span class="tt-k">+${n} more</span><span class="tt-v"></span></div>` : `<div class="tt-row ${rowClass(cid)}"><span>${fmtManu(cid)}</span><span class="tt-v"></span></div>`
    ).join('')
    const maxSegments = 8
    const buildStackedBar = (entries, totalVal) => {
      if (!totalVal || !entries.length) return `<div class="tt-stacked-bar tt-stacked-bar-empty"></div>`
      const shown = entries.length <= maxSegments ? entries : [...entries.slice(0, maxSegments - 1), ['__other__', entries.slice(maxSegments - 1).reduce((s, [, v]) => s + v, 0)]]
      let remainder = 100
      const segments = shown.map(([cid, v], i) => {
        const isLast = i === shown.length - 1
        const pct = isLast ? remainder : (totalVal > 0 ? Math.round((v / totalVal) * 1000) / 10 : 0)
        if (!isLast) remainder -= pct
        const color = cid === '__other__' ? 'rgba(255,255,255,0.2)' : conColor(cid)
        const title = cid === '__other__' ? `Other: ${v}` : `${conName(cid)}: ${v}`
        return `<span class="tt-stacked-segment" style="width:${pct}%;background:${color}" title="${title.replace(/"/g, '&quot;')}"></span>`
      }).join('')
      return `<div class="tt-stacked-bar">${segments}</div>`
    }
    const champBar = buildStackedBar(titlesEntries, showChamps)
    const winsBar = buildStackedBar(winsEntries, showWins)
    const racesBar = buildStackedBar(racesEntries, showTotal)
    let html =
      timeRangeHeader +
      `<div class="tt-rider-section">` +
      `<div class="tt-name">${node.label ?? node.name}</div>` + champChip + `</div>` +
      `<div class="tt-section tt-section-totals">` +
        `<div class="tt-section-title">Totals</div><div class="tt-totals-rows">` +
          `<div class="tt-total-row"><div class="tt-total-kv"><span class="tt-k">Championships</span><span class="tt-v">${showChamps}</span></div>` + champBar + `</div>` +
          `<div class="tt-total-row"><div class="tt-total-kv"><span class="tt-k">Wins</span><span class="tt-v">${showWins}</span></div>` + winsBar + `</div>` +
          `<div class="tt-total-row"><div class="tt-total-kv"><span class="tt-k">Races</span><span class="tt-v">${showTotal}</span></div>` + racesBar + `</div>` +
        `</div></div>`
    if (winsEntries.length) html += `<div class="tt-section"><div class="tt-section-title">Wins by constructor</div><div class="tt-list">${winsRows}</div></div>`
    if (racesEntries.length > 1) html += `<div class="tt-section"><div class="tt-section-title">Races by constructor</div><div class="tt-list">${racesRows}</div></div>`
    if (titlesEntries.length) html += `<div class="tt-section"><div class="tt-section-title">Titles by constructor</div><div class="tt-list">${titlesRows}</div></div>`
    if (rodeForChampionConstructorIds.length) html += `<div class="tt-section"><div class="tt-section-title">Rode for champion constructor</div><div class="tt-list">${rodeChampRows}</div></div>`
    return { html, kind: 'rider', accent: showChamps > 0 ? 'var(--gold)' : 'var(--accent)' }
  }

  /** Pick a random custom-color constructor that is visible at the current play year, then show highlight. */
  function pickAndShowPlayHighlight() {
    const play = get(timelinePlay)
    const year = play?.year
    const rangeStart = play?.rangeStart
    if (year == null || rangeStart == null || !play?.active) return
    const visibleConstructorIds = new Set(
      effectiveLinks
        .filter((l) => l.years && l.years.some((y) => y >= rangeStart && y <= year))
        .map((l) => (typeof l.target === 'object' ? l.target.id : l.target))
    )
    const customColorVisible = constructors.filter(
      (c) =>
        c.color &&
        c.color !== DEFAULT_CONSTRUCTOR_COLOR &&
        visibleConstructorIds.has(c.id)
    )
    if (customColorVisible.length === 0) return
    const constructor = customColorVisible[Math.floor(Math.random() * customColorVisible.length)]
    showPlayHighlight(constructor)
  }

  function showPlayHighlight(constructor) {
    if (!simulation || !canvasEl) return
    const node = simulation.nodes().find((n) => n.type === 'constructor' && n.id === constructor.id)
    if (!node || node.x == null || node.y == null) return
    if (hoveredConstructorTimeout) clearTimeout(hoveredConstructorTimeout)
    hoveredConstructorTimeout = null
    hoveredNodeId = node.id
    hoveredConstructor = { id: node.id, label: node.label }
    playHighlightConstructorId = node.id
    const tip = getTooltipContent(node)
    const rect = canvasEl.getBoundingClientRect()
    const sx = rect.width / canvasEl.width
    const sy = rect.height / canvasEl.height
    const outerR = getRacesRadius(node)
    const [cx, cy] = zoomTransform.apply([
      node.x + outerR,
      node.y,
    ])
    const anchorX = rect.left + cx * sx + 2
    const anchorY = rect.top + cy * sy
    let avoidSegments = null
    let avoidRects = null
    try {
      const nodeR = Math.max(getNodeRadius(node), getRacesRadius(node))
      const halfW = nodeR * zoomTransform.k * sx
      const halfH = nodeR * zoomTransform.k * sy
      const pad = 6
      const [ncx, ncy] = zoomTransform.apply([node.x, node.y])
      const nodeCenterX = rect.left + ncx * sx
      const nodeCenterY = rect.top + ncy * sy
      avoidRects = [{
        left: nodeCenterX - halfW - pad,
        top: nodeCenterY - halfH - pad,
        right: nodeCenterX + halfW + pad,
        bottom: nodeCenterY + halfH + pad,
      }]
      const edgeData = simulation.force('link')?.links?.() || []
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
      const gapFromNode = CONSTRUCTOR_BUTTON_GAP_FROM_NODE * getConstructorButtonScale()
      const bx = node.x - nodeR - gapFromNode
      const by = node.y
      const btnRadius = getConstructorButtonRadius()
      const verts = []
      for (let i = 0; i <= 6; i++) {
        const a = -Math.PI / 2 + (i * Math.PI / 3)
        const vx = bx + btnRadius * Math.cos(a)
        const vy = by + btnRadius * Math.sin(a)
        const [gx, gy] = zoomTransform.apply([vx, vy])
        verts.push({ x: rect.left + gx * sx, y: rect.top + gy * sy })
      }
      for (let i = 0; i < 6; i++) {
        segs.push({ x1: verts[i].x, y1: verts[i].y, x2: verts[i + 1].x, y2: verts[i + 1].y })
      }
      avoidSegments = segs.length ? segs : null
    } catch (e) {
      avoidSegments = null
    }
    showTooltip(tip.html, null, {
      kind: tip.kind,
      accent: tip.accent,
      badge: tip.badge,
      anchorX,
      anchorY,
      bounds: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom },
      avoidSegments,
      avoidRects,
    })
    scheduleDraw()
  }

  function clearPlayHighlight() {
    hideTooltip()
    hoveredNodeId = null
    hoveredConstructor = null
    playHighlightConstructorId = null
    scheduleDraw()
  }

  function handleCanvasPointer(event) {
    if (draggingNode) return
    const pt = getCanvasPoint(event)
    if (!pt) return
    const [gx, gy] = pt
    if (isOverRidersButton(gx, gy)) {
      canvasEl.style.cursor = 'pointer'
      return
    }
    const node = getNodeAt(gx, gy)
    if (node && nodeOpacity(node) === 1) {
      canvasEl.style.cursor = 'pointer'
      if (playHighlightConstructorId != null) return
      if (hoveredNodeId !== node.id) {
        hoveredNodeId = node.id
        hoveredConstructor = node.type === 'constructor' ? { id: node.id, label: node.label } : null
        if (hoveredConstructorTimeout) clearTimeout(hoveredConstructorTimeout)
        hoveredConstructorTimeout = null
        const tip = getTooltipContent(node)
        const rect = canvasEl?.getBoundingClientRect()
        let anchorX = event.clientX
        let anchorY = event.clientY
        let avoidSegments = null
        let avoidRects = null
        if (rect && node.x != null && node.y != null && canvasEl?.width && canvasEl?.height) {
          const sx = rect.width / canvasEl.width
          const sy = rect.height / canvasEl.height
          if (node.type === 'constructor') {
            const outerR = getRacesRadius(node)
            const [cx, cy] = zoomTransform.apply([node.x + outerR, node.y])
            anchorX = rect.left + cx * sx + 2
            anchorY = rect.top + cy * sy
          } else {
            const outerR = getNodeRadius(node)
            const [cx, cy] = zoomTransform.apply([node.x + outerR, node.y])
            anchorX = rect.left + cx * sx + 2
            anchorY = rect.top + cy * sy
          }

          // Node bounding rect (in client px) so the tooltip never overlays the node (use node center, not anchor)
          const nodeR = node.type === 'constructor'
            ? Math.max(getNodeRadius(node), getRacesRadius(node))
            : getNodeRadius(node)
          const halfW = nodeR * zoomTransform.k * sx
          const halfH = nodeR * zoomTransform.k * sy
          const pad = 6
          const [ncx, ncy] = zoomTransform.apply([node.x, node.y])
          const nodeCenterX = rect.left + ncx * sx
          const nodeCenterY = rect.top + ncy * sy
          avoidRects = [{
            left: nodeCenterX - halfW - pad,
            top: nodeCenterY - halfH - pad,
            right: nodeCenterX + halfW + pad,
            bottom: nodeCenterY + halfH + pad,
          }]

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
            // For constructor tooltip, add sidepanel button hexagon so tooltip never overlaps it
            if (node.type === 'constructor') {
              const r = Math.max(getNodeRadius(node), getRacesRadius(node))
              const gapFromNode = CONSTRUCTOR_BUTTON_GAP_FROM_NODE * getConstructorButtonScale()
              const bx = node.x - r - gapFromNode
              const by = node.y
              const btnRadius = getConstructorButtonRadius()
              const verts = []
              for (let i = 0; i <= 6; i++) {
                const a = -Math.PI / 2 + (i * Math.PI / 3)
                const vx = bx + btnRadius * Math.cos(a)
                const vy = by + btnRadius * Math.sin(a)
                const [gx, gy] = zoomTransform.apply([vx, vy])
                verts.push({ x: rect.left + gx * sx, y: rect.top + gy * sy })
              }
              for (let i = 0; i < 6; i++) {
                segs.push({ x1: verts[i].x, y1: verts[i].y, x2: verts[i + 1].x, y2: verts[i + 1].y })
              }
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
        })
        scheduleDraw()
      }
      return
    }
    canvasEl.style.cursor = 'default'
    hideTooltip()
    hoveredNodeId = null
    if (hoveredConstructorTimeout) clearTimeout(hoveredConstructorTimeout)
    hoveredConstructorTimeout = setTimeout(() => { hoveredConstructor = null }, 2000)
    scheduleDraw()
  }

  function handleCanvasLeave() {
    if (draggingNode) return
    if (playHighlightConstructorId != null) return
    hideTooltip()
    hoveredNodeId = null
    if (hoveredConstructorTimeout) clearTimeout(hoveredConstructorTimeout)
    hoveredConstructorTimeout = setTimeout(() => { hoveredConstructor = null }, 2000)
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
    node.fx = node.x
    node.fy = node.y
    simulation.alphaTarget(0.06).restart()
    window.addEventListener('mousemove', handleDragMove)
    window.addEventListener('mouseup', handleDragEnd)
  }

  function handleDragMove(event) {
    if (!draggingNode || !canvasEl) return
    const pt = getCanvasPoint(event)
    if (pt) {
      draggingNode.fx = pt[0]
      draggingNode.fy = pt[1]
      scheduleDraw()
    }
  }

  function handleDragEnd() {
    if (!draggingNode) return
    window.removeEventListener('mousemove', handleDragMove)
    window.removeEventListener('mouseup', handleDragEnd)
    simulation.alphaTarget(0)
    draggingNode = null
    scheduleDraw()
  }

  function handleCanvasClick(event) {
    if (panelConstructor) {
      closeRidersPanel()
      return
    }
    const pt = getCanvasPoint(event)
    if (!pt) return
    const [gx, gy] = pt
    if (isOverRidersButton(gx, gy)) {
      if (hoveredConstructor) openRidersPanel(hoveredConstructor)
      return
    }
    const node = getNodeAt(gx, gy)
    if (!node) return
    if (event.detail === 2) {
      event.preventDefault()
      event.stopPropagation()
      if (filterNodeId === node.id) {
        resetFilter()
        return
      }
      filterNodeIdStore.set(node.id)
      filterNodeId = node.id
      connectedToFilter = getConnectedNodeIds(node.id)
      scheduleDraw()
      return
    }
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
      simulation.nodes().forEach(n => { n.fx = null; n.fy = null })
      simulation.alpha(0.3).restart()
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
  }

  function closeRidersPanel() {
    panelConstructor = null
    panelProfile = null
    panelRiders = []
  }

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
      id: c.id, label: c.name, wins: c.wins, races: c.races, champion: c.champion, champs: c.champs ?? 0, color: c.color, colorDark: c.colorDark, strokeColor: c.strokeColor, type: 'constructor',
    }))
    const riderNodes = riders.map(r => ({ ...r, type: 'rider' }))
    const allNodes = [...constructorNodes, ...riderNodes]
    const edgeData = effectiveLinks.map(l => ({ source: l.source, target: l.target, lineStyle: l.lineStyle }))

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

    simulation = d3.forceSimulation(allNodes)
      .velocityDecay(0.62)
      .alphaDecay(0.045)
      .force('link', d3.forceLink(edgeData).id(d => d.id).distance(56).strength(0.82))
      .force('charge', d3.forceManyBody().strength(-165))
      .force('center', d3.forceCenter(W / 2, H / 2))
      .force('collision', d3.forceCollide().radius(d => d.type === 'constructor'
        ? Math.sqrt(Math.max(d.wins || 0, d.races || 0)) * CONSTRUCTOR_SCALE + 18 : 16))
      .on('tick', () => {
        if (simulation.alpha() < 0.02) {
          scheduleDraw()
          return
        }
        if (!drawScheduled) {
          drawScheduled = true
          requestAnimationFrame(() => {
            drawScheduled = false
            draw()
          })
        }
      })

    // Manual drag (capture phase so we grab the node before zoom can pan)
    canvasEl.addEventListener('mousedown', handleCanvasMousedown, true)

    canvasEl.addEventListener('mousemove', handleCanvasPointer)
    canvasEl.addEventListener('mouseleave', handleCanvasLeave)
    canvasEl.addEventListener('click', handleCanvasClick)

    draw()

    let resizeTimeout = null
    function onResize() {
      const size = getSize()
      if (size.W === W && size.H === H) return
      W = size.W
      H = size.H
      canvasEl.width = W
      canvasEl.height = H
      simulation.force('center', d3.forceCenter(W / 2, H / 2))
      simulation.alpha(0.5).restart()
      scheduleDraw()
    }

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        initSize()
        canvasEl.width = W
        canvasEl.height = H
        simulation.force('center', d3.forceCenter(W / 2, H / 2))
        simulation.alpha(0.5).restart()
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
      ro.disconnect()
      canvasEl.removeEventListener('mousedown', handleCanvasMousedown, true)
      canvasEl.removeEventListener('mousemove', handleCanvasPointer)
      canvasEl.removeEventListener('mouseleave', handleCanvasLeave)
      canvasEl.removeEventListener('click', handleCanvasClick)
      window.removeEventListener('mousemove', handleDragMove)
      window.removeEventListener('mouseup', handleDragEnd)
      simulation.stop()
    }
  })
</script>

<div class="net-section" class:maximize={maximizeChart}>
  {#if !maximizeChart}
    <SectionHeader moduleId="04" title="Rider–Constructor Network"
      subtitle="Multi-manufacturer riders · node size = championships · drag to rearrange (stays until reset) · scroll to zoom · double-click to filter">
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
              <header class="net-filter-panel-header">
                <h2 class="net-filter-panel-title">Filter data</h2>
                <button type="button" class="net-filter-panel-close" onclick={() => filterPanelOpen = false} aria-label="Close filter panel">
                  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18"/><path d="M6 6l12 12"/></svg>
                </button>
              </header>
              <div class="net-panel-row net-panel-row-reset">
                <button
                  type="button"
                  class="net-btn net-btn-reset-filters {hasAnyFilterApplied ? 'net-btn-reset-filters-pulse' : ''}"
                  disabled={!hasAnyFilterApplied}
                  onclick={resetAllFilters}
                  aria-label="Reset filters">
                  Reset filters
                </button>
              </div>
              <div class="net-panel-row net-panel-row-switch">
                <label for="net-search-input-sidebar" class="net-panel-row-label">Search</label>
                <div class="net-search net-search-btn-style net-panel-row-control">
                  <input
                    id="net-search-input-sidebar"
                    type="search"
                    class="net-search-input"
                    placeholder="Rider or manufacturer…"
                    bind:value={searchQuery}
                    autocomplete="off"
                    aria-label="Search rider or manufacturer"
                  />
                  {#if searchQuery}
                    <button type="button" class="net-search-clear" onclick={() => searchQuery = ''} aria-label="Clear search">
                      <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18"/><path d="M6 6l12 12"/></svg>
                    </button>
                  {/if}
                </div>
              </div>

      <div class="net-panel-section">
        <div class="net-panel-section-title">Constructors</div>
        <div class="net-panel-type-filter" role="group" aria-label="Filter by constructor type">
          {#each CONSTRUCTOR_TYPES as type}
            <label class="net-panel-row net-panel-row-switch net-switch-row">
              <span class="net-switch net-panel-row-control" class:on={selectedConstructorTypes.includes(type)}>
                <input
                  type="checkbox"
                  class="net-switch-input"
                  checked={selectedConstructorTypes.includes(type)}
                  onchange={() => toggleConstructorType(type)}
                  aria-label={type === 'semi-factory' ? 'Semi-factory' : type.charAt(0).toUpperCase() + type.slice(1)}
                />
                <span class="net-switch-track"><span class="net-switch-thumb"></span></span>
              </span>
              <span class="net-panel-row-label">{type === 'semi-factory' ? 'Semi-factory' : type.charAt(0).toUpperCase() + type.slice(1)} ({constructorCountByType[type] ?? 0})</span>
            </label>
          {/each}
          <label class="net-panel-row net-panel-row-switch net-switch-row">
            <span class="net-switch net-panel-row-control" class:on={constructorActiveOnly}>
              <input
                type="checkbox"
                class="net-switch-input"
                bind:checked={constructorActiveOnly}
                aria-label="Active only (running in current year)"
              />
              <span class="net-switch-track"><span class="net-switch-thumb"></span></span>
            </span>
            <span class="net-panel-row-label">Active ({activeConstructorCount})</span>
          </label>
        </div>
        <div class="net-panel-wins-range">
          <div class="net-panel-slider-block">
            <div class="net-panel-slider-title">Championships</div>
            <div class="net-wins-slider-row net-panel-slider-full">
              <input type="number" class="net-slider-num" min={0} max={effectiveMaxConstructorChamps} step="1" bind:value={constructorMinChamps}
                oninput={() => { if (Number(constructorMinChamps) > Number(constructorMaxChamps)) constructorMaxChamps = constructorMinChamps; tick().then(() => scheduleDraw()); }}
                aria-label="Championships min" />
              <div class="net-wins-track-wrap" bind:this={constructorChampsTrackWrap} role="group" aria-label="Constructor championships range"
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
                aria-label="Championships max" />
            </div>
          </div>
          <div class="net-panel-slider-block">
            <div class="net-panel-slider-title">Wins</div>
            <div class="net-wins-slider-row net-panel-slider-full">
              <input type="number" class="net-slider-num" min={0} max={effectiveMaxConstructorWins} step="1" bind:value={constructorMinWins}
                oninput={() => { if (Number(constructorMinWins) > Number(constructorMaxWins)) constructorMaxWins = constructorMinWins; tick().then(() => scheduleDraw()); }}
                aria-label="Constructor wins min" />
              <div class="net-wins-track-wrap" bind:this={constructorWinsTrackWrap} role="group" aria-label="Constructor wins range"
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
              aria-label="Constructor wins max" />
            </div>
          </div>
          <div class="net-panel-slider-block">
            <div class="net-panel-slider-title">Races</div>
            <div class="net-wins-slider-row net-panel-slider-full">
              <input type="number" class="net-slider-num" min={0} max={effectiveMaxConstructorRaces} step="1" bind:value={constructorMinRaces}
                oninput={() => { if (Number(constructorMinRaces) > Number(constructorMaxRaces)) constructorMaxRaces = constructorMinRaces; tick().then(() => scheduleDraw()); }}
                aria-label="Constructor races min" />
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
              aria-label="Constructor races max" />
            </div>
          </div>
        </div>
      </div>

      <div class="net-panel-section">
        <div class="net-panel-section-title">Riders</div>
        <div class="net-panel-options" role="group" aria-label="Rider type filter">
          <label class="net-panel-row net-panel-row-switch net-switch-row">
            <span class="net-switch net-panel-row-control" class:on={filterChampionsOnly}>
              <input type="checkbox" class="net-switch-input" bind:checked={filterChampionsOnly} aria-label="Champions only" />
              <span class="net-switch-track"><span class="net-switch-thumb"></span></span>
            </span>
            <span class="net-panel-row-label">Champions only ({championsOnlyCount})</span>
          </label>
          <label class="net-panel-row net-panel-row-switch net-switch-row">
            <span class="net-switch net-panel-row-control" class:on={filterRodeForNManufacturers}>
              <input type="checkbox" class="net-switch-input" bind:checked={filterRodeForNManufacturers} aria-label="Rode for N or more constructors" />
              <span class="net-switch-track"><span class="net-switch-thumb"></span></span>
            </span>
            <span class="net-panel-row-label">Rode for <input type="number" class="net-filter-n-inline" min="1" max={10} bind:value={riderFilterN}
              aria-label="Minimum number of constructors"
              disabled={!filterRodeForNManufacturers} /> const. ({rodeForNCount})</span>
          </label>
          <div class="net-panel-slider-block">
            <div class="net-panel-slider-title">Wins</div>
            <div class="net-wins-slider-row net-panel-slider-full">
              <input type="number" class="net-slider-num" min={0} max={effectiveMaxWins} step="1" bind:value={winsMin}
                oninput={() => { if (Number(winsMin) > Number(winsMax)) winsMax = winsMin; tick().then(() => scheduleDraw()); }}
                aria-label="Rider wins min" />
              <div class="net-wins-track-wrap" bind:this={winsTrackWrap} role="group" aria-label="Wins range"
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
                aria-label="Rider wins max" />
            </div>
          </div>
        </div>
      </div>

      <div class="net-panel-section net-panel-section-sub">
        <label class="net-panel-row net-panel-row-switch net-switch-row net-panel-row-wide">
          <span class="net-switch net-panel-row-control" class:on={excludeRidersWithZeroFinishes}>
            <input type="checkbox" id="net-exclude-zero-finishes" class="net-switch-input" bind:checked={excludeRidersWithZeroFinishes} aria-label="Exclude riders and constructors who never finished a race" />
            <span class="net-switch-track"><span class="net-switch-thumb"></span></span>
          </span>
          <span class="net-switch-label net-panel-row-label">Exclude zero finishes ({excludeZeroFinishesExcludedCount})</span>
        </label>
      </div>

      <div class="net-panel-section net-panel-section-sub">
        <label class="net-panel-row net-panel-row-switch net-switch-row net-panel-row-wide">
          <span class="net-switch net-panel-row-control" class:on={displayOnlyTimeframeConnections}>
            <input type="checkbox" id="net-display-only-timeframe-connections" class="net-switch-input" bind:checked={displayOnlyTimeframeConnections} aria-label="Display only connections within the selected year range" />
            <span class="net-switch-track"><span class="net-switch-thumb"></span></span>
          </span>
          <span class="net-switch-label net-panel-row-label">Display only timeframe related connections</span>
        </label>
      </div>

            </div>
          {/if}
        </aside>

        <div class="net-chart-area" bind:this={chartAreaEl}>

  <div class="net-chart-controls net-chart-controls-left">
    {#if !isFullscreen}
      <button
        type="button"
        class="net-btn net-nav-menu-btn"
        onclick={() => navMenuOpen.set(true)}
        title="Open menu"
        aria-label="Open menu"
        aria-expanded={$navMenuOpen}
      >
        <span class="net-nav-menu-btn-icon icon-menu" aria-hidden="true"></span>
      </button>
    {/if}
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
        aria-haspopup="listbox"
        aria-label="Filter by constructor">
        <svg class="net-manufacturer-dropdown-icon" xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 6h16"/><path d="M4 12h16"/><path d="M4 18h16"/></svg>
        <span class="net-btn-text">
          {#if selectedManufacturerIds.length === 0}
            Constructors
          {:else if selectedManufacturerIds.length === 1}
            {constructors.find(c => c.id === selectedManufacturerIds[0])?.name ?? '1 selected'}
          {:else}
            {selectedManufacturerIds.length} constructors
          {/if}
        </span>
        <svg class="net-manufacturer-dropdown-chevron" xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 9l6 6 6-6"/></svg>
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
                  fill="rgba(96,128,144,0.6)"
                  stroke="#2a0c62"
                  stroke-width="2"
                />
                <polygon
                  points="40,25 53,32.5 53,47.5 40,55 27,47.5 27,32.5"
                  fill="#608090"
                  stroke="#2a0c62"
                  stroke-width="1.5"
                />
                <text x="40" y="40" text-anchor="middle" dominant-baseline="central" fill="#ffffff" font-size="11" font-family="var(--font-mono), monospace">5</text>
              </svg>
              <ul class="net-legend-constructor-list">
                <li><strong>Outer hex</strong> — total races for this constructor</li>
                <li><strong>Inner hex</strong> — total wins</li>
                <li><strong>Number</strong> — constructor championships won</li>
                <li><strong>Color</strong> — brand / constructor</li>
              </ul>
            </div>
            <div class="net-legend-row">
              <svg class="net-legend-preview" width="32" height="32" viewBox="0 0 32 32">
                <circle cx="16" cy="16" r="8" fill="rgba(10,10,10,0.9)" stroke="rgba(255,255,255,0.45)" stroke-width="1"/>
                <circle cx="16" cy="16" r="10" fill="none" stroke="#ffcc00" stroke-width="1.5"/>
                <text x="16" y="16" text-anchor="middle" dominant-baseline="central" fill="rgba(255,255,255,0.95)" font-size="8" font-family="var(--font-mono), monospace">1</text>
              </svg>
              <div class="net-legend-text">
                <span class="net-legend-label">Champion (gold ring)</span>
                <span class="net-legend-desc">World champion rider; number = total riders’ titles</span>
              </div>
            </div>
            <div class="net-legend-row">
              <svg class="net-legend-preview" width="32" height="32" viewBox="0 0 32 32">
                <circle cx="16" cy="16" r="8" fill="rgba(10,10,10,0.9)" stroke="rgba(255,255,255,0.55)" stroke-width="1"/>
              </svg>
              <div class="net-legend-text">
                <span class="net-legend-label">Other riders</span>
                <span class="net-legend-desc">Raced in the class but did not win a championship</span>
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
  <NetworkRidersPanel
    open={!!panelConstructor}
    constructor={panelConstructor}
    profile={panelProfile}
    riders={panelRiders}
    sortTab={ridersPanelTab}
    onClose={closeRidersPanel}
    onSortTabChange={(tab) => (ridersPanelTab = tab)}
  />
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
    font-size: 0.72rem;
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
    font-size: 0.65rem;
    color: var(--text2);
    font-weight: 500;
  }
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

  .net-panel-section-sub {
    padding-top: 0.5rem;
    margin-top: 0.2rem;
    border-top: 1px solid var(--border);
  }

  .net-panel-section-title {
    font-size: 0.65rem;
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
    font-size: 0.72rem;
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
    font-size: 0.7rem;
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
  .net-panel-row .net-search {
    min-width: 9rem;
    flex: 1;
    max-width: 100%;
  }
  .net-panel-row-reset {
    flex-direction: column;
    align-items: stretch;
    gap: 0.35rem;
  }
  .net-btn.net-btn-reset-filters {
    display: block;
  }
  .net-btn-reset-filters {
    font-size: 0.7rem;
    padding: 0.3rem 0.5rem;
    background: var(--panel);
    border: 1px solid var(--border2);
    color: var(--text2);
    width: 100%;
    text-align: center;
  }
  .net-btn-reset-filters:hover:not(:disabled) {
    border-color: color-mix(in srgb, var(--cyan) 70%, transparent);
    color: var(--cyan);
  }
  .net-btn-reset-filters:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
  @keyframes reset-filters-border-pulse {
    0%, 100% { border-color: var(--border2); }
    50% { border-color: color-mix(in srgb, var(--cyan) 80%, transparent); }
  }
  .net-btn-reset-filters-pulse {
    animation: reset-filters-border-pulse 1.5s ease-in-out infinite;
  }

  .net-panel-type-filter {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    margin-bottom: 0.4rem;
  }

  .net-manufacturer-clear {
    font-size: 0.75rem;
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
    font-size: 0.7rem;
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
    font-size: 0.7rem;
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
    font-size: 0.75rem;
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
    font-size: 0.7rem;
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

  .net-switch-label {
    text-align: left;
  }
  .net-panel-row-wide .net-switch-label {
    font-size: 0.65rem;
    color: var(--muted2);
    letter-spacing: 0.02em;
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
    font-size: 0.6rem;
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
    font-size: 0.8rem;
    font-weight: 600;
    letter-spacing: 0.02em;
    color: var(--text);
  }

  .net-legend-modal-subtitle {
    margin: 0;
    font-size: 0.65rem;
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
    font-size: 0.7rem;
  }

  .net-legend-section {
    margin-bottom: 1rem;
  }

  .net-legend-section:last-child {
    margin-bottom: 0;
  }

  .net-legend-section-title {
    margin: 0 0 0.5rem 0;
    font-size: 0.7rem;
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
    font-size: 0.65rem;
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
    font-size: 0.7rem;
    color: var(--text2);
  }

  .net-legend-desc {
    font-size: 0.7rem;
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
    font-size: 0.6rem;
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

  .net-nav-menu-btn .net-nav-menu-btn-icon {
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
  .net-nav-menu-btn .net-nav-menu-btn-icon.icon-menu {
    -webkit-mask-image: url("https://cdn.jsdelivr.net/npm/@tabler/icons@3.31.0/icons/outline/menu.svg");
    mask-image: url("https://cdn.jsdelivr.net/npm/@tabler/icons@3.31.0/icons/outline/menu.svg");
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
    font-size: 0.6rem;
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
  .net-btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

</style>

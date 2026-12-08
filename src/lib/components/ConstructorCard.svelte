<script>
  /**
   * Card for the selected constructor, docked with the story cards: its record in the seasons in
   * view, its leading riders, and the way into its full profile. Selecting a constructor on the
   * graph (a click) opens it, as a rider's click opens their career path.
   */
  import { explorerFocus, explorerConstructor, yearMin, yearMax } from '../stores/ui.js'
  import { constructors, MIN_YEAR, CURRENT_YEAR } from '../../data/index.js'
  import { brandColorById } from '../../data/constructorColors.js'
  import { constructorRecord, formatYears } from '../../data/careerIndex.js'

  let { onOpenProfile = () => {} } = $props()

  const COUNTRY = { UK: 'Great Britain', ITA: 'Italy', GER: 'Germany', JPN: 'Japan', AUT: 'Austria', SWE: 'Sweden', USA: 'USA', ESP: 'Spain', FRA: 'France' }

  const id = $derived(typeof $explorerFocus === 'string' && !$explorerFocus.startsWith('r_') ? $explorerFocus : null)
  const con = $derived(id ? constructors.find((c) => c.id === id) : null)
  const from = $derived($yearMin ?? MIN_YEAR)
  const to = $derived($yearMax ?? CURRENT_YEAR)
  const rec = $derived(con ? constructorRecord(con.id, { from, to }) : null)
  const color = $derived(con ? brandColorById(con.id) ?? con.color : null)
  const full = $derived(rec ? rec.scope.years.length === rec.career.years.length : false)
  const riders = $derived(rec ? rec.scope.riders.slice(0, 3) : [])
  const profileOpen = $derived(!!id && $explorerConstructor === id)
</script>

<!-- While the full profile is open (the card, expanded), the card steps aside for the graph. -->
{#if con && rec && !profileOpen}
  <aside class="con-card" aria-labelledby="con-card-name" style:--brand={color}>
    <div class="con-card-head">
      <span class="con-card-kind">Constructor</span>
      <button type="button" class="con-card-close" aria-label="Clear constructor" onclick={() => explorerFocus.set(null)}>×</button>
    </div>
    <p id="con-card-name" class="con-card-name"><i class="swatch" aria-hidden="true"></i>{con.name}</p>
    <p class="con-card-meta">
      {COUNTRY[con.country] ?? con.country ?? ''}{con.country ? ' · ' : ''}{formatYears(rec.career.years, { maxSegments: 2, overflow: 'span' })}
    </p>
    {#if rec.scope.years.length}
      <p class="con-card-scope">{full ? 'All seasons' : `In view, ${from === to ? from : `${from}–${to}`}`}</p>
      <dl class="con-card-stats">
        <div class:gold={rec.scope.titleYears.length > 0}><dt>Titles</dt><dd>{rec.scope.titleYears.length}</dd></div>
        <div><dt>Wins</dt><dd>{rec.scope.wins}</dd></div>
        <div><dt>Races</dt><dd>{rec.scope.races}</dd></div>
        <div><dt>Riders</dt><dd>{rec.scope.riders.length}</dd></div>
      </dl>
      {#if riders.some((r) => r.wins > 0)}
        <p class="con-card-label con-card-riders-label">Leading riders</p>
        <ul class="con-card-riders">
          {#each riders.filter((r) => r.wins > 0) as r (r.id)}
            <li>
              <span class="rider">{r.name}{#if r.titleYears.length}<span class="star" title="Riders' titles"> ★</span>{/if}</span>
              <span class="wins">{r.wins} win{r.wins === 1 ? '' : 's'}</span>
            </li>
          {/each}
        </ul>
      {/if}
    {:else}
      <p class="con-card-scope">No seasons in this range.</p>
    {/if}
    <button
      type="button"
      class="con-card-profile"
      class:open={profileOpen}
      aria-expanded={profileOpen}
      onclick={() => (profileOpen ? explorerConstructor.set(null) : onOpenProfile(con.id, con.name))}
    >
      {profileOpen ? 'Close profile' : 'Full profile'}<span aria-hidden="true">{profileOpen ? ' ×' : ' →'}</span>
    </button>
  </aside>
{/if}

<style>
  .con-card {
    padding: 0.7rem 0.9rem 0.8rem;
    background: rgba(10, 10, 12, 0.92);
    border: 1px solid var(--border);
    border-left: 2px solid var(--brand, var(--text));
    font-family: var(--font-mono);
    color: var(--text);
  }
  .con-card-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }
  .con-card-kind,
  .con-card-scope,
  .con-card-label {
    font-size: 0.75rem;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--muted);
  }
  .con-card-close {
    background: none;
    border: none;
    color: var(--muted2);
    font: inherit;
    font-size: 1rem;
    line-height: 1;
    padding: 0 0.15rem;
    cursor: pointer;
  }
  .con-card-close:hover,
  .con-card-close:focus-visible {
    color: var(--accent);
  }
  .con-card-name {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    margin: 0.35rem 0 0;
    font-size: 0.9rem;
    font-weight: 700;
  }
  .swatch {
    width: 0.7rem;
    height: 0.7rem;
    border-radius: 1px;
    background: var(--brand, var(--muted));
  }
  .con-card-meta {
    margin: 0.2rem 0 0;
    font-size: 0.75rem;
    color: var(--muted2);
  }
  .con-card-scope {
    margin: 0.65rem 0 0;
  }
  .con-card-stats {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.3rem;
    margin: 0.35rem 0 0;
  }
  .con-card-stats div {
    padding: 0.3rem 0.4rem;
    background: rgba(255, 255, 255, 0.05);
    border-radius: 3px;
  }
  .con-card-stats dt {
    font-size: 0.7rem;
    color: var(--muted);
  }
  .con-card-stats dd {
    margin: 0.05rem 0 0;
    font-size: 1rem;
    font-weight: 650;
  }
  .con-card-stats .gold dd {
    color: #ffcc00;
  }
  .con-card-riders-label {
    margin: 0.65rem 0 0;
  }
  .con-card-riders {
    list-style: none;
    margin: 0.25rem 0 0;
    padding: 0;
    font-size: 0.75rem;
    line-height: 1.6;
  }
  .con-card-riders li {
    display: flex;
    justify-content: space-between;
    gap: 0.6rem;
  }
  .rider {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .wins {
    flex-shrink: 0;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .star {
    color: #ffcc00;
  }
  .con-card-profile {
    display: block;
    width: 100%;
    margin-top: 0.7rem;
    min-height: 32px;
    padding: 0.35rem 0.6rem;
    border: 1px solid var(--brand, var(--border));
    background: transparent;
    color: var(--text);
    font: inherit;
    font-size: 0.75rem;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    text-align: left;
    cursor: pointer;
    transition: background 0.15s ease, color 0.15s ease;
  }
  .con-card-profile:hover,
  .con-card-profile:focus-visible,
  .con-card-profile.open {
    background: rgba(255, 255, 255, 0.08);
  }
</style>

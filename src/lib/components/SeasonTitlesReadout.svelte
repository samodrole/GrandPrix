<script>
  /**
   * The champion's-bike question's card: who won what in the seasons in view. One season names
   * both champions, in the colours of the timeline's two rows; a longer range counts its splits.
   */
  import { yearMin, yearMax } from '../stores/ui.js'
  import { MIN_YEAR, CURRENT_YEAR } from '../../data/index.js'
  import { championSeasons, championSeasonByYear } from '../../data/championSeasons.js'

  const from = $derived($yearMin ?? MIN_YEAR)
  const to = $derived($yearMax ?? CURRENT_YEAR)
  const season = $derived(from === to ? championSeasonByYear.get(from) : null)
  const inRange = $derived(championSeasons.filter((s) => s.year >= from && s.year <= to))
  const splits = $derived(inRange.filter((s) => s.split))
</script>

<div class="readout" aria-live="polite">
  {#if season}
    <p class="readout-head">
      {season.year}
      <span class="readout-verdict" class:split={season.split}>
        {season.split ? 'Titles split' : season.rider ? 'Same bike won both' : ''}
      </span>
    </p>
    {#if season.rider}
      <p class="readout-row">
        <span class="readout-mark star" aria-hidden="true">★</span>
        <span class="readout-label">Riders' champion</span>
        <span class="readout-value">
          {season.rider.name} <span class="readout-on">on a</span>
          <span class="nowrap"><i class="swatch" style:background={season.rider.color} aria-hidden="true"></i>{season.rider.constructorName}</span>
        </span>
      </p>
    {/if}
    <p class="readout-row">
      <span class="readout-mark title" aria-hidden="true">●</span>
      <span class="readout-label">Constructors' title</span>
      <span class="readout-value"><span class="nowrap"><i class="swatch" style:background={season.color} aria-hidden="true"></i>{season.name}</span></span>
    </p>
  {:else}
    <p class="readout-head">
      {from}–{to}
      <span class="readout-verdict" class:split={splits.length > 0}>
        {splits.length} of {inRange.length} seasons split
      </span>
    </p>
    <p class="readout-hint">Pick a season below, or click one on the timeline, to see who won what.</p>
  {/if}
</div>

<style>
  .readout {
    margin: 0.6rem 0 0;
    padding: 0.5rem 0.6rem;
    border: 1px solid var(--border);
    background: rgba(255, 255, 255, 0.03);
    font-family: var(--font-mono);
  }
  .readout p {
    margin: 0;
  }
  .readout-head {
    display: flex;
    align-items: baseline;
    gap: 0.6rem;
    font-size: 0.8rem;
    font-weight: 700;
    color: var(--text);
  }
  .readout-verdict {
    font-size: 0.7rem;
    font-weight: 400;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--muted);
  }
  .readout-verdict.split {
    color: var(--accent);
  }
  /* Mark and label on one line, the value under the label. */
  .readout-row {
    display: grid;
    grid-template-columns: 0.9rem 1fr;
    align-items: baseline;
    margin-top: 0.4rem !important;
    font-size: 0.75rem;
    line-height: 1.45;
  }
  .readout-value {
    grid-column: 2;
  }
  .readout-on {
    color: var(--muted);
  }
  .nowrap {
    white-space: nowrap;
  }
  .readout-mark.title {
    color: var(--muted2);
    font-size: 0.6rem;
  }
  .readout-label {
    color: var(--muted);
  }
  .readout-value {
    color: var(--text);
  }

  .readout-mark.star {
    color: #ffcc00;
  }
  .swatch {
    display: inline-block;
    width: 0.6rem;
    height: 0.6rem;
    margin-right: 0.3rem;
    border-radius: 1px;
    vertical-align: -0.02rem;
  }
  .readout-hint {
    margin-top: 0.3rem !important;
    font-size: 0.75rem;
    line-height: 1.5;
    color: var(--muted2);
  }
</style>

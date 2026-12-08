import { CURRENT_YEAR } from './index.js'

/**
 * The story's chapters and the seasons each one covers. Section ids match the
 * <section id> elements in TorchPassesStory.svelte.
 */
export const STORY_CHAPTERS = [
  { id: 'story-1', numeral: 'I', title: 'The Founding Wars', from: 1949, to: 1957 },
  { id: 'story-2', numeral: 'II', title: 'The Long Reign', from: 1958, to: 1973 },
  { id: 'story-3', numeral: 'III', title: 'The Japanese Century', from: 1974, to: 2001 },
  { id: 'story-4', numeral: 'IV', title: 'The New Game', from: 2002, to: CURRENT_YEAR },
]

/** Turning points the chapters hinge on, labelled on the explorer's timeline. */
/** edge: the season the marker line sits before (the timeline draws one cell per season). */
export const CHAPTER_MARKERS = [
  { year: 1957, edge: 1958, label: 'Italian exit', title: 'End of 1957: Gilera, Moto Guzzi and Mondial withdraw (Chapter I ends)' },
  { year: 1974, edge: 1974, label: 'Two-strokes', title: '1974: the two-stroke Japanese era begins (Chapter III)' },
  { year: 2002, edge: 2002, label: 'MotoGP', title: '2002: the premier class becomes MotoGP, open to 990cc four-strokes (Chapter IV)' },
]

/**
 * What each chapter asks the reader to look at in the network: the constructors (and a few
 * riders) its story is about, with a short note for each. Notes that state counts are computed
 * from the dataset (see chapterPresets in explorerPresets.js); these are the narrative parts.
 */
export const CHAPTER_STORY = {
  'story-1': {
    summary: 'Four makers traded the first titles. Norton won the last British one in 1951; from 1952 Gilera and MV Agusta won them all, until Gilera and Moto Guzzi withdrew at the end of 1957.',
    focus: [
      { id: 'ajs', note: 'first constructors’ champion' },
      { id: 'norton', note: 'the last British titles' },
      { id: 'gilera', note: 'withdrew after 1957' },
      { id: 'moto-guzzi', note: 'withdrew after 1957' },
      { id: 'mv', note: 'stayed' },
    ],
  },
  'story-2': {
    summary: 'MV Agusta was left almost alone. Honda fought it in 1966 and 1967, took the 1966 title, then withdrew. Agostini and MV were, for eight years, the same thing.',
    focus: [
      { id: 'mv', note: 'the long reign' },
      { id: 'honda', note: 'withdrew after 1967' },
      { id: 'r_giacomo_agostini', note: '7 riders’ titles, 1966–72' },
    ],
  },
  'story-3': {
    summary: 'Two-strokes and three Japanese factories. Riders moved between them, and the riders’ title changed make sixteen times in twenty-eight seasons. No European maker won a constructors’ title.',
    focus: [
      { id: 'yamaha', note: 'first two-stroke champion' },
      { id: 'suzuki', note: 'seven straight, 1976–82' },
      { id: 'honda', note: 'the NSR500 years' },
    ],
  },
  'story-4': {
    summary: 'Four-strokes reopened the championship. Ducati broke through in 2007 and dominated from 2020; Aprilia ended that run in 2026. Honda and Yamaha, who defined fifty years, are no longer the fastest.',
    focus: [
      { id: 'honda', note: 'last title 2019' },
      { id: 'yamaha', note: 'last title 2015' },
      { id: 'ducati', note: 'first title 2007' },
      { id: 'aprilia', note: 'first title 2026' },
      { id: 'r_marc_marquez', note: 'Honda → Ducati, 2024' },
    ],
  },
}

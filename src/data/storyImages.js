/**
 * Story section background images. Used for parallax backgrounds.
 * Paths relative to this file; Vite resolves them at build time.
 */

const base = (/** @param {string} p */ p) => new URL(p, import.meta.url).href

export const story1Images = [
  base('story 1/story1-1.webp'),
  base('story 1/story1-2.webp'),
  base('story 1/story1-3.webp'),
  base('story 1/story1-4.webp'),
  base('story 1/story1-5.webp'),
  base('story 1/story1-6.webp'),
  base('story 1/story1-7.webp'),
]

export const story2Images = [
  base('story 2/story2-1.webp'),
  base('story 2/story2-2.webp'),
  base('story 2/story2-3.webp'),
  base('story 2/story2-4.webp'),
  base('story 2/story2-5.webp'),
  base('story 2/story2-6.webp'),
]

export const story3Images = [
  base('story 3/story3-1.webp'),
  base('story 3/story3-2.webp'),
  base('story 3/story3-3.webp'),
  base('story 3/story3-4.webp'),
  base('story 3/story3-5.webp'),
  base('story 3/story3-6.webp'),
  base('story 3/story3-7.webp'),
  base('story 3/story3-8.webp'),
  base('story 3/story3-9.webp'),
  base('story 3/story3-10.webp'),
  base('story 3/story3-11.webp'),
  base('story 3/story3-12.webp'),
]

export const story4Images = [
  base('story 4/story4-1.webp'),
  base('story 4/story4-2.webp'),
  base('story 4/story4-3.webp'),
  base('story 4/story4-4.webp'),
  base('story 4/story4-5.webp'),
  base('story 4/story4-6.webp'),
  base('story 4/story4-7.webp'),
  base('story 4/story4-8.webp'),
  base('story 4/story4-9.webp'),
  base('story 4/story4-10.webp'),
  base('story 4/story4-11.webp'),
]

/** Pool for hero: random selection from story 1 and 2 only */
export const heroImagePool = [...story1Images, ...story2Images]

export const sectionImages = {
  hero: heroImagePool, // story 1 + 2 only
  story1: story1Images,
  story2: story2Images,
  story3: story3Images,
  story4: story4Images,
}

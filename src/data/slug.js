/**
 * Normalize constructor name to a URL-safe id (must match across constructors, network, winsTimeline).
 */
export function slug(name) {
  const n = (name || '').trim()
  if (n === 'MV Agusta') return 'mv'
  return n
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/^-+|-+$/g, '') || 'other'
}

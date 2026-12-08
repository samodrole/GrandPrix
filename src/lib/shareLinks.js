/**
 * Share links: each opens a network's own share box with the post filled in.
 * Used by the constructor profile and the story footer, so both offer the same networks.
 */

const enc = encodeURIComponent

/** The post as one line: text, link, then hashtags. */
export function sharePost({ text, url, tags = [] }) {
  const hashtags = tags.map((t) => `#${t}`).join(' ')
  return [text, url, hashtags].filter(Boolean).join(' ')
}

/**
 * @param {{ text: string, url: string, tags?: string[], title?: string }} share
 * @returns {{ id: string, label: string, href: string }[]}
 */
export function shareLinks({ text, url, tags = [], title = '' }) {
  const full = sharePost({ text, url, tags })
  const hashtags = tags.map((t) => `#${t}`).join(' ')
  return [
    { id: 'x', label: 'X', href: `https://x.com/intent/post?text=${enc(text)}&url=${enc(url)}&hashtags=${enc(tags.join(','))}` },
    { id: 'bluesky', label: 'Bluesky', href: `https://bsky.app/intent/compose?text=${enc(full)}` },
    { id: 'threads', label: 'Threads', href: `https://www.threads.net/intent/post?text=${enc(full)}` },
    { id: 'facebook', label: 'Facebook', href: `https://www.facebook.com/sharer/sharer.php?u=${enc(url)}` },
    { id: 'linkedin', label: 'LinkedIn', href: `https://www.linkedin.com/sharing/share-offsite/?url=${enc(url)}` },
    { id: 'reddit', label: 'Reddit', href: `https://www.reddit.com/submit?url=${enc(url)}&title=${enc(text)}` },
    { id: 'whatsapp', label: 'WhatsApp', href: `https://wa.me/?text=${enc(`${text} ${url}`)}` },
    { id: 'email', label: 'Email', href: `mailto:?subject=${enc(title || text)}&body=${enc(`${text}\n\n${url}${hashtags ? `\n\n${hashtags}` : ''}`)}` },
  ]
}

/** True where the browser offers its own share sheet (phones, mostly). */
export const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'

/**
 * Calls `fn` once, when `el` comes within `margin` of being on screen; returns a cleanup.
 * For charts far down the story: laying them out (and drawing them) at page load held up its
 * first second on slower machines. The story scrolls inside its own container, which clips what
 * lies below it, so that container is the root: a margin on the viewport would not reach past it.
 */
export function whenNear(el, fn, margin = '800px') {
  const scroller = el.closest('.story-scroll')
  const root = scroller && scroller.scrollHeight > scroller.clientHeight ? scroller : null
  const io = new IntersectionObserver(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return
      io.disconnect()
      fn()
    },
    { root, rootMargin: `${margin} 0px` }
  )
  io.observe(el)
  return () => io.disconnect()
}

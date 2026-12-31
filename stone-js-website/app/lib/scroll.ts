/**
 * Smooth-scrolls to an in-page anchor and updates the hash, bypassing any router interception of hash links.
 * The sticky-header offset is handled by the target's `scroll-margin-top`.
 */
export function scrollToId (event: { preventDefault: () => void }, id: string): void {
  event.preventDefault()
  const el = document.getElementById(id)
  if (el === null) return
  el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  history.pushState(null, '', `#${id}`)
}

import { RefObject, useEffect, useRef, useState } from 'react'

/** What a header needs to run its drawer: the state, and the three elements the behaviour reaches for. */
export interface DrawerControl {
  open: boolean
  show: () => void
  hide: () => void
  /** The button in the bar that opens the drawer; it gets the focus back when the drawer closes. */
  opener: RefObject<HTMLButtonElement | null>
  /** The button in the drawer that closes it; it gets the focus when the drawer opens. */
  closer: RefObject<HTMLButtonElement | null>
  /** The drawer itself. */
  panel: RefObject<HTMLElement | null>
}

/**
 * The behaviour of the menu drawer of a small screen, one for every header of the site.
 *
 * While it is open: the page behind does not scroll, the focus lives in the drawer and cycles inside it, Escape closes it, and so
 * does a window wide enough to show the menu in the bar. Closing gives the focus back to the button that opened it.
 *
 * @param breakpoint - The widest viewport, in px, at which the bar still shows the menu button instead of the menu.
 */
export function useDrawer (breakpoint: number): DrawerControl {
  const [open, setOpen] = useState(false)
  const opener = useRef<HTMLButtonElement>(null)
  const closer = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLElement>(null)

  useEffect(() => {
    if (!open) return
    const page = document.documentElement
    const wide = window.matchMedia(`(min-width: ${breakpoint + 1}px)`)
    const onWide = (event: MediaQueryListEvent): void => { if (event.matches) setOpen(false) }
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') { setOpen(false); return }
      if (event.key !== 'Tab' || panel.current === null) return
      const focusable = panel.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled])')
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
      if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
    }
    page.classList.add('nav-lock')
    closer.current?.focus()
    wide.addEventListener('change', onWide)
    document.addEventListener('keydown', onKey)
    return () => {
      page.classList.remove('nav-lock')
      wide.removeEventListener('change', onWide)
      document.removeEventListener('keydown', onKey)
      opener.current?.focus()
    }
  }, [open, breakpoint])

  return { open, show: () => { setOpen(true) }, hide: () => { setOpen(false) }, opener, closer, panel }
}

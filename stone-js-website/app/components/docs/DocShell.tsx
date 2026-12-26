import { JSX, ReactNode, useEffect, useState } from 'react'
import { MenuIcon, MoreIcon } from '../icons/Icons'
import { useDrawer } from '../layout/useDrawer'
import { DrawerButton } from '../layout/NavDrawer'

export interface DocShellProps {
  /** The page path: the drawer and the overflow menu close when it changes. */
  path: string
  announcement: ReactNode
  /** The brand link, as the bar draws it. */
  brand: ReactNode
  /** The same link at the head of the drawer (a mark drawn twice in a page needs its own gradient id). */
  drawerBrand: ReactNode
  crumb: string
  search: ReactNode
  /** The tools of the bar (paradigm, theme, source) and the same tools in the overflow menu on small screens. */
  tools: ReactNode
  menu: ReactNode
  breadcrumbs: ReactNode
  /** Receives a function that closes the drawer, to call when a sidebar link is followed. */
  sidebar: (closeDrawer: () => void) => ReactNode
  toc: ReactNode
  footer: ReactNode
  labels: { menu: string, close: string, more: string }
  children: ReactNode
}

/** The widest viewport, in px, at which the bar holds the menu button and the sidebar is a drawer. Keep it equal to the stylesheet's breakpoint (14.13). */
const SMALL = 860

/**
 * The frame of the documentation: bar, sidebar, article, table of contents and footer. On a small screen the sidebar is the site's
 * drawer (`useDrawer`, the same as the landing's): it covers the screen from top to bottom, over the bar, with the name and a close
 * button on top. The frame keeps the two bits of interface state it needs (the drawer, the overflow menu); everything it shows
 * arrives as props.
 */
export function DocShell ({ path, announcement, brand, drawerBrand, crumb, search, tools, menu, breadcrumbs, sidebar, toc, footer, labels, children }: DocShellProps): JSX.Element {
  const drawer = useDrawer(SMALL)
  const [more, setMore] = useState(false)

  useEffect(() => {
    drawer.hide()
    setMore(false)
  }, [path])

  // Dismiss the overflow menu on any click outside it.
  useEffect(() => {
    if (!more) return
    const onDoc = (e: Event): void => {
      if ((e.target as Element)?.closest?.('.dh-more') === null) setMore(false)
    }
    document.addEventListener('click', onDoc)
    return () => document.removeEventListener('click', onDoc)
  }, [more])

  return (
    <div className='docs-root'>
      {announcement}
      <header className='docs-header'>
        <div className='dh-inner'>
          <DrawerButton control={drawer} label={labels.menu} className='menu-btn' />
          {brand}
          <span className='dh-crumb'>{crumb}</span>
          <div className='spacer' />
          {search}
          <div className='dh-tools'>{tools}</div>
          <div className='dh-more'>
            <button className='icon-btn' aria-label={labels.more} aria-haspopup='true' aria-expanded={more} onClick={() => setMore((v) => !v)}>
              <MoreIcon />
            </button>
            {more && <div className='dh-menu' role='menu'>{menu}</div>}
          </div>
        </div>
      </header>

      <div className='nav-scrim' data-open={drawer.open ? '' : undefined} onClick={drawer.hide} aria-hidden='true' />

      <div className='docs-grid'>
        <aside
          ref={drawer.panel}
          id='nav-drawer'
          className='docs-aside'
          data-open={drawer.open ? '' : undefined}
          role={drawer.open ? 'dialog' : undefined}
          aria-modal={drawer.open ? 'true' : undefined}
          aria-label={labels.menu}
        >
          <div className='nav-drawer-head'>
            {drawerBrand}
            <button ref={drawer.closer} type='button' className='icon-btn nav-close' aria-label={labels.close} onClick={drawer.hide}>
              <MenuIcon open />
            </button>
          </div>
          {sidebar(drawer.hide)}
        </aside>
        <main className='docs-main'>
          <article className='doc-article'>
            {breadcrumbs}
            {children}
          </article>
          {footer}
        </main>
        <aside className='docs-toc'>{toc}</aside>
      </div>
    </div>
  )
}

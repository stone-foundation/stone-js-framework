import { JSX, ReactNode, useEffect, useState } from 'react'
import { MenuIcon, MoreIcon } from '../icons/Icons'

export interface DocShellProps {
  /** The page path: the drawer and the overflow menu close when it changes. */
  path: string
  announcement: ReactNode
  /** The brand link and the section name after it. */
  brand: ReactNode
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
  labels: { menu: string, more: string }
  children: ReactNode
}

/**
 * The frame of the documentation: bar, drawer sidebar, article, table of contents and footer. It keeps the two bits of
 * interface state of the frame (the mobile drawer, the overflow menu); everything it shows arrives as props.
 */
export function DocShell ({ path, announcement, brand, crumb, search, tools, menu, breadcrumbs, sidebar, toc, footer, labels, children }: DocShellProps): JSX.Element {
  const [drawer, setDrawer] = useState(false)
  const [more, setMore] = useState(false)

  useEffect(() => {
    setDrawer(false)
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
    <div className={`docs-root ${drawer ? 'drawer-open' : ''}`}>
      {announcement}
      <header className='docs-header'>
        <div className='dh-inner'>
          <button className='icon-btn menu-btn' aria-label={labels.menu} aria-expanded={drawer} onClick={() => setDrawer((v) => !v)}>
            <MenuIcon />
          </button>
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

      <div className='drawer-scrim' onClick={() => setDrawer(false)} aria-hidden='true' />

      <div className='docs-grid'>
        <aside className='docs-aside'>{sidebar(() => setDrawer(false))}</aside>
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

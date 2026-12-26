import { JSX } from 'react'
import { DrawerButton, NavDrawer } from '../layout/NavDrawer'
import { useDrawer } from '../layout/useDrawer'
import { PortalMark } from './PortalMark'
import { Wordmark } from './Wordmark'
import { Button } from './Button'

export interface NavLinkSpec {
  label: string
  href: string
}

export interface LandingHeaderProps {
  /** The site's name, drawn next to the mark. */
  brand: string
  /** The accessible name of the link back to the top. */
  homeLabel: string
  /** The accessible name of the navigation. */
  navLabel: string
  /** The accessible name of the button that opens the menu on a small screen. */
  menuLabel: string
  /** The accessible name of the button that closes it. */
  closeLabel: string
  links: readonly NavLinkSpec[]
  /** The quiet link (the source). */
  secondary: NavLinkSpec
  /** The main action. */
  action: NavLinkSpec
  /** Whether the header is pinned to the top of the viewport (it then draws its lower edge). */
  stuck?: boolean
}

/** The widest viewport, in px, at which the bar holds the menu button instead of the menu. Keep it equal to the stylesheet's breakpoint. */
const SMALL = 900

/**
 * The landing's own header: the mark and the name, the main sections, and the way in. It is sticky: the page's stylesheet pins it
 * (`.hd`), as a direct child of the page, so it follows the visitor from the first screen to the last.
 *
 * On a wide screen the menu is a row in the bar. On a small one the bar holds the menu button, the name and the main action, in the
 * order the other headers of the site have them, and the menu is the site's drawer (see `NavDrawer`).
 */
export function LandingHeader ({ brand, homeLabel, navLabel, menuLabel, closeLabel, links, secondary, action, stuck = false }: LandingHeaderProps): JSX.Element {
  const drawer = useDrawer(SMALL)
  const mark = (size: number, font: number): JSX.Element => (
    <>
      <PortalMark size={size} />
      {' '}
      <span className='d' style={{ fontSize: `${font}px`, fontWeight: '600', letterSpacing: '.03em' }}>
        <Wordmark name={brand} />
      </span>
    </>
  )

  return (
    <>
      <header className='hd' data-stuck={stuck ? '' : undefined}>
        <div className='hd-row' style={{ maxWidth: '1200px', margin: '0 auto', padding: '0 var(--gx)', minHeight: '84px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '16px 32px', flexWrap: 'wrap' }}>
          <DrawerButton control={drawer} label={menuLabel} className='hd-burger' />
          <a className='hd-brand' href='#top' aria-label={homeLabel} style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>{mark(36, 22)}</a>
          <nav className='hd-nav' aria-label={navLabel} style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 32px', fontSize: '15px', color: 'var(--gres)' }}>
            {links.map((link) => <a key={link.href} href={link.href}>{link.label}</a>)}
          </nav>
          <div className='hd-end' style={{ display: 'flex', alignItems: 'center', gap: '12px', fontSize: '14px', color: 'var(--gres)' }}>
            <a className='hd-gh' href={secondary.href}>{secondary.label}</a>
            {' '}
            <Button href={action.href} variant='primary' style={{ minHeight: '40px', padding: '6px 20px', fontSize: '14px' }}>{action.label}</Button>
          </div>
        </div>
      </header>
      <NavDrawer
        control={drawer}
        brand={mark(32, 20)}
        homeHref='#top'
        homeLabel={homeLabel}
        menuLabel={menuLabel}
        closeLabel={closeLabel}
        navLabel={navLabel}
        links={links.map((link) => ({ id: link.href, label: link.label, href: link.href }))}
      >
        <a className='lp-btn gho' href={secondary.href}>{secondary.label}</a>
        <Button href={action.href} variant='primary'>{action.label}</Button>
      </NavDrawer>
    </>
  )
}

import { ElementType, JSX, ReactNode } from 'react'
import { MoonIcon } from '../icons/Icons'
import { DrawerButton, NavDrawer } from './NavDrawer'
import { useDrawer } from './useDrawer'

export interface SiteHeaderLink {
  id: string
  label: string
  href: string
  /** Leaves the site: opens in a new tab and is never routed. */
  external?: boolean
}

export interface SiteHeaderAction {
  id: string
  href: string
  /** The accessible name. */
  label: string
  /** The tooltip. */
  title: string
  icon: ReactNode
}

export interface SiteHeaderProps {
  brand: ReactNode
  /** The same brand for the head of the drawer, when it must not share an id with the one in the bar (a gradient). */
  drawerBrand?: ReactNode
  homeLabel: string
  links: SiteHeaderLink[]
  version?: string
  /** The icon links on the right (community, source). */
  actions: SiteHeaderAction[]
  /** The accessible name of the button that opens the menu on a small screen, and of the drawer. */
  menuLabel: string
  /** The accessible name of the button that closes the drawer. */
  closeLabel: string
  /** The accessible name of the navigation. */
  navLabel: string
  themeLabel: string
  onToggleTheme: () => void
  /** How an internal link is drawn: the router's link, in a view. A plain anchor by default. */
  link?: ElementType<{ to: string, children?: ReactNode, onClick?: () => void }>
}

/** The widest viewport, in px, at which the bar holds the menu button instead of the links. Keep it equal to the stylesheet's breakpoint. */
const SMALL = 820

/**
 * The site header: brand, primary navigation, version, theme toggle and icon links. On a small screen the bar starts with the
 * menu button, on the left of the brand like every header of the site, and the links move into the drawer (see `NavDrawer`).
 */
export function SiteHeader ({ brand, drawerBrand, homeLabel, links, version, actions, menuLabel, closeLabel, navLabel, themeLabel, onToggleTheme, link: Link }: SiteHeaderProps): JSX.Element {
  const drawer = useDrawer(SMALL)

  const render = (l: SiteHeaderLink): JSX.Element => {
    if (l.external === true) return <a key={l.id} href={l.href} target='_blank' rel='noopener noreferrer'>{l.label}</a>
    return Link !== undefined ? <Link key={l.id} to={l.href}>{l.label}</Link> : <a key={l.id} href={l.href}>{l.label}</a>
  }

  return (
    <>
      <header className='site-header'>
        <div className='wrap'>
          <nav>
            <DrawerButton control={drawer} label={menuLabel} className='menu-btn' />
            <a className='brand' href='/' aria-label={homeLabel}>{brand}</a>
            <div className='links'>{links.map(render)}</div>
            <div className='spacer' />
            {version !== undefined && <span className='ver'>v{version}</span>}
            <button className='icon-btn' onClick={onToggleTheme} aria-label={themeLabel} title={themeLabel}><MoonIcon /></button>
            {actions.map((a) => (
              <a key={a.id} className='icon-btn' href={a.href} target='_blank' rel='noopener noreferrer' aria-label={a.label} title={a.title}>{a.icon}</a>
            ))}
          </nav>
        </div>
      </header>
      <NavDrawer
        control={drawer}
        brand={drawerBrand ?? brand}
        homeHref='/'
        homeLabel={homeLabel}
        menuLabel={menuLabel}
        closeLabel={closeLabel}
        navLabel={navLabel}
        links={links}
        link={Link}
      >
        {version !== undefined && <span className='ver'>v{version}</span>}
      </NavDrawer>
    </>
  )
}

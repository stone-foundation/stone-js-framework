import { ElementType, JSX, MouseEvent, ReactNode } from 'react'
import { MenuIcon } from '../icons/Icons'
import { DrawerControl } from './useDrawer'

export interface NavDrawerLink {
  id: string
  label: string
  href: string
  /** Leaves the site: opens in a new tab and is never routed. */
  external?: boolean
}

export interface DrawerButtonProps {
  control: DrawerControl
  /** The accessible name. */
  label: string
  className?: string
}

/**
 * The button of the bar that opens the drawer. It is the first thing of every header on a small screen, on the left of the name:
 * the same place on the landing, the site pages and the docs.
 */
export function DrawerButton ({ control, label, className = '' }: DrawerButtonProps): JSX.Element {
  return (
    <button ref={control.opener} type='button' className={`icon-btn nav-burger ${className}`.trim()} aria-label={label} aria-expanded={control.open} aria-controls='nav-drawer' onClick={control.show}>
      <MenuIcon />
    </button>
  )
}

export interface NavDrawerProps {
  control: DrawerControl
  /** The mark and the name, as they are drawn in the bar. */
  brand: ReactNode
  /** Where the name leads. */
  homeHref: string
  homeLabel: string
  /** The accessible name of the drawer. */
  menuLabel: string
  closeLabel: string
  /** The accessible name of the navigation inside it. */
  navLabel: string
  links: readonly NavDrawerLink[]
  /** How an internal link is drawn: the router's link, in a view. A plain anchor by default. */
  link?: ElementType<{ to: string, children?: ReactNode, onClick?: () => void }>
  /** The foot of the drawer: the actions that belong to the page. */
  children?: ReactNode
}

/**
 * The menu of a small screen: a drawer that slides in from the left over a scrim, with the name and a close button on top, the
 * links, and the actions of the page at the foot. It is a sibling of the header, never a child: a pinned header is a glass
 * (a backdrop filter), which would make it the frame of everything fixed inside it. The stylesheet hides it until it is open.
 */
export function NavDrawer ({ control, brand, homeHref, homeLabel, menuLabel, closeLabel, navLabel, links, link: Link, children }: NavDrawerProps): JSX.Element {
  const render = (l: NavDrawerLink): JSX.Element => {
    if (l.external === true) return <a key={l.id} href={l.href} target='_blank' rel='noopener noreferrer'>{l.label}</a>
    return Link !== undefined ? <Link key={l.id} to={l.href}>{l.label}</Link> : <a key={l.id} href={l.href}>{l.label}</a>
  }
  // Following a link of the drawer closes it, whether it goes to another page or to an anchor of this one.
  const onNavigate = (event: MouseEvent<HTMLElement>): void => {
    if ((event.target as HTMLElement).closest('a') !== null) control.hide()
  }

  return (
    <>
      <div className='nav-scrim' data-open={control.open ? '' : undefined} onClick={control.hide} aria-hidden='true' />
      <aside ref={control.panel} id='nav-drawer' className='nav-drawer' data-open={control.open ? '' : undefined} role='dialog' aria-modal='true' aria-label={menuLabel}>
        <div className='nav-drawer-head'>
          <a className='brand' href={homeHref} aria-label={homeLabel} onClick={control.hide}>{brand}</a>
          <button ref={control.closer} type='button' className='icon-btn nav-close' aria-label={closeLabel} onClick={control.hide}>
            <MenuIcon open />
          </button>
        </div>
        <nav className='nav-drawer-nav' aria-label={navLabel} onClick={onNavigate}>{links.map(render)}</nav>
        {children !== undefined && <div className='nav-drawer-foot' onClick={onNavigate}>{children}</div>}
      </aside>
    </>
  )
}

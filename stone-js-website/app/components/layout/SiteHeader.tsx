import { ElementType, JSX, ReactNode, useState } from 'react'
import { MenuIcon, MoonIcon } from '../icons/Icons'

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
  homeLabel: string
  links: SiteHeaderLink[]
  version?: string
  /** The icon links on the right (community, source). */
  actions: SiteHeaderAction[]
  menuLabel: string
  themeLabel: string
  onToggleTheme: () => void
  /** How an internal link is drawn: the router's link, in a view. A plain anchor by default. */
  link?: ElementType<{ to: string, children?: ReactNode, onClick?: () => void }>
}

/** The site header: brand, primary navigation, version, theme toggle and icon links, with a menu on small screens. */
export function SiteHeader ({ brand, homeLabel, links, version, actions, menuLabel, themeLabel, onToggleTheme, link: Link }: SiteHeaderProps): JSX.Element {
  const [open, setOpen] = useState(false)

  const render = (l: SiteHeaderLink, onClick?: () => void): JSX.Element => {
    if (l.external === true) return <a key={l.id} href={l.href} target='_blank' rel='noopener noreferrer' onClick={onClick}>{l.label}</a>
    return Link !== undefined ? <Link key={l.id} to={l.href} onClick={onClick}>{l.label}</Link> : <a key={l.id} href={l.href} onClick={onClick}>{l.label}</a>
  }

  return (
    <header className='site-header'>
      <div className='wrap'>
        <nav>
          <a className='brand' href='/' aria-label={homeLabel}>{brand}</a>
          <div className='links'>{links.map((l) => render(l))}</div>
          <div className='spacer' />
          <button className='icon-btn menu-btn' aria-label={menuLabel} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
            <MenuIcon open={open} />
          </button>
          {version !== undefined && <span className='ver'>v{version}</span>}
          <button className='icon-btn' onClick={onToggleTheme} aria-label={themeLabel} title={themeLabel}><MoonIcon /></button>
          {actions.map((a) => (
            <a key={a.id} className='icon-btn' href={a.href} target='_blank' rel='noopener noreferrer' aria-label={a.label} title={a.title}>{a.icon}</a>
          ))}
        </nav>
        {open && <div className='mobile-menu'>{links.map((l) => render(l, () => setOpen(false)))}</div>}
      </div>
    </header>
  )
}

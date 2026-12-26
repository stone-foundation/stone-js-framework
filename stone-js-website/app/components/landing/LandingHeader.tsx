import { JSX } from 'react'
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
  links: readonly NavLinkSpec[]
  /** The quiet link (the source). */
  secondary: NavLinkSpec
  /** The main action. */
  action: NavLinkSpec
  /** Whether the header is pinned to the top of the viewport (it then draws its lower edge). */
  stuck?: boolean
}

/**
 * The landing's own header: the mark and the name, the main sections, and the way in. It is sticky: the page's stylesheet pins it
 * (`.hd`), as a direct child of the page, so it follows the visitor from the first screen to the last.
 */
export function LandingHeader ({ brand, homeLabel, navLabel, links, secondary, action, stuck = false }: LandingHeaderProps): JSX.Element {
  return (
    <header className='hd' data-stuck={stuck ? '' : undefined}>
      <div className='hd-row' style={{ maxWidth: '1200px', margin: '0 auto', padding: '0 var(--gx)', minHeight: '84px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '16px 32px', flexWrap: 'wrap' }}>
        <a href='#top' aria-label={homeLabel} style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <PortalMark size={36} />
          {' '}
          <span className='d' style={{ fontSize: '22px', fontWeight: '600', letterSpacing: '.03em' }}>
            <Wordmark name={brand} />
          </span>
        </a>
        <nav className='hd-nav' aria-label={navLabel} style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 32px', fontSize: '15px', color: 'var(--gres)' }}>
          {links.map((link) => <a key={link.href} href={link.href}>{link.label}</a>)}
        </nav>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', fontSize: '14px', color: 'var(--gres)' }}>
          <a className='hd-gh' href={secondary.href}>{secondary.label}</a>
          {' '}
          <Button href={action.href} variant='primary' style={{ minHeight: '40px', padding: '6px 20px', fontSize: '14px' }}>{action.label}</Button>
        </div>
      </div>
    </header>
  )
}

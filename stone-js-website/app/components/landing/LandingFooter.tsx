import { JSX, ReactNode } from 'react'
import { PortalMark } from './PortalMark'

export interface FooterLinkItem {
  id: string
  href: string
  label: ReactNode
}

export interface FooterColumnItem {
  id: string
  title: ReactNode
  links: readonly FooterLinkItem[]
}

export interface LandingFooterProps {
  /** The name beside the mark. */
  brand: ReactNode
  /** Who it is, in a sentence. */
  tagline: ReactNode
  /** Names the navigation to assistive technology. */
  navLabel: string
  columns: readonly FooterColumnItem[]
  /** The line at the very bottom. */
  legal: ReactNode
}

const COLUMN_TITLE = { margin: '0 0 14px', fontSize: '11px', letterSpacing: '.2em', textTransform: 'uppercase', color: 'var(--gres)' } as const

/** The footer of the landing page: the mark and who it belongs to on the left, columns of links on the right. */
export function LandingFooter ({ brand, tagline, navLabel, columns, legal }: LandingFooterProps): JSX.Element {
  return (
    <div className='sec dk'>
      <footer style={{ borderTop: '1px solid var(--trait)', background: 'var(--bg)' }}>
        <div style={{ maxWidth: '1200px', margin: '0 auto', padding: 'calc(56px * var(--k)) var(--gx) calc(40px * var(--k))', display: 'flex', flexWrap: 'wrap', gap: '40px 64px', justifyContent: 'space-between' }}>
          <div style={{ flex: '1 1 280px', minWidth: '0' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <PortalMark size={34} />
              <span className='d' style={{ fontSize: '22px', fontWeight: '600', letterSpacing: '.03em' }}>{brand}</span>
            </div>
            <p style={{ margin: '16px 0 0', maxWidth: '320px', fontSize: '14px', color: 'var(--gres)' }}>{tagline}</p>
          </div>
          <nav aria-label={navLabel} style={{ flex: '2 1 420px', display: 'flex', flexWrap: 'wrap', gap: '32px 64px', justifyContent: 'flex-start' }}>
            {columns.map((column) => (
              <div key={column.id}>
                <p className='m' style={COLUMN_TITLE}>{column.title}</p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '15px' }}>
                  {column.links.map((link) => <a key={link.id} href={link.href}>{link.label}</a>)}
                </div>
              </div>
            ))}
          </nav>
        </div>
        <div style={{ borderTop: '1px solid var(--trait)' }}>
          <div style={{ maxWidth: '1200px', margin: '0 auto', padding: '18px var(--gx)', fontSize: '13px', color: 'var(--gres)' }}>
            {legal}
          </div>
        </div>
      </footer>
    </div>
  )
}

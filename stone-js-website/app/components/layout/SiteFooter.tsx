import { JSX, ReactNode } from 'react'

export interface SiteFooterProps {
  wordmark: ReactNode
  tagline: string
  communityLabel: string
  links: Array<{ id: string, label: string, href: string }>
  /** The attribution block, on the right. */
  credit: ReactNode
}

/** The site footer: name and tagline, community links, attribution. */
export function SiteFooter ({ wordmark, tagline, communityLabel, links, credit }: SiteFooterProps): JSX.Element {
  return (
    <footer className='site-footer'>
      <hr className='rule' />
      <div className='wrap foot'>
        <div>
          <div className='slogan'>{wordmark}</div>
          <p className='muted' style={{ margin: '8px 0 0' }}>{tagline}</p>
        </div>
        <nav className='foot-links' aria-label={communityLabel}>
          {links.map((l) => <a key={l.id} href={l.href} target='_blank' rel='noopener noreferrer'>{l.label}</a>)}
        </nav>
        <div className='muted right'>{credit}</div>
      </div>
    </footer>
  )
}

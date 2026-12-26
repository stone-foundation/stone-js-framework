import { JSX } from 'react'

export interface AnnouncementBarProps {
  /** The accessible name of the region. */
  label: string
  /** The small pill (a version). */
  badge: string
  headline: string
  detail: string
  href: string
  linkLabel: string
}

/** A thin bar above the header: one piece of news and where to read more. */
export function AnnouncementBar ({ label, badge, headline, detail, href, linkLabel }: AnnouncementBarProps): JSX.Element {
  return (
    <aside role='region' aria-label={label} style={{ position: 'relative', borderBottom: '1px solid var(--trait)', background: 'color-mix(in srgb, var(--fonte) 80%, transparent)' }}>
      <div style={{ maxWidth: '1200px', margin: '0 auto', padding: '10px var(--gx)', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px 16px', fontSize: '14px' }}>
        <span className='m' style={{ fontSize: '11px', letterSpacing: '.16em', textTransform: 'uppercase', padding: '3px 10px', border: '1px solid var(--braise)', color: 'var(--braiset)', borderRadius: '999px' }}>
          {badge}
        </span>
        <p className='ann-p' style={{ margin: '0', flex: '1 1 360px', color: 'var(--gres)' }}>
          <strong style={{ color: 'var(--ink)', fontWeight: '600' }}>{headline}</strong>
          <span className='ann-x'>
            {' '}
            {detail}
          </span>
        </p>
        <a href={href} style={{ color: 'var(--braiset)', fontWeight: '600' }}>{linkLabel}</a>
      </div>
    </aside>
  )
}

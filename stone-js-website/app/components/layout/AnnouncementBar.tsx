import { ElementType, JSX, ReactNode } from 'react'

export interface AnnouncementBarProps {
  /** The accessible name of the region. */
  label: string
  /** The small pill on the left (a version). */
  badge: string
  /** The news, in bold. */
  headline: string
  /** What goes with it; a small screen leaves it out. */
  detail: string
  cta: { label: string, href: string }
  /** How a link of the site is drawn: the router's link, in a view. A plain anchor by default. */
  link?: ElementType<{ to: string, className?: string, children?: ReactNode }>
  /** The link leaves the site: it opens in a new tab and is never routed. */
  external?: boolean
  closeLabel: string
  onClose: () => void
}

/** The announcement bar above the header: a badge, one piece of news, where to read more, and a button to dismiss it. */
export function AnnouncementBar ({ label, badge, headline, detail, cta, link: Link, external = false, closeLabel, onClose }: AnnouncementBarProps): JSX.Element {
  const content = <>{cta.label} <span aria-hidden='true'>{external ? '↗' : '→'}</span></>
  return (
    <aside className='announcement' role='region' aria-label={label}>
      <div className='announcement-inner'>
        <span className='announcement-badge'>{badge}</span>
        <p className='announcement-msg'>
          <strong>{headline}</strong>
          <span className='announcement-detail'>{' '}{detail}</span>
        </p>
        {external
          ? <a className='announcement-cta' href={cta.href} target='_blank' rel='noopener noreferrer'>{content}</a>
          : Link !== undefined
            ? <Link to={cta.href} className='announcement-cta'>{content}</Link>
            : <a className='announcement-cta' href={cta.href}>{content}</a>}
        <button className='announcement-close' type='button' onClick={onClose} aria-label={closeLabel}>
          <span aria-hidden='true'>×</span>
        </button>
      </div>
    </aside>
  )
}

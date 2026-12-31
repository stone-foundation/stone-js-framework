import { JSX } from 'react'
import { LinkComponent } from '../types'

export interface DocBreadcrumbsProps {
  label: string
  homeLabel: string
  homeHref: string
  /** The section the page belongs to. */
  section: string
  page: string
  link?: LinkComponent
}

/** The trail to the current page: Docs, section, page. */
export function DocBreadcrumbs ({ label, homeLabel, homeHref, section, page, link: Link }: DocBreadcrumbsProps): JSX.Element {
  return (
    <nav className='crumbs' aria-label={label}>
      {Link !== undefined ? <Link to={homeHref}>{homeLabel}</Link> : <a href={homeHref}>{homeLabel}</a>}
      <span><span className='crumb-sep'>›</span>{section}</span>
      <span className='crumb-sep'>›</span><span className='crumb-here'>{page}</span>
    </nav>
  )
}

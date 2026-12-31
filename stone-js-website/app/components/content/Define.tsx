import { JSX, ReactNode } from 'react'
import { LinkComponent } from '../types'

export interface DefineProps {
  term: string
  /** "in plain terms" */
  tag: string
  /** The link to the glossary entry: its text, and where it goes. */
  moreLabel: string
  moreHref: string
  link?: LinkComponent
  children: ReactNode
}

/** A first-use definition: a key term pinned in plain language, with a way to its full entry. */
export function Define ({ term, tag, moreLabel, moreHref, link: Link, children }: DefineProps): JSX.Element {
  return (
    <aside className='define'>
      <p className='define-term'>{term}<span className='define-tag'>{tag}</span></p>
      <div className='define-body'>{children}</div>
      {Link !== undefined ? <Link className='define-more' to={moreHref}>{moreLabel}</Link> : <a className='define-more' href={moreHref}>{moreLabel}</a>}
    </aside>
  )
}

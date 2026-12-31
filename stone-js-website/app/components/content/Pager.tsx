import { JSX } from 'react'
import { LinkComponent } from '../types'

export interface PagerTarget { title: string, path: string }

export interface PagerProps {
  /** The navigation's accessible name. */
  label: string
  previousLabel: string
  nextLabel: string
  previous?: PagerTarget
  next?: PagerTarget
  link?: LinkComponent
}

/** The previous and next pages, at the foot of an article. */
export function Pager ({ label, previousLabel, nextLabel, previous, next, link: Link }: PagerProps): JSX.Element {
  const anchor = (className: string, target: PagerTarget, dir: string): JSX.Element => {
    const inner = <><span className='dir'>{dir}</span><span className='ttl'>{target.title}</span></>
    return Link !== undefined ? <Link className={className} to={target.path}>{inner}</Link> : <a className={className} href={target.path}>{inner}</a>
  }
  return (
    <nav className='pager' aria-label={label}>
      {previous !== undefined ? anchor('pager-link prev', previous, previousLabel) : <span />}
      {next !== undefined ? anchor('pager-link next', next, nextLabel) : <span />}
    </nav>
  )
}

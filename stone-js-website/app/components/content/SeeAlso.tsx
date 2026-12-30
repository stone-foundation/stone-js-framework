import { JSX } from 'react'
import { LinkComponent } from '../types'

export interface SeeAlsoProps {
  title: string
  links: Array<{ title: string, path: string }>
  link?: LinkComponent
}

/** A short list of related pages, shown before the pager. */
export function SeeAlso ({ title, links, link: Link }: SeeAlsoProps): JSX.Element {
  return (
    <aside className='see-also'>
      <p className='see-also-title'>{title}</p>
      <ul>
        {links.map((l) => (
          <li key={l.path}>{Link !== undefined ? <Link to={l.path}>{l.title}</Link> : <a href={l.path}>{l.title}</a>}</li>
        ))}
      </ul>
    </aside>
  )
}

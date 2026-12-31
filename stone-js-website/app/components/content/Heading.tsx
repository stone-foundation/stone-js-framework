import { JSX, ReactNode } from 'react'
import { scrollToId } from '../../lib/scroll'

export interface HeadingProps {
  level: 2 | 3
  /** The anchor: explicit, so it does not change when the heading is translated. */
  id: string
  /** The heading as plain text, for the anchor's accessible name. */
  label: string
  children: ReactNode
}

/** A section heading that carries an anchor (the table of contents and deep links read it). */
export function Heading ({ level, id, label, children }: HeadingProps): JSX.Element {
  const Tag = level === 2 ? 'h2' : 'h3'
  return (
    <Tag id={id} className={`doc-h${level}`}>
      <a className='anchor' href={`#${id}`} aria-label={label} onClick={(e) => scrollToId(e, id)}>#</a>
      {children}
    </Tag>
  )
}

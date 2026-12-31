import { JSX, ReactNode } from 'react'

export interface GlossaryEntry {
  id: string
  term: string
  /** A tag next to the term (the dimension it belongs to). */
  tag?: string
  definition: ReactNode
}

/** A definition list: each term is an anchor target. */
export function Glossary ({ entries }: { entries: GlossaryEntry[] }): JSX.Element {
  return (
    <dl className='deflist'>
      {entries.map((e) => (
        <div key={e.id}>
          <dt id={e.id}>{e.term}{e.tag !== undefined && <span className='term-tag'>{e.tag}</span>}</dt>
          <dd>{e.definition}</dd>
        </div>
      ))}
    </dl>
  )
}

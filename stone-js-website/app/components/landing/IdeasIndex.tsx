import { JSX } from 'react'

export interface IdeaSpec {
  /** The idea's number ("01"). */
  number: string
  title: string
  text: string
  /** The section it leads to. */
  href: string
}

export interface IdeasIndexProps {
  heading: string
  ideas: readonly IdeaSpec[]
}

/** A short index of the ideas a page is built on, each one a link to its section. */
export function IdeasIndex ({ heading, ideas }: IdeasIndexProps): JSX.Element {
  return (
    <div style={{ position: 'relative', maxWidth: '1200px', margin: '0 auto', padding: 'calc(170px * var(--k)) var(--gx) calc(120px * var(--k))' }}>
      <p className='m' style={{ margin: '0 0 26px', textAlign: 'center', fontSize: '12px', letterSpacing: '.22em', textTransform: 'uppercase', color: 'var(--gres)' }}>{heading}</p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0 8px' }}>
        {ideas.map((idea) => (
          <a key={idea.href} className='ix' href={idea.href}>
            <span className='n'>{idea.number}</span>
            <b>{idea.title}</b>
            <span className='lp-t'>{idea.text}</span>
          </a>
        ))}
      </div>
    </div>
  )
}

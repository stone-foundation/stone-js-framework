import { JSX, ReactNode } from 'react'

/** The line that says how many cards the filters kept. */
export function ResultCount ({ children }: { children: ReactNode }): JSX.Element {
  return <p className='st-count'>{children}</p>
}

/** The grid the cards sit in. */
export function CardGrid ({ children }: { children: ReactNode }): JSX.Element {
  return <div className='st-grid'>{children}</div>
}

export interface CalloutProps {
  title: string
  children: ReactNode
  cta: { label: string, href: string }
}

/** A closing call to action: a title, a sentence, and one external button. */
export function Callout ({ title, children, cta }: CalloutProps): JSX.Element {
  return (
    <aside className='st-contribute'>
      <h2>{title}</h2>
      <p>{children}</p>
      <a className='btn btn-ghost' href={cta.href} target='_blank' rel='noopener noreferrer'>{cta.label}</a>
    </aside>
  )
}

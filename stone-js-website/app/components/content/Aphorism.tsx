import { JSX, ReactNode } from 'react'

/** A pull-quote, for a line worth stopping on. */
export function Aphorism ({ children, cite }: { children: ReactNode, cite?: string }): JSX.Element {
  return (
    <figure className='aphorism'>
      <blockquote>{children}</blockquote>
      {cite !== undefined && <figcaption>{cite}</figcaption>}
    </figure>
  )
}

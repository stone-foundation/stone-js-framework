import { JSX, ReactNode } from 'react'

export interface StarterAsideProps {
  /** The small line above the title. */
  eyebrow: string
  title: string
  description: string
  /** The scaffold command, as a command line. */
  command: ReactNode
  /** What to do next: a link to the catalogue. */
  action: ReactNode
}

/** The ready-to-run starter an article ships: what it is, the command that creates it, and the way to the others. */
export function StarterAside ({ eyebrow, title, description, command, action }: StarterAsideProps): JSX.Element {
  return (
    <aside className='article-starter'>
      <p className='article-starter-eyebrow'>{eyebrow}</p>
      <h2>{title}</h2>
      <p>{description}</p>
      {command}
      {action}
    </aside>
  )
}

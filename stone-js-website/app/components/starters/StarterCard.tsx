import { JSX, ReactNode, useState } from 'react'

export interface StarterCardProps {
  badges: ReactNode
  title: string
  /** The full description. The card shows its first characters until the visitor expands it. */
  description: string
  /** How many characters of the description show while it is collapsed. */
  collapsedLength?: number
  /** The command line, with its copy button. */
  command: ReactNode
  /** The links at the foot of the card. */
  actions: ReactNode
}

/** The description cut to `length` characters, with an ellipsis when something was cut. */
export function clamp (text: string, length: number): string {
  return `${text.slice(0, length)}${text.length > length ? '…' : ''}`
}

/** One catalogue card: badges, a title, a description that expands on click, a command, and actions. */
export function StarterCard ({ badges, title, description, collapsedLength = 62, command, actions }: StarterCardProps): JSX.Element {
  const [open, setOpen] = useState(false)
  return (
    <article className='st-card'>
      {badges}
      <h3 className='st-title'>{title}</h3>
      <button className='st-desc-toggle' aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {open ? description : clamp(description, collapsedLength)}
        <span className='st-chev'>{open ? '−' : '+'}</span>
      </button>
      {command}
      <div className='st-card-foot'>{actions}</div>
    </article>
  )
}

import { JSX, ReactNode } from 'react'

export interface CommandLineProps {
  /** The shell command, shown as code. */
  command: string
  /** What sits beside it, usually a copy button. */
  children?: ReactNode
}

/** A command in a monospace box, with room for an action beside it. */
export function CommandLine ({ command, children }: CommandLineProps): JSX.Element {
  return (
    <div className='st-cmd'>
      <code>{command}</code>
      {children}
    </div>
  )
}

export interface CopyButtonProps {
  /** The visible text. */
  children: ReactNode
  /** The accessible name, which can say more than the visible text. */
  label: string
  onCopy: () => void
}

/** The frame of a copy button: its text and its name are props, the clipboard is the caller's. */
export function CopyButton ({ children, label, onCopy }: CopyButtonProps): JSX.Element {
  return <button className='st-copy' onClick={onCopy} aria-label={label}>{children}</button>
}

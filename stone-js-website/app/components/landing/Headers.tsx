import { JSX, ReactNode } from 'react'

export interface SplitHeaderProps {
  /** The space between the two sides, as a CSS gap. */
  gap: string
  /** The right side: a lead sentence, a command, ... */
  aside: ReactNode
  /** The left side: an eyebrow, a title, maybe a lead. */
  children: ReactNode
}

/** The head of a section in two parts: the title on the left, something to read or to copy on the right. */
export function SplitHeader ({ gap, aside, children }: SplitHeaderProps): JSX.Element {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap }}>
      <div style={{ flex: '1 1 480px', minWidth: '0' }}>{children}</div>
      {aside}
    </div>
  )
}

export interface HeaderBarProps {
  /** On the right, level with the bottom of the title: a link to see more. */
  action: ReactNode
  children: ReactNode
}

/** The head of a section with its title on the left and a link on the right. */
export function HeaderBar ({ action, children }: HeaderBarProps): JSX.Element {
  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: '16px', flexWrap: 'wrap' }}>
      <div>{children}</div>
      {action}
    </div>
  )
}

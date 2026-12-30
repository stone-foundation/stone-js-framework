import { JSX, ReactNode } from 'react'

export interface BadgeProps {
  /** Colours the badge: the Foundation's own, or a third party's. A plain badge has none. */
  tone?: 'official' | 'community'
  children: ReactNode
}

/** A small pill that names one property of a card. */
export function Badge ({ tone, children }: BadgeProps): JSX.Element {
  return <span className={tone === undefined ? 'st-badge' : `st-badge is-${tone}`}>{children}</span>
}

/** The row of badges at the top of a card. */
export function BadgeRow ({ children }: { children: ReactNode }): JSX.Element {
  return <div className='st-card-head'>{children}</div>
}

import { JSX, ReactNode } from 'react'

/** A word or a line picked out in the brand's ember colour. */
export function Accent ({ children }: { children: ReactNode }): JSX.Element {
  return <span style={{ color: 'var(--braise)' }}>{children}</span>
}

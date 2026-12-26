import { JSX, ReactNode } from 'react'

/** The word a sentence is about, in bold ember (what a collapse chose, for instance). */
export function Highlight ({ children }: { children: ReactNode }): JSX.Element {
  return <b style={{ color: 'var(--braiset)', fontWeight: '500' }}>{children}</b>
}

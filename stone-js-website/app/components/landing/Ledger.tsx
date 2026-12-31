import { JSX, ReactNode } from 'react'

/** A ruled list of entries, each a link. */
export function Ledger ({ children }: { children: ReactNode }): JSX.Element {
  return <div style={{ marginTop: '48px', borderBottom: '1px solid var(--trait)' }}>{children}</div>
}

export interface LedgerRowProps {
  href: string
  title: ReactNode
  text: ReactNode
  /** Names shown at the end of the line, separated by a dot. */
  references: readonly string[]
}

/** One entry of a {@link Ledger}: a name, what it is for, what to look at, and an arrow. */
export function LedgerRow ({ href, title, text, references }: LedgerRowProps): JSX.Element {
  return (
    <a className='led' href={href}>
      <h3 className='nm'>{title}</h3>
      <p className='ds'>{text}</p>
      <span className='rf'>{references.join(' · ')}</span>
      <span className='ar' aria-hidden='true'>→</span>
    </a>
  )
}

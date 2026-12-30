import { JSX, ReactNode } from 'react'

export interface ProblemStatementProps {
  /** The small line above the title. */
  eyebrow: ReactNode
  title: ReactNode
  /** What running one app in more than one place means, one pill each. */
  items: readonly string[]
  /** The sentence that closes the argument. */
  conclusion: ReactNode
}

const BIG = { fontSize: 'clamp(28px, 3.5vw, 52px)', lineHeight: '1.12', fontWeight: '600', letterSpacing: '.01em' } as const

/** A centred argument: a statement, the pieces it is made of as pills, and its conclusion. */
export function ProblemStatement ({ eyebrow, title, items, conclusion }: ProblemStatementProps): JSX.Element {
  return (
    <div style={{ position: 'relative', maxWidth: '1040px', margin: '0 auto', padding: 'calc(150px * var(--k)) var(--gx) 0', textAlign: 'center' }}>
      <p className='eb'>{eyebrow}</p>
      <h2 className='d' style={{ margin: '24px 0 0', ...BIG }}>{title}</h2>
      <div aria-hidden='true' style={{ marginTop: '34px', display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '12px' }}>
        {items.map((item) => <span key={item} className='pb'>{item}</span>)}
      </div>
      <p className='d' style={{ margin: '34px 0 0', ...BIG }}>{conclusion}</p>
    </div>
  )
}

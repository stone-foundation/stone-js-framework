import { JSX, ReactNode } from 'react'

export interface CalloutProps {
  /** Picks the colour; `future` is the "from the frontier" aside. */
  kind: string
  /** The label above the body. */
  label: string
  children: ReactNode
}

/** An aside in an article. */
export function Callout ({ kind, label, children }: CalloutProps): JSX.Element {
  return (
    <aside className={`callout callout-${kind}`}>
      <p className='callout-label'>{label}</p>
      <div className='callout-body'>{children}</div>
    </aside>
  )
}

import { JSX, ReactNode } from 'react'

/** A section's number, oversized, with its eyebrow sitting on the baseline next to it. */
export function NumberedEyebrow ({ number, children }: { number: string, children: ReactNode }): JSX.Element {
  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', gap: '28px' }}>
      <span className='lp-num' aria-hidden='true'>{number}</span>
      <p className='eb' style={{ paddingBottom: '12px' }}>{children}</p>
    </div>
  )
}

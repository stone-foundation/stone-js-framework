import { JSX, ReactNode } from 'react'

/** A section's heading on the left and, aligned with its last line, a short paragraph on the right. */
export function HeadWithAside ({ heading, aside }: { heading: ReactNode, aside: ReactNode }): JSX.Element {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: '24px 64px' }}>
      <div style={{ flex: '1 1 520px', minWidth: '0' }}>{heading}</div>
      <p className='lead' style={{ flex: '1 1 340px', maxWidth: '440px', margin: '0' }}>{aside}</p>
    </div>
  )
}

import { JSX } from 'react'
import { PortalMark } from './PortalMark'

/** The names of what a thing is built on, as chips, then an arrow to the mark: these three, and the kernel stands. */
export function KernelChips ({ chips }: { chips: readonly string[] }): JSX.Element {
  return (
    <div style={{ marginTop: '28px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '10px' }}>
      {chips.map((chip) => <span key={chip} className='chipb'>{chip}</span>)}
      {' '}
      <span aria-hidden='true' style={{ color: 'var(--braise)', font: '500 18px \'JetBrains Mono\', monospace' }}>→</span>
      <PortalMark size={34} />
    </div>
  )
}

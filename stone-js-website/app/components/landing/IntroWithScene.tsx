import { JSX, ReactNode } from 'react'

/** A section's opening: the words on the left, an illustration on the right, stacked when there is no room for both. */
export function IntroWithScene ({ copy, scene }: { copy: ReactNode, scene: ReactNode }): JSX.Element {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '24px 0' }}>
      <div style={{ flex: '0 1 590px', minWidth: '0', position: 'relative', zIndex: '2' }}>{copy}</div>
      <div className='iso-r' style={{ flex: '1 1 440px', minWidth: '0', marginRight: '-90px' }}>{scene}</div>
    </div>
  )
}

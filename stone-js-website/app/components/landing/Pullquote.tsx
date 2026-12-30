import { JSX, ReactNode } from 'react'

/** A line set large and centred, in the display face: the sentence a section wants remembered. */
export function Pullquote ({ children }: { children: ReactNode }): JSX.Element {
  return <p className='d' style={{ margin: '36px 0 0', textAlign: 'center', fontSize: 'clamp(18px, 1.8vw, 22px)', lineHeight: '1.4', fontWeight: '500' }}>{children}</p>
}

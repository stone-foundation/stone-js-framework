import { JSX, ReactNode } from 'react'

export interface PrincipleProps {
  principleLabel: string
  incarnationLabel: string
  principle: ReactNode
  incarnation: ReactNode
}

/** A concept taught twice: first as an architectural truth, then as its Stone.js incarnation. */
export function Principle ({ principleLabel, incarnationLabel, principle, incarnation }: PrincipleProps): JSX.Element {
  return (
    <div className='principle'>
      <div className='pr-side pr-principle'>
        <p className='pr-tag'>{principleLabel}</p>
        <div className='pr-body'>{principle}</div>
      </div>
      <div className='pr-side pr-incarnation'>
        <p className='pr-tag'>{incarnationLabel}</p>
        <div className='pr-body'>{incarnation}</div>
      </div>
    </div>
  )
}

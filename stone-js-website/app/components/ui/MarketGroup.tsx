import { JSX, ReactNode } from 'react'

export interface MarketGroupProps {
  title?: string
  /** Replaces the default heading, for a page that wants its own (an anchored heading in the docs). */
  heading?: ReactNode
  blurb: string
  children: ReactNode
}

/** A titled group of catalogue cards, laid out as a grid. */
export function MarketGroup ({ title, heading, blurb, children }: MarketGroupProps): JSX.Element {
  return (
    <section className='market-group'>
      {heading ?? <h2 className='market-tier'>{title}</h2>}
      <p className='market-blurb'>{blurb}</p>
      <div className='market-grid'>{children}</div>
    </section>
  )
}

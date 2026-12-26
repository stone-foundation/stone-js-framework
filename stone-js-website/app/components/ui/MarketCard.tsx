import { JSX } from 'react'

export interface MarketCardProps {
  name: string
  description: string
  /** Where the card leads. A card without one is a plain block. */
  href?: string
  /** The call to action shown on a linked card. */
  more?: string
}

/** A catalogue card: a name, a description, and a link when there is somewhere to go. */
export function MarketCard ({ name, description, href, more }: MarketCardProps): JSX.Element {
  const body = (
    <>
      <p className='mc-name'>{name}</p>
      <p className='mc-desc'>{description}</p>
      {href !== undefined && more !== undefined && <span className='mc-more'>{more}</span>}
    </>
  )
  return href !== undefined
    ? <a className='market-card is-link' href={href}>{body}</a>
    : <div className='market-card'>{body}</div>
}

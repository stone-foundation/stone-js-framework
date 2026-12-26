import { JSX, ReactNode } from 'react'

/** A text button at the foot of a card. */
export function LinkButton ({ onClick, children }: { onClick: () => void, children: ReactNode }): JSX.Element {
  return <button className='st-link' onClick={onClick}>{children}</button>
}

/** A text link that leaves the site, in a new tab. */
export function ExternalLink ({ href, children }: { href: string, children: ReactNode }): JSX.Element {
  return <a className='st-link' href={href} target='_blank' rel='noopener noreferrer'>{children}</a>
}

import { JSX } from 'react'

/** Le Portail, the mark: an ember arch over two stone arcs. It paints with the page's `#bz` gradient (see the landing's defs). */
export function PortalMark ({ size }: { size: number }): JSX.Element {
  return (
    <svg width={size} height={size} viewBox='0 0 96 96' aria-hidden='true'>
      <path d='M 79.96 36.4 A 34 34 0 0 1 53.9 81.5' fill='none' style={{ stroke: 'var(--ink)' }} strokeWidth='11' opacity='.85' />
      <path d='M 42.1 81.5 A 34 34 0 0 1 16.05 36.4' fill='none' style={{ stroke: 'var(--ink)' }} strokeWidth='11' opacity='.85' />
      <path d='M 22 26.1 A 34 34 0 0 1 74 26.1' fill='none' stroke='url(#bz)' strokeWidth='11' />
    </svg>
  )
}

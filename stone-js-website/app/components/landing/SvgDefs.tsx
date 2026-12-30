import { JSX } from 'react'

/**
 * The gradients and filters the landing page's illustrations refer to by id (`url(#bz)`, `url(#blur6)`, ...).
 * Drawn once, at the top of the page, in a box that takes no room.
 */
export function SvgDefs (): JSX.Element {
  return (
    <svg width='0' height='0' aria-hidden='true' style={{ position: 'absolute' }}>
      <defs>
        <linearGradient id='bz' x1='0' y1='0' x2='1' y2='1'>
          <stop offset='0' stopColor='#FFC46B' />
          <stop offset='1' stopColor='#FF5A1F' />
        </linearGradient>
        <linearGradient id='beam' x1='0' y1='1' x2='0' y2='0'>
          <stop offset='0' stopColor='#FF8A4D' stopOpacity='.5' />
          <stop offset='1' stopColor='#FF8A4D' stopOpacity='0' />
        </linearGradient>
        <filter id='blur3' x='-60%' y='-60%' width='220%' height='220%'>
          <feGaussianBlur stdDeviation='3' />
        </filter>
        <filter id='blur6' x='-60%' y='-60%' width='220%' height='220%'>
          <feGaussianBlur stdDeviation='6' />
        </filter>
        <filter id='glow' filterUnits='userSpaceOnUse' x='-100' y='-100' width='900' height='800'>
          <feGaussianBlur stdDeviation='6' />
        </filter>
      </defs>
    </svg>
  )
}

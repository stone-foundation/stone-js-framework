import { JSX } from 'react'

/** A spark: x, y and radius in the scene's own coordinates, its kind (`g` or `r`, as the stylesheet names them) and its opacity. */
export type SparkShape = readonly [x: number, y: number, radius: number, kind: 'g' | 'r', opacity: number]

/**
 * The keystone on its floor of tiles, seen in isometric, with a beam of light rising from it and sparks in the air.
 * It is the picture that closes the page.
 */
export function DoorwayScene ({ sparks }: { sparks: readonly SparkShape[] }): JSX.Element {
  return (
    <div style={{ position: 'relative', maxWidth: '620px', margin: '24px auto 0', padding: '0 20px' }}>
      <svg viewBox='0 -50 600 430' aria-hidden='true' style={{ display: 'block', width: '100%', height: 'auto' }}>
        <polygon points='74.8,220 300,350 300,334 74.8,204' className='pl' />
        <polygon points='525.2,220 300,350 300,334 525.2,204' className='pr' />
        <polygon points='300,74 525.2,204 300,334 74.8,204' className='pt' />
        <path d='M345,100L119.9,230' className='igrid' />
        <path d='M390.1,126L164.9,256' className='igrid' />
        <path d='M435.1,152L209.9,282' className='igrid' />
        <path d='M480.1,178L255,308' className='igrid' />
        <path d='M255,100L480.1,230' className='igrid' />
        <path d='M209.9,126L435.1,256' className='igrid' />
        <path d='M164.9,152L390.1,282' className='igrid' />
        <path d='M119.9,178L345,308' className='igrid' />
        <g style={{ mixBlendMode: 'screen' }} opacity='.85'>
          <polygon points='300,34 274,-40 326,-40' fill='url(#beam)' />
          <polygon points='300,34 170,-40 230,-40' fill='url(#beam)' opacity='.5' />
          <polygon points='300,34 370,-40 430,-40' fill='url(#beam)' opacity='.5' />
        </g>
        <polygon points='248,204 300,234 300,64 248,34' className='bl' />
        <polygon points='352,204 300,234 300,64 352,34' className='br' />
        <polygon points='300,4 352,34 300,64 248,34' className='bt' />
        <polygon points='270.9,217.2 277.1,220.8 277.1,50.8 270.9,47.2' className='fl-v' />
        <polygon points='329.1,217.2 322.9,220.8 322.9,50.8 329.1,47.2' className='fl-v' />
        <circle cx='300' cy='24' r='46' fill='#FF6B2B' opacity='.6' filter='url(#blur6)' className='lp-halo' />
        <polygon points='265.4,34 300,54 300,42 265.4,22' className='kl' />
        <polygon points='334.6,34 300,54 300,42 334.6,22' className='kr' />
        <polygon points='300,2 334.6,22 300,42 265.4,22' className='kt' />
        {sparks.map(([x, y, radius, kind, opacity], index) => (
          <circle key={index} cx={x} cy={y} r={radius} className={`sp-${kind}`} opacity={opacity} />
        ))}
      </svg>
    </div>
  )
}

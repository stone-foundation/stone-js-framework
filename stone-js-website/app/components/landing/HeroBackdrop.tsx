import { JSX } from 'react'
import { IsoGrid } from './IsoGrid'

/** What sits behind the hero: an ember glow, an isometric grid fading out, and a film of grain over all of it. Decorative. */
export function HeroBackdrop (): JSX.Element {
  return (
    <>
      <div aria-hidden='true' style={{ position: 'absolute', left: '0', right: '0', top: '0', height: '900px', overflow: 'hidden', WebkitMaskImage: 'linear-gradient(#000 62%, transparent)', maskImage: 'linear-gradient(#000 62%, transparent)' }}>
        <div style={{ position: 'absolute', inset: '0', background: 'radial-gradient(52% 60% at 74% 38%, rgba(255,107,43,.16), transparent 70%)' }} />
        <IsoGrid id='ig1' opacity='0.05' mask='radial-gradient(60% 70% at 22% 60%, #000, transparent 80%)' />
      </div>
      <svg aria-hidden='true' style={{ position: 'absolute', inset: '0', width: '100%', height: '100%', opacity: '.5', pointerEvents: 'none', mixBlendMode: 'overlay' }}>
        <filter id='gr1'>
          <feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch' />
          <feColorMatrix values='0 0 0 0 .9  0 0 0 0 .85  0 0 0 0 .8  0 0 0 .09 0' />
        </filter>
        <rect width='100%' height='100%' filter='url(#gr1)' />
      </svg>
    </>
  )
}

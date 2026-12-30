import { JSX } from 'react'

export interface OrbitBodyShape {
  x: number
  y: number
  radius: number
  /** A lit body: ember coloured, with a halo. */
  hot?: boolean
}

export interface OrbitShape {
  radius: number
  dash: string
  opacity: number
  /** How long one turn takes, in seconds. */
  seconds: number
  reverse?: boolean
  bodies: readonly OrbitBodyShape[]
}

/** The size of a halo, relative to the body it surrounds. */
const HALO = 3.2

/**
 * Rings turning around the mark, each carrying a few bodies, faded out toward the edges. A decorative backdrop
 * that sits in the corner of a section; the mark itself is the isometric cube at the centre.
 */
export function OrbitBackdrop ({ orbits }: { orbits: readonly OrbitShape[] }): JSX.Element {
  return (
    <div aria-hidden='true' style={{ position: 'absolute', right: '-300px', top: '-240px', width: '1000px', maxWidth: '120vw', pointerEvents: 'none', WebkitMaskImage: 'radial-gradient(closest-side, #000 58%, transparent 100%)', maskImage: 'radial-gradient(closest-side, #000 58%, transparent 100%)' }}>
      <svg viewBox='0 0 800 800' aria-hidden='true' style={{ display: 'block', width: '100%', height: 'auto' }}>
        {orbits.map((orbit) => (
          <g key={orbit.radius} className='lp-orbit' style={{ animationDuration: `${orbit.seconds}s`, ...(orbit.reverse === true ? { animationDirection: 'reverse' } : {}) }}>
            <circle cx='400' cy='400' r={orbit.radius} fill='none' stroke='var(--cuivre)' strokeWidth='1.4' strokeDasharray={orbit.dash} opacity={orbit.opacity} />
            {orbit.bodies.map((body) => (
              <Body key={`${body.x}-${body.y}`} {...body} />
            ))}
          </g>
        ))}
        <circle cx='400' cy='400' r='120' fill='url(#bz)' opacity='.1' filter='url(#blur6)' />
        <g transform='translate(400 424) scale(1.2)'>
          <polygon points='0,-62 54,-31 0,0 -54,-31' fill='url(#bz)' />
          <polygon points='-54,-31 0,0 0,62 -54,31' fill='#C2430C' />
          <polygon points='0,0 54,-31 54,31 0,62' fill='#8F2F06' />
          <polygon points='0,-62 54,-31 0,0 -54,-31' fill='none' stroke='rgba(255,236,214,.3)' strokeWidth='1.2' />
        </g>
        <circle cx='400' cy='366' r='70' fill='#FF6B2B' opacity='.5' filter='url(#blur6)' className='lp-halo' />
      </svg>
    </div>
  )
}

function Body ({ x, y, radius, hot = false }: OrbitBodyShape): JSX.Element {
  return hot
    ? (
      <>
        <circle cx={x.toFixed(1)} cy={y.toFixed(1)} r={radius} fill='#FF6B2B' opacity='1' />
        <circle cx={x.toFixed(1)} cy={y.toFixed(1)} r={radius * HALO} fill='#FF6B2B' opacity='.28' filter='url(#blur6)' />
      </>
      )
    : <circle cx={x.toFixed(1)} cy={y.toFixed(1)} r={radius} fill='var(--cuivre)' opacity='0.8' />
}

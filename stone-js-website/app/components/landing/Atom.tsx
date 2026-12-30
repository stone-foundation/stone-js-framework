import { FocusEvent, JSX } from 'react'
import type { DustLayer, Orbit, OrbitDot } from '../../contracts/data/orbits'

export interface AtomProps {
  orbits: readonly Orbit[]
  dust: readonly DustLayer[]
  /** The chip the atom has collapsed to, or `null` while it is in superposition. */
  chosen: string | null
  /** The pointer reached the atom itself. */
  onObserve: () => void
  /** The pointer, the focus or a tap reached one chip. */
  onChip: (name: string) => void
  /** The pointer left the atom. */
  onLeave: () => void
  /** The focus left the atom. */
  onBlur: (event: FocusEvent<HTMLElement>) => void
}

const tone = (particle: OrbitDot): string => `var(--${particle.tone})`
const place = (particle: OrbitDot): string => `rotate(${particle.angle}deg) translateX(${particle.radius}px)`

/**
 * Le Portail at the core, counter-rotating clouds of chips around it. The atom draws what it is given and reports what the
 * visitor does to it: which chip is chosen, and the interaction that changes it, belong to the caller.
 */
export function Atom ({ orbits, dust, chosen, onObserve, onChip, onLeave, onBlur }: AtomProps): JSX.Element {
  return (
    <div className='lp-atom-stage' onMouseLeave={onLeave} onBlur={onBlur}>
      <div className={chosen === null ? 'lp-atom' : 'lp-atom lp-collapsed'} onMouseEnter={onObserve}>
        <div className='atom-glow' />
        <div className='lp-shock' />
        <div className='lp-shock s2' />
        {dust.map((layer) => (
          <div key={layer.id} className={`dust ${layer.id}`}>
            {layer.grains.map((grain, i) => (
              <i key={i} className='dp' style={{ transform: place(grain), width: `${grain.size}px`, height: `${grain.size}px`, background: tone(grain), opacity: grain.opacity, animationDelay: `-${grain.delay}s`, animationDuration: `${grain.duration}s` }} />
            ))}
          </div>
        ))}
        {orbits.map((orbit) => (
          <div key={orbit.id} className={`lp-orbit lp-${orbit.id}`}>
            {orbit.dots.map((dot, i) => (
              <i key={i} className='lp-pdot' style={{ transform: place(dot), width: `${dot.size}px`, height: `${dot.size}px`, background: tone(dot), boxShadow: `0 0 ${dot.size + 3}px ${tone(dot)}` }} />
            ))}
            {orbit.electrons.map((electron) => (
              <span key={electron.name} className={chosen === electron.name ? 'lp-e lp-chosen' : 'lp-e'} style={{ transform: `rotate(${electron.angle}deg) translateX(${orbit.radius}px)` }}>
                <span className='lp-s' style={{ transform: `rotate(${-electron.angle}deg)` }}>
                  <span className='lp-u'>
                    <button
                      type='button'
                      className='lp-chip'
                      onMouseEnter={() => { onChip(electron.name) }}
                      onFocus={() => { onChip(electron.name) }}
                      onClick={() => { onChip(electron.name) }}
                      style={{ animationDuration: electron.flicker, animationDelay: electron.delay }}
                    >
                      {electron.name}
                    </button>
                  </span>
                </span>
              </span>
            ))}
          </div>
        ))}
        <svg className='lp-nucleus' viewBox='0 0 96 96' aria-hidden='true'>
          <path className='lp-key' d='M 22 26.1 A 34 34 0 0 1 74 26.1' fill='none' stroke='#FF6B2B' strokeWidth='11' filter='url(#blur3)' />
          <path d='M 79.96 36.4 A 34 34 0 0 1 53.9 81.5' fill='none' style={{ stroke: 'var(--ink)' }} strokeWidth='11' opacity='.85' />
          <path d='M 42.1 81.5 A 34 34 0 0 1 16.05 36.4' fill='none' style={{ stroke: 'var(--ink)' }} strokeWidth='11' opacity='.85' />
          <path d='M 22 26.1 A 34 34 0 0 1 74 26.1' fill='none' stroke='url(#bz)' strokeWidth='11' />
        </svg>
      </div>
    </div>
  )
}

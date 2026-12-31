import { JSX } from 'react'

export interface Stratum {
  id: string
  name: string
  note: string
  /** When the layer was laid down. */
  year: string
}

/**
 * The vein is two paths of one curve: a blurred glow and the core. Both carry `pathLength='1'` so that a stroke-dash
 * animation can draw them from 0 to 1, whatever the size of the box. The core also has the class `vein-core`.
 */
const VEIN = 'M 728 -4 C 708 70, 758 120, 728 168 S 698 280, 738 336 S 768 450, 723 504 C 706 524, 728 530, 728 548'

/** Each layer is a little more copper than the one above it. */
const stratumBackground = (index: number): string => `color-mix(in srgb, var(--cuivre) ${index * 7}%, var(--fonte))`

/**
 * A full-bleed cross-section: one band per stratum, newest on top, each a little more copper than the one above, and a
 * vein of ember that crosses every one of them.
 */
export function GeologicalRecord ({ strata }: { strata: readonly Stratum[] }): JSX.Element {
  return (
    <div style={{ position: 'relative', marginTop: '64px', borderBottom: '1px solid var(--trait)' }}>
      {strata.map((stratum, i) => (
        <div key={stratum.id} style={{ borderTop: '1px solid var(--trait)', background: stratumBackground(i) }}>
          <div className='era-row' style={{ maxWidth: '1200px', margin: '0 auto', padding: '0 var(--gx)', minHeight: '74px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 24px' }}>
            <span className='d' style={{ flex: '0 0 200px', fontSize: '22px', fontWeight: '600', letterSpacing: '.02em' }}>{stratum.name}</span>
            <span style={{ flex: '1 1 280px', maxWidth: '42%', minWidth: '220px', fontSize: '15px', color: 'var(--ink)', opacity: '.75' }}>{stratum.note}</span>
            <span className='m' style={{ flex: '0 0 90px', marginLeft: 'auto', textAlign: 'right', fontSize: '13px', color: 'var(--cuivret)' }}>{stratum.year}</span>
          </div>
        </div>
      ))}
      <svg className='lp-vein' viewBox='0 0 1000 540' preserveAspectRatio='none' aria-hidden='true' style={{ position: 'absolute', left: '0', top: '0', width: '100%', height: '100%', pointerEvents: 'none' }}>
        <path className='vein-glow' d={VEIN} pathLength='1' fill='none' stroke='#FF6B2B' strokeWidth='10' opacity='.35' filter='url(#blur6)' vectorEffect='non-scaling-stroke' />
        <path className='vein-core' d={VEIN} pathLength='1' fill='none' stroke='url(#bz)' strokeWidth='2.5' vectorEffect='non-scaling-stroke' />
      </svg>
    </div>
  )
}

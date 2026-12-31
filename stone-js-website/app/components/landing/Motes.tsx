import { JSX } from 'react'

export type MoteTone = 'gres' | 'cuivre' | 'braise'

/** A speck of dust: left and top in percent, size in px, tone, opacity, then its animation delay and duration in seconds. */
export type MoteShape = readonly [left: number, top: number, size: number, tone: MoteTone, opacity: number, delay: number, duration: number]

/** Specks of dust drifting in a section. Decorative; each one animates on its own clock (see `.mote` in the stylesheet). */
export function Motes ({ motes }: { motes: readonly MoteShape[] }): JSX.Element {
  return (
    <div aria-hidden='true' style={{ position: 'absolute', inset: '0', pointerEvents: 'none' }}>
      {motes.map(([left, top, size, tone, opacity, delay, duration], index) => (
        <i
          key={index}
          className='mote'
          style={{ left: `${left}%`, top: `${top}%`, width: `${size}px`, height: `${size}px`, background: `var(--${tone})`, opacity: String(opacity), animationDelay: `${delay}s`, animationDuration: `${duration}s` }}
        />
      ))}
    </div>
  )
}

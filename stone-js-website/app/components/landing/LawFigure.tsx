import { JSX } from 'react'

/** The four small figures of the principle: overlapping circles, converging paths, a knot, a blur beside a point. */
export type LawFigureKind = 'superposition' | 'observation' | 'entanglement' | 'uncertainty'

/** A small decorative figure for one of the principle's laws. Paints with the page's `#bz` gradient and `#blur6` filter. */
export function LawFigure ({ kind }: { kind: LawFigureKind }): JSX.Element {
  switch (kind) {
    case 'superposition':
      return (
        <svg viewBox='0 0 140 80' width='168' height='96' aria-hidden='true' fill='none' strokeWidth='1.5'>
          <circle cx='48' cy='40' r='28' style={{ stroke: 'var(--gres)' }} opacity='.7' />
          <circle cx='70' cy='40' r='28' style={{ stroke: 'var(--cuivre)' }} />
          <circle cx='92' cy='40' r='28' stroke='url(#bz)' strokeWidth='2.5' />
        </svg>
      )
    case 'observation':
      return (
        <svg viewBox='0 0 140 80' width='168' height='96' aria-hidden='true' fill='none' strokeWidth='1.5'>
          <path d='M 8 12 Q 60 40 112 40' style={{ stroke: 'var(--gres)' }} opacity='.7' />
          <path d='M 8 40 L 112 40' style={{ stroke: 'var(--cuivre)' }} />
          <path d='M 8 68 Q 60 40 112 40' style={{ stroke: 'var(--gres)' }} opacity='.7' />
          <circle cx='116' cy='40' r='6' fill='#FF6B2B' />
          <circle cx='116' cy='40' r='11' stroke='url(#bz)' strokeWidth='1.5' />
        </svg>
      )
    case 'entanglement':
      return (
        <svg viewBox='0 0 140 80' width='168' height='96' aria-hidden='true' fill='none' strokeWidth='2'>
          <path d='M 70 40 C 88 10, 124 10, 124 40 S 88 70, 70 40 S 16 70, 16 40 S 52 10, 70 40 Z' stroke='url(#bz)' />
          <circle cx='70' cy='40' r='4' style={{ fill: 'var(--ink)' }} stroke='none' />
        </svg>
      )
    case 'uncertainty':
      return (
        <svg viewBox='0 0 140 80' width='168' height='96' aria-hidden='true' fill='none'>
          <circle cx='48' cy='40' r='22' fill='#FF6B2B' opacity='.35' filter='url(#blur6)' />
          <circle cx='48' cy='40' r='26' style={{ stroke: 'var(--gres)' }} strokeWidth='1' strokeDasharray='2 6' />
          <circle cx='104' cy='40' r='5' fill='#FF6B2B' />
          <circle cx='104' cy='40' r='12' style={{ stroke: 'var(--cuivre)' }} strokeWidth='1.2' />
        </svg>
      )
  }
}

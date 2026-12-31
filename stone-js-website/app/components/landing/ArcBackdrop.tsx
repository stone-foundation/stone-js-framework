import { JSX } from 'react'

/** The three arcs of the mark, large and faint, in the corner of a section. Decorative. */
export function ArcBackdrop (): JSX.Element {
  return (
    <div className='sp-arc' aria-hidden='true' style={{ position: 'absolute', right: '-140px', top: '-90px', width: '560px', pointerEvents: 'none', opacity: '.75' }}>
      <svg viewBox='0 0 96 96' aria-hidden='true' style={{ display: 'block', width: '100%', height: 'auto' }}>
        <path d='M 79.96 36.4 A 34 34 0 0 1 53.9 81.5' fill='none' stroke='var(--cuivre)' strokeWidth='2.2' opacity='.5' />
        <path d='M 42.1 81.5 A 34 34 0 0 1 16.05 36.4' fill='none' stroke='var(--cuivre)' strokeWidth='2.2' opacity='.5' />
        <path d='M 22 26.1 A 34 34 0 0 1 74 26.1' fill='none' stroke='url(#bz)' strokeWidth='2.6' />
        <circle cx='48' cy='48' r='26' fill='none' stroke='var(--cuivre)' strokeWidth='.8' strokeDasharray='1 4' opacity='.6' />
        <circle cx='48' cy='48' r='17' fill='none' stroke='var(--cuivre)' strokeWidth='.8' strokeDasharray='1 4' opacity='.5' />
      </svg>
    </div>
  )
}

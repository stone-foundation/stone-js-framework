import { JSX } from 'react'

/** The illustrations a cover can draw: the atom, the adapters, the lock and the terminal. */
export type CoverKind = 'atom' | 'adapters' | 'lock' | 'terminal'

const COVERS: Record<CoverKind, () => JSX.Element> = {
  atom: () => (
    <>
      <g transform='translate(154 29) scale(1)'>
        <path d='M 22 26.1 A 34 34 0 0 1 74 26.1' fill='none' stroke='#FF6B2B' strokeWidth='11' filter='url(#blur3)' opacity='.8' className='lp-halo' />
        <path d='M 79.96 36.4 A 34 34 0 0 1 53.9 81.5' fill='none' className='arc' strokeWidth='11' opacity='.85' />
        <path d='M 42.1 81.5 A 34 34 0 0 1 16.05 36.4' fill='none' className='arc' strokeWidth='11' opacity='.85' />
        <path d='M 22 26.1 A 34 34 0 0 1 74 26.1' fill='none' stroke='url(#bz)' strokeWidth='11' />
      </g>
      <path d='M70 30Q70 40 80 40Q70 40 70 50Q70 40 60 40Q70 40 70 30Z' className='sp-c' />
      <path d='M335 104Q335 112 343 112Q335 112 335 120Q335 112 327 112Q335 112 335 104Z' className='sp-r' />
      <path d='M310 24Q310 30 316 30Q310 30 310 36Q310 30 304 30Q310 30 310 24Z' className='sp-g' />
    </>
  ),
  adapters: () => (
    <>
      <path d='M110 75H290' className='thr-s' strokeDasharray='3 7' />
      <path d='M110 75H200' className='thr' />
      <rect x='78' y='43' width='64' height='64' rx='16' className='card-bg' />
      <g transform='translate(110 75)' className='ic'>
        <rect x='-10' y='-11' width='20' height='9' rx='2.5' />
        <rect x='-10' y='2' width='20' height='9' rx='2.5' />
        <path d='M-6 -6.5h.01M-6 6.5h.01' />
      </g>
      <rect x='168' y='43' width='64' height='64' rx='16' className='card-bg' />
      <g transform='translate(200 75)' className='ic'>
        <path d='M-7 -10L7 10' />
        <path d='M0.4 -0.6L-7 10' />
      </g>
      <rect x='258' y='43' width='64' height='64' rx='16' className='card-bg' />
      <g transform='translate(290 75)' className='ic'>
        <circle r='10' />
        <ellipse rx='4.2' ry='10' />
        <path d='M-10 0H10' />
      </g>
      <path d='M60 28Q60 36 68 36Q60 36 60 44Q60 36 52 36Q60 36 60 28Z' className='sp-c' />
      <path d='M345 109Q345 118 354 118Q345 118 345 127Q345 118 336 118Q345 118 345 109Z' className='sp-r' />
    </>
  ),
  lock: () => (
    <>
      <rect x='160' y='68' width='80' height='58' rx='12' className='card-bg' />
      <path d='M178 68V54a22 22 0 0 1 44 0V68' className='ic-r' fill='none' />
      <circle cx='200' cy='96' r='7' className='l-r' />
      <path d='M200 100V112' className='ic-r' fill='none' />
      <rect x='262' y='58' width='70' height='6' rx='3' className='l-g' />
      <rect x='262' y='72' width='48' height='6' rx='3' className='l-c' />
      <rect x='60' y='100' width='70' height='6' rx='3' className='l-g' />
      <rect x='60' y='114' width='46' height='6' rx='3' className='l-f' />
      <path d='M60 31Q60 40 69 40Q60 40 60 49Q60 40 51 40Q60 40 60 31Z' className='sp-c' />
    </>
  ),
  terminal: () => (
    <>
      <rect x='110' y='24' width='180' height='102' rx='14' className='w-body' />
      <path d='M110 48V38A14 14 0 0 1 124 24H276A14 14 0 0 1 290 38V48Z' className='w-bar' />
      <line x1='110' y1='48' x2='290' y2='48' className='w-ln' />
      <circle cx='126' cy='36' r='4' className='dd1' />
      <circle cx='140' cy='36' r='4' className='dd2' />
      <circle cx='154' cy='36' r='4' className='dd3' />
      <rect x='110' y='24' width='180' height='102' rx='14' className='w-out' />
      <path d='M128 70L140 80L128 90' className='ic-r' fill='none' />
      <rect x='150' y='76' width='70' height='6' rx='3' className='l-s' />
      <rect x='128' y='100' width='100' height='6' rx='3' className='l-g' />
      <rect x='128' y='112' width='56' height='6' rx='3' className='l-c' />
      <g transform='translate(262 92)' className='ic-r'>
        <path d='M2.5 -11L-6 1.5H0L-2.5 11L6 -1.5H0Z' />
      </g>
      <path d='M60 31Q60 40 69 40Q60 40 60 49Q60 40 51 40Q60 40 60 31Z' className='sp-c' />
      <path d='M344 33Q344 40 351 40Q344 40 344 47Q344 40 337 40Q344 40 344 33Z' className='sp-r' />
    </>
  )
}

/** The illustration at the top of an article card, drawn on a 400 x 150 canvas. */
export function Cover ({ kind }: { kind: CoverKind }): JSX.Element {
  const Art = COVERS[kind]
  return (
    <div className='cover'>
      <svg viewBox='0 0 400 150' aria-hidden='true' style={{ position: 'absolute', inset: '0', width: '100%', height: '100%' }}>
        <Art />
      </svg>
    </div>
  )
}

import { JSX, ReactNode } from 'react'
import { Highlight } from './Highlight'

export interface HeroCopyProps {
  /** The small line above the title, after the wave-function glyph. */
  eyebrow: ReactNode
  title: ReactNode
  /** The paragraph under the title. */
  lede: ReactNode
  /** The calls to action. */
  actions: ReactNode
  /** The fine print under them. */
  note: ReactNode
}

/** The hero's words: a line, a big title, a paragraph, the actions and a line of fine print. */
export function HeroCopy ({ eyebrow, title, lede, actions, note }: HeroCopyProps): JSX.Element {
  return (
    <div className='rise hero-txt' style={{ flex: '1.2 1 500px', minWidth: '0' }}>
      <p className='eb'>
        <span style={{ fontSize: '15px', marginRight: '10px' }}>ψ</span>
        {eyebrow}
      </p>
      <h1 className='d' style={{ margin: '22px 0 0', fontSize: 'clamp(30px, 3.1vw, 44px)', lineHeight: '1.08', letterSpacing: '.02em', fontWeight: '600', textTransform: 'uppercase' }}>{title}</h1>
      <p style={{ margin: '26px 0 0', maxWidth: '540px', fontSize: '18px', color: 'var(--gres)' }}>{lede}</p>
      <div className='hero-cta' style={{ marginTop: '36px', display: 'flex', flexWrap: 'wrap', gap: '14px' }}>{actions}</div>
      <p className='m' style={{ margin: '28px 0 0', fontSize: '12px', letterSpacing: '.08em', color: 'var(--gres)' }}>{note}</p>
    </div>
  )
}

export interface AtomStageProps {
  /** The atom itself. */
  atom: ReactNode
  /** The chip the atom has collapsed to, or `null` in superposition. */
  chosen: string | null
  /** What invites a pointer to observe the atom. */
  hoverHint: string
  /** The same invitation for a touch screen. */
  touchHint: string
  /** What the caption says once the atom has collapsed, before the chosen name. */
  collapsedLabel: string
  /** The sentence announced to assistive technology when the atom collapses (empty otherwise). */
  status: string
}

/** The atom, and under it a caption that follows its state and a live region that announces it. */
export function AtomStage ({ atom, chosen, hoverHint, touchHint, collapsedLabel, status }: AtomStageProps): JSX.Element {
  return (
    <div className='hero-atom' style={{ flex: '1 1 540px', minWidth: '0' }}>
      {atom}
      <p className='m cap' style={{ margin: '0', textAlign: 'center', fontSize: '12px', letterSpacing: '.14em', textTransform: 'uppercase', color: 'var(--gres)', minHeight: '20px' }}>
        {chosen === null
          ? (
            <>
              <span className='lp-on-hover'>{hoverHint}</span>
              <span className='lp-on-touch'>{touchHint}</span>
            </>
            )
          : (
            <>
              {collapsedLabel}
              {' '}
              <Highlight>{chosen}</Highlight>
            </>
            )}
      </p>
      <span className='sr-live' role='status'>{status}</span>
    </div>
  )
}

/** The hero's first screen: the words on one side, the atom on the other, side by side when there is room. */
export function HeroRow ({ children }: { children: ReactNode }): JSX.Element {
  return (
    <div className='hero-row' style={{ position: 'relative', maxWidth: '1200px', margin: '0 auto', padding: '40px var(--gx) 40px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '24px 40px' }}>
      {children}
    </div>
  )
}

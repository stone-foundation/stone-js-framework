import { JSX, ReactNode } from 'react'

export interface DomainCardProps {
  /** The small caption, in the voice of a law. */
  law: ReactNode
  title: ReactNode
  text: ReactNode
  /** Decorative pieces under the text. */
  children?: ReactNode
}

/** A card that defines one word. */
export function DomainCard ({ law, title, text, children }: DomainCardProps): JSX.Element {
  return (
    <div className='dcard'>
      <p className='law'>{law}</p>
      <h3>{title}</h3>
      <p>{text}</p>
      {children}
    </div>
  )
}

export interface HeroSplitProps {
  title: ReactNode
  lede: ReactNode
  /** The first card. */
  left: ReactNode
  /** The second card. */
  right: ReactNode
}

/** A title and a lede, then two cards joined by a times sign: one thing split into two. */
export function HeroSplit ({ title, lede, left, right }: HeroSplitProps): JSX.Element {
  return (
    <div style={{ position: 'relative', maxWidth: '1200px', margin: '0 auto', padding: 'calc(190px * var(--k)) var(--gx) 0' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: '16px 48px', marginBottom: '44px' }}>
        <h2 className='d' style={{ margin: '0', flex: '1 1 420px', fontSize: 'clamp(26px, 2.9vw, 42px)', lineHeight: '1.08', fontWeight: '600', letterSpacing: '.01em' }}>{title}</h2>
        <p style={{ margin: '0', flex: '0 1 360px', fontSize: '16px', color: 'var(--gres)' }}>{lede}</p>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'stretch', gap: '16px 0' }}>
        {left}
        <div className='dx' aria-hidden='true' style={{ fontSize: '38px' }}>×</div>
        {right}
      </div>
    </div>
  )
}

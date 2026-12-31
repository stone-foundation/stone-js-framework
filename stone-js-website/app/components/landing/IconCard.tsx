import { JSX, ReactNode } from 'react'

/** The three ways the landing page sets an icon, a title and a sentence: as a term, as a fund, as a step. */
export type IconCardKind = 'term' | 'fund' | 'step'

const CARD_CLASS: Record<IconCardKind, string> = { term: 'eq-c', fund: 'fund', step: 'rec-i' }

export interface IconCardProps {
  kind: IconCardKind
  /** Lit, as the last term of an equation is. */
  hot?: boolean
  icon: ReactNode
  /** A small label above the title. */
  kicker?: ReactNode
  title: ReactNode
  children: ReactNode
}

/** A card of an icon in a frame, a title and a sentence. */
export function IconCard ({ kind, hot = false, icon, kicker, title, children }: IconCardProps): JSX.Element {
  return (
    <div className={hot ? `${CARD_CLASS[kind]} hot` : CARD_CLASS[kind]}>
      <span className={hot ? 'eq-i hot' : 'eq-i'}>{icon}</span>
      {kicker !== undefined && <p className='law' style={{ marginTop: '20px' }}>{kicker}</p>}
      <h3>{title}</h3>
      <p>{children}</p>
    </div>
  )
}

export interface IconCardRowProps {
  /** `equation` lays terms and operators on one line, `steps` a row of promises. */
  kind: 'equation' | 'steps'
  /** Space above, in px. */
  gap?: number
  /** Space between the cards, in px. */
  between?: number
  children: ReactNode
}

/** A row of {@link IconCard}s. */
export function IconCardRow ({ kind, gap, between, children }: IconCardRowProps): JSX.Element {
  const style = gap === undefined && between === undefined
    ? undefined
    : { ...(gap !== undefined ? { marginTop: `${gap}px` } : {}), ...(between !== undefined ? { gap: `${between}px` } : {}) }
  return <div className={kind === 'equation' ? 'eq' : 'rec'} style={style}>{children}</div>
}

/** The sign between two terms of an equation. */
export function Operator ({ children }: { children: ReactNode }): JSX.Element {
  return <div className='eq-o' aria-hidden='true'>{children}</div>
}

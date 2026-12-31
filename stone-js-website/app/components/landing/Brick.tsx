import { JSX } from 'react'

export interface BrickSpec {
  label: string
  /** How the brick is drawn: `flat` (what is yours), `lit` (the one that matters), `cu` (copper). Plain when omitted. */
  variant?: 'flat' | 'lit' | 'cu'
}

export interface BrickRowProps {
  bricks: readonly BrickSpec[]
  /** Space around the bricks, as CSS lengths. */
  gap: string
  paddingTop: string
  /** `auto` pins the row to the bottom of a card. */
  marginTop?: string
}

/** A row of small blocks, an illustration of the pieces a card talks about. Decorative: the card's text says it all. */
export function BrickRow ({ bricks, gap, paddingTop, marginTop = 'auto' }: BrickRowProps): JSX.Element {
  return (
    <div aria-hidden='true' style={{ marginTop, display: 'flex', flexWrap: 'wrap', gap, paddingTop }}>
      {bricks.map((brick) => (
        <span key={brick.label} className={brick.variant === undefined ? 'brick' : `brick ${brick.variant}`}>{brick.label}</span>
      ))}
    </div>
  )
}

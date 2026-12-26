import { CSSProperties, JSX, ReactNode } from 'react'

/** The height of a joint's sheet, handed to the stylesheet as a custom property. */
type JointStyle = CSSProperties & { '--jh': string }

const sheetHeight = (px: number): JointStyle => ({ '--jh': `calc(${px}px * var(--k))` })

export interface JointProps {
  /** The colour class of the section above (`a-*` in `landing.css`). */
  above: string
  /** The colour class of the section below (`b-*`). */
  below: string
  /** The rounding of the sheet's corners, in design pixels scaled by the page's `--k`. */
  radius: number
  children?: ReactNode
}

/**
 * A joint sits on the boundary between two sections. The section above is a flat sheet laid over the next
 * one, its bottom corners rounded. The radius grows with every joint as the page descends.
 */
export function Joint ({ above, below, radius, children }: JointProps): JSX.Element {
  return (
    <div className={`jt jt-sheet ${above} ${below}`} style={sheetHeight(radius)} aria-hidden='true'>
      <i className='dn' />
      {children}
    </div>
  )
}

export interface DoorwayProps {
  above: string
  below: string
  /** The height of the dome, in design pixels scaled by `--k`. */
  height: number
}

/** The last joint closes into the doorway of the mark: a dark dome rising into the light. */
export function Doorway ({ above, below, height }: DoorwayProps): JSX.Element {
  return (
    <div className={`jt jt-sheet jt-arch ${above} ${below}`} style={sheetHeight(height)} aria-hidden='true'>
      <i className='up'>
        <i className='fill rim' />
        <i className='fill body' />
      </i>
    </div>
  )
}

/** The vein of the geological record keeps going through its last layer and stops at the edge. Goes inside a `Joint`. */
export function VeinContinuation (): JSX.Element {
  return (
    <i className='jv'>
      <svg viewBox='0 0 1000 100' preserveAspectRatio='none'>
        <path d='M 728 -6 C 729 30, 727 66, 728 100' fill='none' stroke='#FF6B2B' strokeWidth='9' opacity='.22' vectorEffect='non-scaling-stroke' />
        <path className='vein-core' d='M 728 -6 C 729 30, 727 66, 728 100' fill='none' stroke='#FF6128' strokeWidth='2.5' vectorEffect='non-scaling-stroke' />
      </svg>
    </i>
  )
}

import { JSX, ReactNode } from 'react'

export interface ColumnHeadingProps {
  /** The bold mark at the start (a word or a symbol). */
  mark: ReactNode
  /** Space above, as a CSS length, when the column is not the first of its panel. */
  top?: string
  children?: ReactNode
}

/** The small caption above a column of a panel: a bold mark, then what the column holds. */
export function ColumnHeading ({ mark, top, children }: ColumnHeadingProps): JSX.Element {
  return (
    <p className='colh' style={top === undefined ? undefined : { marginTop: top }}>
      <b>{mark}</b>
      {' '}
      {children}
    </p>
  )
}

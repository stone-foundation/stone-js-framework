import { CSSProperties, JSX } from 'react'

/** The height of the dome, handed to the stylesheet as a custom property. */
type DoorwayStyle = CSSProperties & { '--jh': string }

export interface DoorwayProps {
  /** The height of the dome, in design pixels scaled by the page's `--k`. */
  height: number
}

/**
 * The page closes into the doorway of the mark: a dark dome rising into the light, right above the finale. It sits on the
 * boundary between the last paper section and the last obsidian one, and takes the place of the rounded corners the other
 * obsidian sections have.
 */
export function Doorway ({ height }: DoorwayProps): JSX.Element {
  const style: DoorwayStyle = { '--jh': `calc(${height}px * var(--k))` }
  return (
    <div className='doorway' style={style} aria-hidden='true'>
      <i className='up'>
        <i className='fill rim' />
        <i className='fill body' />
      </i>
    </div>
  )
}

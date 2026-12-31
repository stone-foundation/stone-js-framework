import { JSX } from 'react'

export interface IsoGridProps {
  /** The pattern's id, unique in the page. */
  id: string
  /** Stroke opacity of the diamonds. */
  opacity: string
  /** A CSS gradient, the part of the section where the grid shows. */
  mask: string
}

/** An isometric grid of diamonds that fades out with a radial mask: the texture behind a section. */
export function IsoGrid ({ id, opacity, mask }: IsoGridProps): JSX.Element {
  return (
    <svg aria-hidden='true' style={{ position: 'absolute', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', WebkitMaskImage: mask, maskImage: mask }}>
      <defs>
        <pattern id={id} width='52' height='30' patternUnits='userSpaceOnUse'>
          <path d='M0 15L26 0L52 15L26 30Z' fill='none' style={{ stroke: 'var(--ink)' }} strokeOpacity={opacity} />
        </pattern>
      </defs>
      <rect width='100%' height='100%' fill={`url(#${id})`} />
    </svg>
  )
}

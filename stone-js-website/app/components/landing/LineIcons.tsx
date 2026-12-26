import { JSX, ReactNode } from 'react'

export interface IconProps {
  /** Width and height, in px. */
  size: number
}

/** The frame of the line icons: a 24 x 24 grid, drawn with the text colour. */
export function LineIcon ({ size, children }: IconProps & { children: ReactNode }): JSX.Element {
  return (
    <svg width={size} height={size} viewBox='0 0 24 24' aria-hidden='true' fill='none' stroke='currentColor' strokeWidth='1.6' strokeLinecap='round' strokeLinejoin='round'>
      {children}
    </svg>
  )
}

/** A cube. */
export function CubeIcon ({ size }: IconProps): JSX.Element {
  return (
    <LineIcon size={size}>
      <path d='M12 3l8 4.5v9L12 21l-8-4.5v-9z' />
      <path d='M4 7.5l8 4.5 8-4.5M12 12v9' />
    </LineIcon>
  )
}

/** A body on an orbit. */
export function OrbitIcon ({ size }: IconProps): JSX.Element {
  return (
    <LineIcon size={size}>
      <circle cx='12' cy='12' r='2.4' />
      <circle cx='12' cy='12' r='8.4' strokeDasharray='2 3' />
      <circle cx='19.2' cy='8' r='1.5' fill='currentColor' stroke='none' />
    </LineIcon>
  )
}

/** A dome with a figure in its doorway. */
export function DomeIcon ({ size }: IconProps): JSX.Element {
  return (
    <LineIcon size={size}>
      <path d='M4 16a8 8 0 0 1 16 0' />
      <circle cx='12' cy='10.6' r='2.2' fill='currentColor' stroke='none' />
      <path d='M8 20h8' />
    </LineIcon>
  )
}

/** A wrench. */
export function WrenchIcon ({ size }: IconProps): JSX.Element {
  return (
    <LineIcon size={size}>
      <path d='M14.6 6.4a4 4 0 0 0-5.2 5.2L4 17l3 3 5.4-5.4a4 4 0 0 0 5.2-5.2l-2.6 2.6-2.4-.6-.6-2.4z' />
    </LineIcon>
  )
}

/** A book. */
export function BookIcon ({ size }: IconProps): JSX.Element {
  return (
    <LineIcon size={size}>
      <path d='M5 4.5h10a3 3 0 0 1 3 3V20H8a3 3 0 0 1-3-3z' />
      <path d='M5 17a3 3 0 0 1 3-3h10' />
    </LineIcon>
  )
}

/** A rocket. */
export function RocketIcon ({ size }: IconProps): JSX.Element {
  return (
    <LineIcon size={size}>
      <path d='M12 3c3 2 5 5 5 9l-2 3H9l-2-3c0-4 2-7 5-9z' />
      <circle cx='12' cy='10' r='1.6' />
      <path d='M9 15l-2 4M15 15l2 4' />
    </LineIcon>
  )
}

/** A page with a folded corner. */
export function DocumentIcon ({ size }: IconProps): JSX.Element {
  return (
    <LineIcon size={size}>
      <path d='M6 3.5h8l4 4V20.5H6z' />
      <path d='M14 3.5v4.5h4M9 12.5h6M9 16h4' />
    </LineIcon>
  )
}

/** A globe. */
export function GlobeIcon ({ size }: IconProps): JSX.Element {
  return (
    <LineIcon size={size}>
      <circle cx='12' cy='12' r='8.5' />
      <ellipse cx='12' cy='12' rx='3.6' ry='8.5' />
      <path d='M3.5 12h17' />
    </LineIcon>
  )
}

/** A shield with a check. */
export function ShieldIcon ({ size }: IconProps): JSX.Element {
  return (
    <LineIcon size={size}>
      <path d='M12 3l7 3v5c0 5-3 8-7 10c-4-2-7-5-7-10V6z' />
      <path d='M8.5 12l2.5 2.5l4.5-5' />
    </LineIcon>
  )
}

/** A heart. */
export function HeartIcon ({ size }: IconProps): JSX.Element {
  return (
    <LineIcon size={size}>
      <path d='M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.6-7 10-7 10z' />
    </LineIcon>
  )
}

/** What a product is made of: a server, a window, a phone. */
export type SurfaceKind = 'backend' | 'frontend' | 'mobile'

/** The icon of one surface of a product, drawn on a 30 x 30 grid centred on the origin. */
export function SurfaceIcon ({ kind }: { kind: SurfaceKind }): JSX.Element {
  return (
    <svg width='30' height='30' viewBox='-15 -15 30 30' aria-hidden='true'>
      <g className='ic'>
        {kind === 'backend' && (
          <>
            <rect x='-10' y='-11' width='20' height='9' rx='2.5' />
            <rect x='-10' y='2' width='20' height='9' rx='2.5' />
            <path d='M-6 -6.5h.01M-6 6.5h.01' />
          </>
        )}
        {kind === 'frontend' && (
          <>
            <rect x='-11' y='-8.5' width='22' height='17' rx='3' />
            <path d='M-11 -3H11' />
          </>
        )}
        {kind === 'mobile' && (
          <>
            <rect x='-6.5' y='-10.5' width='13' height='21' rx='3.2' />
            <path d='M-2 7.5H2' />
          </>
        )}
      </g>
    </svg>
  )
}

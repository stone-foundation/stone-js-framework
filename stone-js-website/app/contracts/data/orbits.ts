/** The three colours of the atom's particles, as the CSS variables of the palette. */
export type ParticleTone = 'braise' | 'cuivre' | 'gres'

/** A bead on an orbit. */
export interface OrbitDot {
  /** Angle on the orbit, in degrees. */
  angle: number
  /** Distance from the nucleus, in px (a little off the ring, on purpose). */
  radius: number
  /** Diameter, in px. */
  size: number
  tone: ParticleTone
}

/** A grain of dust drifting around the whole atom. */
export interface DustGrain extends OrbitDot {
  opacity: number
  /** Seconds. The twinkle starts that far in the past, so the grains are not in step. */
  delay: number
  /** Seconds, one twinkle. */
  duration: number
}

/** One of the two layers of dust, turning slowly in opposite directions. */
export interface DustLayer {
  id: 'd1' | 'd2'
  grains: readonly DustGrain[]
}

/** A chip riding an orbit: a name the atom can collapse into. */
export interface Electron {
  name: string
  /** Angle on the orbit, in degrees. */
  angle: number
  /** CSS duration of one flicker. */
  flicker: string
  /** CSS delay before the first flicker. */
  delay: string
}

export interface Orbit {
  id: 'o1' | 'o2' | 'o3'
  /** Radius of the ring the chips sit on, in px. */
  radius: number
  electrons: readonly Electron[]
  dots: readonly OrbitDot[]
}

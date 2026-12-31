/**
 * The orbits that turn behind the manifesto: rings around the mark, each carrying a few bodies. Geometry only.
 * Coordinates are in the artwork's own 800 x 800 space, with the mark at its centre.
 */
export interface OrbitBody {
  x: number
  y: number
  radius: number
  /** A lit body: ember coloured, with a halo. */
  hot?: boolean
}

export interface Orbit {
  /** The radius of the ring. */
  radius: number
  /** The dash pattern of the ring. */
  dash: string
  opacity: number
  /** How long one turn takes, in seconds. */
  seconds: number
  /** The ring turns the other way. */
  reverse?: boolean
  bodies: readonly OrbitBody[]
}

export const MANIFESTO_ORBITS: readonly Orbit[] = [
  {
    radius: 370,
    dash: '2 9',
    opacity: 0.34,
    seconds: 160,
    bodies: [
      { x: 747.7, y: 526.5, radius: 5 },
      { x: 52.3, y: 273.5, radius: 4 }
    ]
  },
  {
    radius: 300,
    dash: '1 7',
    opacity: 0.42,
    seconds: 120,
    reverse: true,
    bodies: [
      { x: 207.2, y: 629.8, radius: 5, hot: true },
      { x: 550.0, y: 140.2, radius: 4 },
      { x: 695.4, y: 347.9, radius: 3 }
    ]
  },
  {
    radius: 228,
    dash: '3 8',
    opacity: 0.5,
    seconds: 90,
    bodies: [
      { x: 514.0, y: 597.5, radius: 5 },
      { x: 286.0, y: 202.5, radius: 6, hot: true }
    ]
  },
  {
    radius: 156,
    dash: '1 6',
    opacity: 0.6,
    seconds: 70,
    reverse: true,
    bodies: [
      { x: 553.6, y: 427.1, radius: 4 },
      { x: 246.4, y: 372.9, radius: 4 }
    ]
  }
]

/** The three terms of the equation under the quote. What each one says is a word, keyed by the same id. */
export interface Term {
  id: 'domain' | 'context' | 'resolution'
  /** What comes after it in the equation, if anything. */
  operator?: string
  /** The last term is lit. */
  hot?: boolean
}

export const TERMS: readonly Term[] = [
  { id: 'domain', operator: '×' },
  { id: 'context', operator: '→' },
  { id: 'resolution', hot: true }
]

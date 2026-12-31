/**
 * The doorway scene that closes the page: the motes drifting behind the call to action, and the sparks around the mark.
 * Both are geometry, not words. They were scattered once and then frozen, so the server and the browser draw the same thing.
 */

/** The colour of a mote: a CSS custom property of the palette. */
export type MoteTone = 'gres' | 'cuivre' | 'braise'

/** A speck of dust: position in percent of the section, size in px, opacity, then its animation (delay, then duration, in seconds). */
export type Mote = readonly [left: number, top: number, size: number, tone: MoteTone, opacity: number, delay: number, duration: number]

export const MOTES: readonly Mote[] = [
  [4.9, 41.7, 2.5, 'gres', 0.4, -0.3, 5.8],
  [73, 57.3, 2.8, 'cuivre', 0.4, -2.9, 2.8],
  [28.4, 88, 2.6, 'gres', 0.6, -3.1, 5.3],
  [3.5, 17.3, 3.1, 'gres', 0.3, -2.8, 3.5],
  [98.3, 81.9, 1.8, 'gres', 0.6, -3.5, 3.7],
  [83.5, 0.8, 2, 'cuivre', 0.4, -0.2, 4.1],
  [81.7, 53.8, 3, 'gres', 0.4, -0.6, 5.9],
  [27, 80, 2.6, 'gres', 0.4, -3.5, 5.3],
  [86.5, 22.4, 3, 'cuivre', 0.6, -1.5, 5.4],
  [83.9, 53.3, 1.4, 'cuivre', 0.6, -1.9, 4.2],
  [60.2, 46.4, 2.2, 'cuivre', 0.5, -2, 4.5],
  [46.5, 45.4, 1.6, 'gres', 0.6, -2.3, 3],
  [91.3, 36.5, 1.9, 'braise', 0.3, -1.3, 4.7],
  [7.2, 70.3, 2.1, 'cuivre', 0.4, -2.3, 4.1],
  [47, 34.8, 2, 'gres', 0.6, -2.7, 2.6],
  [83.7, 49.3, 2.5, 'braise', 0.5, -1.6, 3.5],
  [2, 66.6, 1.6, 'cuivre', 0.5, -0.9, 5.6],
  [2.5, 25.4, 2.7, 'cuivre', 0.4, -2.4, 3.3],
  [34.4, 48.4, 3, 'cuivre', 0.6, -0.6, 4.5],
  [74.9, 31.4, 2, 'gres', 0.3, -2, 3.1],
  [98.3, 10.1, 2.2, 'gres', 0.5, -1.1, 2.9],
  [80.5, 16.4, 1.3, 'braise', 0.5, -1.8, 5.4],
  [20.6, 32.4, 2.2, 'cuivre', 0.4, -2.2, 3.9],
  [47.6, 66.8, 1.4, 'braise', 0.4, -2.1, 5.1],
  [75.6, 23.7, 2.2, 'braise', 0.5, -1, 3.6],
  [17.3, 85.1, 1.8, 'gres', 0.4, -0.1, 5.9],
  [27.8, 68.5, 1.8, 'braise', 0.5, -2.5, 3.3],
  [45.4, 20.4, 2.9, 'cuivre', 0.3, -3.9, 3.8],
  [1.5, 52.6, 1.5, 'braise', 0.5, -2.8, 5.8],
  [78.8, 66.9, 3, 'gres', 0.6, -2.1, 2.7],
  [0.5, 19.1, 1.2, 'gres', 0.3, -3.8, 4.5],
  [3.7, 55.9, 3.1, 'cuivre', 0.3, -1.5, 3.9],
  [4.3, 89.9, 2.5, 'braise', 0.5, -0.7, 3.2],
  [22.2, 47.5, 2.9, 'gres', 0.4, -1.3, 3.1]
]

/** The two kinds of spark around the mark, as the stylesheet names them (`sp-g` and `sp-r`). */
export type SparkKind = 'g' | 'r'

/** A spark: position and radius in the scene's own coordinates, its kind and its opacity. */
export type Spark = readonly [x: number, y: number, radius: number, kind: SparkKind, opacity: number]

export const SPARKS: readonly Spark[] = [
  [267.5, 147.5, 1.3, 'g', 0.5],
  [488.2, 287.1, 1.4, 'g', 0.7],
  [150.7, 112.3, 1.9, 'r', 0.3],
  [499.7, 68.1, 1.8, 'g', 0.2],
  [294.6, 76.2, 1.8, 'g', 0.3],
  [381, 265.5, 2.4, 'g', 0.6],
  [148.1, 109.8, 1.5, 'r', 0.6],
  [264.1, 128.2, 2.5, 'g', 0.7],
  [210.9, 285.4, 2.5, 'g', 0.6],
  [121.3, 155.6, 0.9, 'r', 0.6],
  [248.2, 259.2, 1.3, 'r', 0.6],
  [464.1, 11.6, 0.8, 'r', 0.3],
  [349, 248.1, 1.3, 'g', 0.3],
  [492.6, 320.5, 1.3, 'r', 0.2],
  [101.5, 250.4, 2.3, 'g', 0.4],
  [211.8, 74, 1.6, 'g', 0.3],
  [241.9, 53.4, 1.8, 'g', 0.2],
  [327.4, 300.1, 1.4, 'g', 0.6],
  [221.5, 65, 2.1, 'g', 0.5],
  [509.2, 152.4, 0.9, 'g', 0.2],
  [386.4, 9.2, 2.1, 'g', 0.4],
  [305.3, 279.5, 1.2, 'g', 0.5],
  [283.9, 207.2, 2.4, 'r', 0.6],
  [255.5, 244.6, 1.9, 'g', 0.5],
  [374.7, 274.9, 1.6, 'g', 0.4],
  [87.8, 65, 1.2, 'g', 0.2],
  [410.9, 134.4, 2.5, 'r', 0.6],
  [264.4, 35.6, 1.4, 'g', 0.3],
  [265.4, 22.3, 1.1, 'g', 0.8],
  [356.1, 296.9, 1.6, 'g', 0.4],
  [249.8, 48.7, 1.3, 'g', 0.5],
  [352.6, 13.9, 2.3, 'g', 0.5],
  [459.3, 198.4, 2.2, 'g', 0.4],
  [229.9, 175.9, 2.2, 'g', 0.3],
  [339.8, 239.9, 2, 'g', 0.4],
  [408.3, 253.9, 1.2, 'g', 0.7],
  [395.7, 251, 1.7, 'g', 0.5],
  [115.1, 249.7, 2.4, 'r', 0.8],
  [130.6, 204.5, 1.8, 'g', 0.5],
  [336, 40.6, 2.3, 'r', 0.5]
]

/**
 * The four promises under the final call to action, in order. What each one says is a word,
 * keyed by the same id in the `landing-finale` catalog.
 */
export const FINALE_STEPS = ['write', 'run', 'verify', 'free'] as const
export type FinaleStep = typeof FINALE_STEPS[number]

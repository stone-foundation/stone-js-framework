/**
 * Where the public API of Stone.js stands, as far as a visitor is concerned. It is worked out from the version published on npm
 * (`app.version`) and published on the Blueprint as `app.stability`, so every sentence that speaks about stability is chosen by
 * the same fact.
 *
 * - `unfrozen`: before 0.9.0. The API can still move, and a patch release may change behaviour.
 * - `frozen`: from 0.9.0 to 1.0.0 (excluded). The API is frozen, only fixes are published, and 1.0.0 will be the stable version.
 * - `stable`: from 1.0.0. Semantic versioning applies.
 */
export type Stability = 'unfrozen' | 'frozen' | 'stable'

/** The states, in the order a release goes through them. The catalogs that vary by stability give one entry per state. */
export const STABILITY_STATES: readonly Stability[] = ['unfrozen', 'frozen', 'stable']

/** A text that says one thing in each state, as a catalog holds it. */
export type ByStability<T = string> = Record<Stability, T>

// Pure on purpose: no React, no container, no import that survives compilation. `scripts/stability.test.mjs` runs this very
// function, so what the site says about stability is what the test proves.
import type { ByStability, Stability } from '../contracts/config/stability'

/** The first version that freezes the public API. */
const FREEZE: readonly number[] = [0, 9, 0]

/** The first stable version. */
const STABLE: readonly number[] = [1, 0, 0]

/** A version as `major.minor.patch` with an optional pre-release suffix, or `undefined` when it is not one. */
function read (version: string): { numbers: number[], preRelease: boolean } | undefined {
  const match = /^(\d+)\.(\d+)\.(\d+)(-[0-9A-Za-z][0-9A-Za-z.-]*)?(\+[0-9A-Za-z.-]+)?$/.exec(version)
  if (match === null) return undefined
  return { numbers: [Number(match[1]), Number(match[2]), Number(match[3])], preRelease: match[4] !== undefined }
}

/** Whether a version comes before a milestone: a pre-release of the milestone (`1.0.0-rc.1`) comes before it. */
function precedes (parsed: { numbers: number[], preRelease: boolean }, milestone: readonly number[]): boolean {
  const difference = parsed.numbers[0] - milestone[0] || parsed.numbers[1] - milestone[1] || parsed.numbers[2] - milestone[2]
  return difference < 0 || (difference === 0 && parsed.preRelease)
}

/**
 * What the API promises at a version: not frozen before 0.9.0, frozen from 0.9.0 until 1.0.0, stable from 1.0.0.
 *
 * A version nobody can read (an empty string, `latest`, `1.0`) is answered with the most cautious state, `unfrozen`: a page
 * that cannot tell must never promise more than it knows. A pre-release comes before the version it leads to, so `1.0.0-rc.1`
 * is still `frozen` and `0.9.0-rc.1` is still `unfrozen`.
 *
 * @param version - The version published on npm.
 * @returns The state of the API.
 */
export function stabilityOf (version: string): Stability {
  const parsed = read(version)
  if (parsed === undefined || precedes(parsed, FREEZE)) return 'unfrozen'
  return precedes(parsed, STABLE) ? 'frozen' : 'stable'
}

/** Whether a catalog value gives one text per state: an object that holds the three. */
export function isByStability (value: unknown): value is ByStability<unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) &&
    ['unfrozen', 'frozen', 'stable'].every((state) => state in value)
}

/**
 * The text a catalog gives for a state. A value that is not an object keyed by state (a plain string) is the same in every state
 * and comes back as it is, so a catalog says the things that vary by version and only those.
 *
 * @param value - A plain value, or `{ unfrozen, frozen, stable }`.
 * @param state - The state of the API.
 * @returns What a visitor reads in that state.
 */
export function choose<T> (value: T | ByStability<T>, state: Stability): T {
  return isByStability(value) ? (value as ByStability<T>)[state] : value as T
}

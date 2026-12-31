/** How a figure is written: a plain number, or a percentage, in the visitor's language. */
export type StatFormat = 'number' | 'percent'

/** One figure of the "Trust" band. What it counts is a word (`stats.<id>` in the `landing-proof` catalog), the figure is a fact. */
export interface Stat {
  id: string
  value: number
  format: StatFormat
}

/** The `@stone-js/*` packages published from the monorepo. Also quoted in the "Then build" band. */
export const PACKAGE_COUNT = 54

/**
 * Where each figure comes from. These are constants on purpose: nothing here is computed at render time.
 *
 * - packages: the `@stone-js/*` packages published from the monorepo, counted on 2026-12-26 as the `stone-js` and
 *   `stone-js-*` directories under the repo root whose `package.json` has a name in the `@stone-js` scope and is not
 *   `"private": true` (56 directories carry the scope; `@stone-js/lab` and `@stone-js/website` are private and not
 *   published). Update it when a package is added or removed.
 * - targets: the fifteen deploy targets listed in the "Which platforms can I deploy to?" answer of the FAQ (Node, AWS
 *   Lambda, Google Cloud Functions, Azure Functions, Alibaba, Tencent, Cloudflare, Deno, Bun, Vercel, Netlify, browser,
 *   React Native, command line, MCP agents). It is an editorial count, not derived from the repo.
 * - paradigms: the declarative (decorators) and the imperative (`define*` helpers) styles, at parity (CLAUDE.md,
 *   "Double paradigme à parité"). It is a design fact, not a measure.
 * - coverage: the lowest coverage gate any package enforces, stated as a floor. Every package runs its tests with a
 *   threshold (the shared default in `vitest.config.base.mjs` is 90 on statements, branches, functions and lines; a few
 *   packages set their own, the lowest being 86 on branches or functions on 2026-12-26). 80 is therefore true of every
 *   package with margin, and checkable in the open. Re-read the gates before raising it.
 */
export const STATS: readonly Stat[] = [
  { id: 'packages', value: PACKAGE_COUNT, format: 'number' },
  { id: 'targets', value: 15, format: 'number' },
  { id: 'paradigms', value: 2, format: 'number' },
  { id: 'coverage', value: 0.8, format: 'percent' }
]

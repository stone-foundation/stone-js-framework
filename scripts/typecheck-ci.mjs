#!/usr/bin/env node
/**
 * Type-check every package the way an editor sees it: `tsc --noEmit -p tsconfig.json`, which, unlike
 * the build's `tsconfig.build.json`, also covers `tests/`.
 *
 * Nothing else looks there. Rollup only follows `src/`, `ts-standard` lints `src` and does not fail
 * on a type error, and Vitest strips types without reading them, so a test file could stop
 * compiling and stay green everywhere. This is that gate.
 *
 * Run after a build: some packages read the `dist/*.d.ts` of their workspace dependencies, the same
 * constraint that makes lint wait for the build. `pnpm run build:ci && pnpm run typecheck:ci`.
 *
 * Which packages are checked mirrors `build:ci` and `lint:ci`: no website, no lab applications, no
 * starters. `stone-js/` (`@stone-js/create`) is plain JavaScript with no tsconfig, so it is not a
 * target either.
 */
import { spawn } from 'node:child_process'
import { existsSync, readdirSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { availableParallelism } from 'node:os'
import { join, resolve } from 'node:path'

/** Left out of `build:ci` and `lint:ci` too: not framework packages. */
const OUT_OF_SCOPE = new Set(['stone-js-website', 'stone-js-lab', 'stone-js-starters', 'stone-js-blog-starters'])

/**
 * Packages whose tests do not type-check yet, with the number of errors recorded on the day they
 * were listed and why they were left rather than fixed. An entry is not an exemption: the package is
 * still type-checked on every run, and the run FAILS when its error count goes up (a new type error
 * must not hide behind an old one) or drops to zero (the entry is stale, delete it). When the count
 * only goes down, the run passes and says so: lower the number.
 *
 * Add nothing here without a reason a reviewer can check; the goal of this list is to be empty.
 */
const KNOWN_FAILURES = new Map([
  // Four causes, all in `tests/`, none of them touching what the package ships. Method decorators
  // are typed with the legacy signature on purpose (#266), so `tsc` rejects every `@Decorator()` on a
  // method (TS1241 + TS1270, two errors per use): a package either suppresses each use on a line of
  // its own, as `stone-js-auth` does, or leaves them here. The other three are a `getBlueprint()`
  // result read as `{}` (fix: `getBlueprint<any, any>(...)`), an option a test passes that the type
  // does not declare, and a mock that does not fit the type it stands in for.
  ['stone-js-authz', { errors: 18, reason: '5 decorator uses (10 errors, #266), `{ strict }` not declared by `AuthzDecoratorOptions` (3), a `getBlueprint()` result read as `{}` (4), a `Post` that is not a `Subject` (1)' }],
  ['stone-js-rate-limit', { errors: 22, reason: '7 decorator uses (14 errors, #266), a `getBlueprint()` result read as `{}` (8)' }],
  ['stone-js-resources', { errors: 22, reason: '5 decorator uses (10 errors, #266), `getBlueprint()` results read as `{}` or `undefined` (5), `ResourceDefinition` mocks that do not fit (3), untyped `ctx` (2), `unknown` where a `BindingValue` is expected (2)' }],
  ['stone-js-validation', { errors: 21, reason: '5 decorator uses (10 errors, #266), `{ abortEarly }` not declared by `ValidationDecoratorOptions` (3), results read as `unknown` or `undefined` (5), and tests that name types the package no longer has: `ValidationSchema` is not exported by `src/declarations`, `NativeSchema` is undefined (3). Those need a decision on the test, not a cast' }],
  // Not decorators: tests that no longer match the source they exercise.
  ['stone-js-cli', { errors: 15, reason: 'a top-level `await` in a file with no import or export (`cliVersion.spec.ts`), `ReactBuilderConsole` and `ServerBuilderConsole` used but never defined (`ListCommand.spec.ts`), and mocks that do not fit their type, across 7 files' }],
  ['stone-js-use-react-native', { errors: 20, reason: '`ReactNativeAdapterResponseBuilder` has no `effects` (9 uses), an empty `{}` passed as a blueprint (7), `ScreenStack | undefined` (4)' }],
  // Not a test at all: the fix is a package.json change and a lockfile change.
  ['stone-js-use-react-core', { errors: 1, reason: 'a test imports `@stone-js/browser-adapter`, which the package does not declare; the fix is a `workspace:*` devDependency and the lockfile that goes with it' }]
])

const ERROR = /error TS\d+/g
const root = resolve('.')

const packages = readdirSync(root)
  .filter((dir) => dir.startsWith('stone-js-') && !OUT_OF_SCOPE.has(dir))
  .filter((dir) => statSync(join(root, dir)).isDirectory() && existsSync(join(root, dir, 'tsconfig.json')))
  .sort()

/** Runs the package's own TypeScript on its own `tsconfig.json`; resolves with the output and the error count. */
const check = (dir) => new Promise((done) => {
  const cwd = join(root, dir)
  const tsc = createRequire(join(cwd, 'package.json')).resolve('typescript/bin/tsc')
  let output = ''
  const child = spawn(process.execPath, [tsc, '--noEmit', '-p', 'tsconfig.json'], { cwd })
  child.stdout.on('data', (chunk) => { output += chunk })
  child.stderr.on('data', (chunk) => { output += chunk })
  child.on('close', (code) => done({ dir, code, output, errors: (output.match(ERROR) ?? []).length }))
})

const results = []
const queue = [...packages]
const worker = async () => { for (let dir = queue.shift(); dir; dir = queue.shift()) results.push(await check(dir)) }
const started = Date.now()
await Promise.all(Array.from({ length: Math.min(4, availableParallelism()) }, worker))

const problems = []
const report = (dir, output, problem) => { problems.push(`${dir}: ${problem}`); console.error(`\n--- ${dir} ---\n${output.trim()}`) }
for (const { dir, code, output, errors } of results.sort((a, b) => a.dir.localeCompare(b.dir))) {
  const known = KNOWN_FAILURES.get(dir)
  if (known === undefined) {
    if (code !== 0) report(dir, output, `${errors} type error(s)`)
  } else if (code === 0) {
    problems.push(`${dir}: type-checks clean, so its KNOWN_FAILURES entry is stale: delete it`)
  } else if (errors === 0 || errors > known.errors) {
    report(dir, output, `${errors} type error(s), ${known.errors} recorded in KNOWN_FAILURES`)
  } else if (errors < known.errors) {
    console.warn(`${dir}: ${errors} type error(s), down from ${known.errors} recorded in KNOWN_FAILURES: lower the number`)
  }
}

const stillBroken = [...KNOWN_FAILURES.keys()].filter((dir) => results.some((result) => result.dir === dir && result.code !== 0))
console.log(`\nType-checked ${packages.length} packages in ${((Date.now() - started) / 1000).toFixed(1)}s` +
  (stillBroken.length > 0 ? `, ${stillBroken.length} with known failures (see KNOWN_FAILURES): ${stillBroken.join(', ')}` : ''))

if (problems.length > 0) {
  console.error(`\n${problems.length} package(s) do not type-check:\n  ${problems.join('\n  ')}`)
  process.exit(1)
}

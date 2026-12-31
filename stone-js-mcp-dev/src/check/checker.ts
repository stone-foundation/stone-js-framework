import { didYouMean } from './similar'
import { contextReader } from '../appContext'
import { listRoutes } from '../introspection'
import type { BootFailure, CheckProject, CheckRule, CheckSnapshot, Finding, Severity } from './declarations'
import { KNOWN_NESTED_KEYS, KNOWN_ROUTE_OPTIONS, KNOWN_STONE_KEYS, MODULE_ACTIVATIONS } from './catalog'

/** The page that explains the Blueprint, where every `stone.*` key is described. */
const DOCS_BLUEPRINT = '/docs/foundations/blueprint'
/** The pages a finding points at. */
const DOCS_ADAPTERS = '/docs/foundations/adapters'
const DOCS_ROUTES = '/docs/routing/definitions'
const DOCS_HANDLERS = '/docs/essentials/event-handlers'
const DOCS_TROUBLESHOOTING = '/docs/start/troubleshooting'
const DOCS_TESTING = '/docs/extensions/testing'

/** The order findings are listed in: what stops the application first. */
const RANK: Record<Severity, number> = { error: 0, warning: 1, info: 2 }

/** Whether a value says something: not absent, not empty. */
const isFilled = (value: unknown): boolean => value !== undefined && value !== null && value !== ''

/** The `stone` configuration of a snapshot, or an empty record when the build never got one. */
const stoneOf = (snapshot: CheckSnapshot): Record<string, unknown> => snapshot.context?.stone ?? {}

/** The adapters an application registered. */
const adaptersOf = (snapshot: CheckSnapshot): Array<Record<string, unknown>> => {
  const adapters = stoneOf(snapshot).adapters
  return Array.isArray(adapters) ? adapters.filter((adapter): adapter is Record<string, unknown> => typeof adapter === 'object' && adapter !== null) : []
}

/** Two or more items as one phrase: `a and b`, `a, b and c`. */
const phrase = (items: string[]): string => `${items.slice(0, -1).join(', ')} and ${String(items.at(-1))}`

/** A list of places as one `where`, short enough to read. */
const places = (items: string[]): string => items.length <= 3 ? items.join(', ') : `${items.slice(0, 3).join(', ')} and ${String(items.length - 3)} more`

/** The platform an adapter names, or a phrase for one that names none (or names it with something that is not text). */
const platformName = ({ platform }: Record<string, unknown>): string =>
  typeof platform === 'string' || typeof platform === 'number' || typeof platform === 'boolean' || typeof platform === 'bigint'
    ? String(platform)
    : 'an adapter with no platform'

/** What an error says about where it is and what to read, as text. */
const hint = (failure: BootFailure, key: 'docs' | 'where', fallback: string): string => {
  const value = failure.metadata?.[key]
  return typeof value === 'string' && value.length > 0 ? value : fallback
}

/**
 * The application registers no adapter, so there is nothing to start it with.
 *
 * Needs the whole blueprint: an adapter is added by a middleware, and a build that stopped halfway
 * has not run them all.
 */
const noAdapter: CheckRule = (snapshot) => {
  if (!snapshot.complete || snapshot.context === undefined || adaptersOf(snapshot).length > 0) { return [] }

  return [{
    code: 'STONE_CHECK_NO_ADAPTER',
    severity: 'error',
    message: 'The application registers no adapter, so nothing can start it: an adapter is what turns a platform\'s events into Stone.js events.',
    fix: 'Add the adapter of the platform you run on, for example `@NodeHttp()` from `@stone-js/node-http-adapter` on the application class (or `nodeHttpAdapterBlueprint` with `define*`).',
    docs: DOCS_ADAPTERS,
    where: 'stone.adapters'
  }]
}

/** Several adapters are registered and none is marked as the one to run, so none gets selected. */
const noDefaultAdapter: CheckRule = (snapshot) => {
  const adapters = adaptersOf(snapshot)
  const selected = stoneOf(snapshot).adapter as Record<string, unknown> | undefined

  if (!snapshot.complete || adapters.length < 2 || isFilled(selected?.resolver)) { return [] }

  const platforms = adapters.map(platformName)

  return [{
    code: 'STONE_CHECK_NO_DEFAULT_ADAPTER',
    severity: 'error',
    message: `${String(adapters.length)} adapters are registered (${phrase(platforms)}) and none is the default, so none is selected and the application cannot start.`,
    fix: 'Mark exactly one adapter as the default, for example `@NodeHttp({ default: true })`.',
    docs: DOCS_ADAPTERS,
    where: 'stone.adapters'
  }]
}

/** The finding for a key that looks like a misspelling of another. */
function misspeltKey (written: string, meant: string): Finding {
  return {
    code: 'STONE_CHECK_UNKNOWN_KEY',
    severity: 'warning',
    message: `\`${written}\` is not a Stone.js setting, so it is set and never read. Did you mean \`${meant}\`?`,
    fix: `Rename \`${written}\` to \`${meant}\`.`,
    docs: DOCS_BLUEPRINT,
    where: written
  }
}

/**
 * A `stone.*` setting that nobody reads, and that is one slip away from one somebody does.
 *
 * A misspelt key is not an error anywhere: the blueprint is a free-form tree, so `stone.kernal` is set
 * and never read, and the application runs without the setting the developer believes is on. Only a
 * word that is close to a known one is reported, because a key the framework has never heard of is
 * usually somebody's own.
 */
const unknownKey: CheckRule = (snapshot) => {
  const stone = stoneOf(snapshot)
  const findings: Finding[] = []

  for (const key of Object.keys(stone)) {
    const meant = didYouMean(key, KNOWN_STONE_KEYS)

    if (meant !== undefined) { findings.push(misspeltKey(`stone.${key}`, `stone.${meant}`)) }
  }

  for (const [namespace, known] of Object.entries(KNOWN_NESTED_KEYS)) {
    const nested = stone[namespace]

    if (typeof nested !== 'object' || nested === null || Array.isArray(nested)) { continue }

    for (const key of Object.keys(nested)) {
      const meant = didYouMean(key, known)

      if (meant !== undefined) { findings.push(misspeltKey(`stone.${namespace}.${key}`, `stone.${namespace}.${meant}`)) }
    }
  }

  return findings
}

/**
 * A route option that is not one anybody reads, one slip away from one somebody does.
 *
 * A route carries whatever a module declares on it, so an option nobody reads raises no error: a
 * route with `validate: schema` is not validated, and answers 200 to a body the schema would refuse.
 */
const routeOptionTypo: CheckRule = (snapshot) => {
  if (snapshot.context === undefined) { return [] }

  const found = new Map<string, { meant: string, routes: string[] }>()

  for (const route of listRoutes(contextReader(snapshot.context))) {
    if (typeof route.options !== 'object' || route.options === null) { continue }

    for (const key of Object.keys(route.options)) {
      const meant = didYouMean(key, KNOWN_ROUTE_OPTIONS)

      if (meant === undefined) { continue }

      const entry = found.get(key) ?? { meant, routes: [] }
      entry.routes.push(`${String(route.method)} ${String(route.path)}`)
      found.set(key, entry)
    }
  }

  return [...found].map(([key, { meant, routes }]): Finding => ({
    code: 'STONE_CHECK_ROUTE_OPTION_TYPO',
    severity: 'warning',
    message: `The route option \`${key}\` is not one any module reads, so it does nothing. Did you mean \`${meant}\`?`,
    fix: `Rename the route option \`${key}\` to \`${meant}\`.`,
    docs: DOCS_ROUTES,
    where: places(routes)
  }))
}

/**
 * A route definition that has no path, which the router drops without a word.
 *
 * It is not an error anywhere, and that is what makes it costly: a group or a route with no `path` is
 * skipped when the routes are built, and everything inside the group goes with it.
 */
const routeWithoutPath: CheckRule = (snapshot) => {
  const router = stoneOf(snapshot).router as { definitions?: unknown } | undefined
  const lost: string[] = []

  const visit = (definitions: unknown, trail: string): void => {
    for (const [index, definition] of [definitions].flat(2).entries()) {
      if (typeof definition !== 'object' || definition === null) { continue }

      const record = definition as Record<string, unknown>
      const label = `${trail}[${String(index)}]`

      if (![record.path].flat().some(isFilled)) {
        lost.push(typeof record.name === 'string' && record.name.length > 0 ? `${label} (${record.name})` : label)
      } else {
        visit(record.children, `${label}.children`)
      }
    }
  }

  visit(router?.definitions, 'stone.router.definitions')

  return lost.length === 0
    ? []
    : [{
        code: 'STONE_CHECK_ROUTE_WITHOUT_PATH',
        severity: 'error',
        message: `${String(lost.length)} route definition(s) declare no \`path\`, and the router drops a definition with no path together with everything inside it, without an error.`,
        fix: 'Give every route and every group a `path`, or remove the definition that was meant to be one.',
        docs: DOCS_ROUTES,
        where: places(lost)
      }]
}

/**
 * A module the project depends on that the application never turns on.
 *
 * Installing a module does nothing by itself: it joins the application through its decorator or its
 * blueprint, and each leaves one mark in the blueprint. An installed module that left none is
 * the commonest way an assistant "adds" a feature that then silently does not exist.
 */
const moduleNotActivated: CheckRule = (snapshot, project) => {
  if (!snapshot.complete || snapshot.context === undefined || project.packageJson === undefined) { return [] }

  const stone = stoneOf(snapshot)
  const platforms = new Set(adaptersOf(snapshot).map((adapter) => adapter.platform))

  const dependencies = project.packageJson.dependencies

  return MODULE_ACTIVATIONS
    .filter((module) => module.package in dependencies)
    .filter((module) => 'namespace' in module.leaves ? stone[module.leaves.namespace] === undefined : !platforms.has(module.leaves.platform))
    .map((module): Finding => ({
      code: 'STONE_CHECK_MODULE_NOT_ACTIVATED',
      severity: 'warning',
      message: `\`${module.package}\` is in your dependencies but the application never turns it on, so nothing it provides is there.`,
      fix: `Add \`${module.decorator}\` from \`${module.package}\` to the application class, or \`${module.blueprint}\` to your blueprint.`,
      docs: module.docs,
      where: `package.json (${module.package})`
    }))
}

/** What to do about each error the build can stop with, by the code the error carries. */
const BOOT_FAILURES: Record<string, (failure: BootFailure) => Omit<Finding, 'severity'>> = {
  STONE_ROUTER_DUPLICATE_ROUTE: (failure) => ({
    code: 'STONE_CHECK_DUPLICATE_ROUTE',
    message: failure.message,
    fix: 'Change the path, the method or the domain of one of the two routes the message names, or delete the one you did not mean to declare.',
    docs: hint(failure, 'docs', DOCS_ROUTES),
    where: hint(failure, 'where', 'stone.router.definitions')
  }),
  STONE_ROUTER_NO_HANDLER: (failure) => ({
    code: 'STONE_CHECK_ROUTE_WITHOUT_HANDLER',
    message: failure.message,
    fix: `Give the route ${hint(failure, 'where', 'that has none')} a handler (a controller action or a function), or a \`redirect\` target.`,
    docs: hint(failure, 'docs', DOCS_ROUTES),
    where: hint(failure, 'where', 'stone.router.definitions')
  }),
  STONE_NO_EVENT_HANDLER: (failure) => ({
    code: 'STONE_CHECK_NO_EVENT_HANDLER',
    message: failure.message,
    fix: 'Declare one main event handler: a class with a `handle` method under `@StoneApp()`, or a function set on `stone.kernel.eventHandler`.',
    docs: hint(failure, 'docs', DOCS_HANDLERS),
    where: hint(failure, 'where', 'stone.kernel.eventHandler')
  }),
  STONE_LEGACY_DECORATORS: (failure) => ({
    code: 'STONE_CHECK_LEGACY_DECORATORS',
    message: failure.message,
    fix: 'Keep `experimentalDecorators: true` in tsconfig.json for the type checker, and make every transformer emit 2023-11 decorators: `stone test` for the tests, Babel `@babel/plugin-proposal-decorators` at `version: "2023-11"` for the build.',
    docs: hint(failure, 'docs', DOCS_TROUBLESHOOTING),
    where: hint(failure, 'where', 'a decorator')
  })
}

/**
 * The application could not be assembled, and the error that stopped it says why.
 *
 * Whatever the framework refuses to start on is found here by actually trying: a rule that guessed
 * at a duplicate route would disagree with the router about what a duplicate is, and this cannot.
 */
const couldNotBeAssembled: CheckRule = (snapshot) => {
  const failure = snapshot.failure

  if (failure === undefined) { return [] }

  // An own entry only: `constructor` or `__proto__` is a member of every object, not a code we know.
  const known = failure.code !== undefined && Object.hasOwn(BOOT_FAILURES, failure.code) ? BOOT_FAILURES[failure.code] : undefined

  if (known !== undefined) { return [{ ...known(failure), severity: 'error' }] }

  return [{
    code: 'STONE_CHECK_BOOT_FAILED',
    severity: 'error',
    message: `The application could not be assembled: ${failure.message}`,
    fix: 'Fix the error the message names, then run `stone check` again.',
    docs: hint(failure, 'docs', DOCS_TROUBLESHOOTING),
    where: hint(failure, 'where', failure.name)
  }]
}

/** The build stopped before the blueprint was whole, so the rules that need the whole of it did not run. */
const incomplete: CheckRule = (snapshot) => snapshot.failure === undefined || snapshot.complete
  ? []
  : [{
      code: 'STONE_CHECK_INCOMPLETE',
      severity: 'info',
      message: 'The application could not be assembled, so the checks that need the whole blueprint (adapters, installed modules) were skipped.',
      fix: 'Fix the error above, then run `stone check` again to get the rest.',
      docs: DOCS_TROUBLESHOOTING,
      where: 'stone check'
    }]

/**
 * Decorators are used and `tsconfig.json` does not set `experimentalDecorators: true`.
 *
 * The flag is for the type checker alone: Stone.js types its decorators with the legacy signatures
 * and runs on 2023-11 either way, so without the flag `tsc` rejects every `@Get(...)`.
 */
const tsconfigDecorators: CheckRule = (_snapshot, project) => {
  const tsconfig = project.tsconfig

  if (tsconfig === undefined || !tsconfig.determined || tsconfig.experimentalDecorators === true || project.decoratedFiles.length === 0) { return [] }

  return [{
    code: 'STONE_CHECK_TSCONFIG_DECORATORS',
    severity: 'error',
    message: `${project.decoratedFiles[0]} uses decorators, but tsconfig.json does not set \`experimentalDecorators: true\`, so the type checker rejects every Stone.js decorator (TS1241, TS1270).`,
    fix: 'Set `"experimentalDecorators": true` in `compilerOptions`: it is for the type checker only, Stone.js runs on 2023-11 decorators either way.',
    docs: DOCS_TROUBLESHOOTING,
    where: 'tsconfig.json compilerOptions.experimentalDecorators'
  }]
}

/**
 * The tests run Vitest directly, and nothing tells its transformer which decorators to emit.
 *
 * Vitest transpiles with esbuild, which reads `experimentalDecorators: true` from tsconfig and emits the
 * legacy form that Stone.js refuses at the first decorated class it imports.
 */
const testRunnerDecorators: CheckRule = (_snapshot, project) => {
  const script = project.packageJson?.scripts.test ?? ''

  if (
    project.tsconfig?.experimentalDecorators !== true ||
    project.decoratedFiles.length === 0 ||
    !/\bvitest\b/.test(script) ||
    /\bstone\s+test\b/.test(script) ||
    project.testConfigs.some((config) => config.handlesDecorators)
  ) { return [] }

  return [{
    code: 'STONE_CHECK_TEST_RUNNER_DECORATORS',
    severity: 'error',
    message: 'The `test` script runs Vitest directly, and Vitest\'s transformer reads `experimentalDecorators: true` and emits legacy decorators, which Stone.js rejects at the first decorated class a test imports.',
    fix: 'Run the tests with `stone test`, or add `esbuild: decoratorSemantics` from `@stone-js/testing/vitest` to your Vitest config.',
    docs: DOCS_TROUBLESHOOTING,
    where: 'package.json scripts.test'
  }]
}

/** `reflect-metadata` is installed or imported, and Stone.js reads `Symbol.metadata`, never it. */
const reflectMetadata: CheckRule = (_snapshot, project) => {
  const installed = 'reflect-metadata' in (project.packageJson?.dependencies ?? {})

  if (!installed && project.reflectMetadataFiles.length === 0) { return [] }

  return [{
    code: 'STONE_CHECK_REFLECT_METADATA',
    severity: 'warning',
    message: 'This project uses `reflect-metadata`, which Stone.js never reads: its decorators store what they declare on `Symbol.metadata`.',
    fix: 'Remove `reflect-metadata` from your dependencies and delete the `import \'reflect-metadata\'` lines, since the decorators work without it.',
    docs: DOCS_TROUBLESHOOTING,
    where: installed ? 'package.json (reflect-metadata)' : places(project.reflectMetadataFiles)
  }]
}

/** The npm placeholder that `npm init` writes, which fails on purpose. */
const NPM_PLACEHOLDER_TEST = 'no test specified'

/** The project has no way to prove that it works. */
const noTestScript: CheckRule = (_snapshot, project) => {
  const script = project.packageJson?.scripts.test

  if (project.packageJson === undefined || (script !== undefined && script.trim().length > 0 && !script.includes(NPM_PLACEHOLDER_TEST))) { return [] }

  return [{
    code: 'STONE_CHECK_NO_TEST_SCRIPT',
    severity: 'warning',
    message: 'package.json has no `test` script, so nothing proves that the application does what it should after a change.',
    fix: 'Add `"test": "stone test"` to `scripts`, and write a test that boots the application with `createTestApp()` from `@stone-js/testing`.',
    docs: DOCS_TESTING,
    where: 'package.json scripts.test'
  }]
}

/** Every rule. Their findings are sorted afterwards, so the order here carries no meaning. */
const RULES: readonly CheckRule[] = [
  couldNotBeAssembled,
  incomplete,
  noAdapter,
  noDefaultAdapter,
  routeWithoutPath,
  unknownKey,
  routeOptionTypo,
  moduleNotActivated,
  tsconfigDecorators,
  testRunnerDecorators,
  reflectMetadata,
  noTestScript
]

/**
 * Check an application and its project, and say what is wrong and what to do about it.
 *
 * A pure function of what was found: the same snapshot and project always give the same findings in
 * the same order, so its output can be compared, cached and tested. It starts nothing and reads
 * nothing; `bootForCheck` produces the snapshot and `readProject` the project.
 *
 * @param snapshot - The application's resolved configuration, and what stopped it, if anything did.
 * @param project - What the project's files say.
 * @returns The findings, errors first, then by code and place.
 */
export function check (snapshot: CheckSnapshot, project: CheckProject): Finding[] {
  return RULES
    .flatMap((rule) => rule(snapshot, project))
    .sort((a, b) => firstDifference(RANK[a.severity] - RANK[b.severity], a.code.localeCompare(b.code), a.where.localeCompare(b.where)))
}

/**
 * The first of the comparisons that is not a tie, so that a sort can order by several keys in turn.
 *
 * @param comparisons - What each key said, in order of importance.
 * @returns The first non-zero one, or 0 when they all tie.
 */
function firstDifference (...comparisons: number[]): number {
  return comparisons.reduce((first, next) => first !== 0 ? first : next, 0)
}

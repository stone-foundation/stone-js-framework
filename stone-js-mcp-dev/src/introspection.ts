import { z } from 'zod'
import { IBlueprint } from '@stone-js/core'
import { McpToolDef } from './declarations'
import { APP_CONTEXT_FILE, ContextReader, contextReader, readAppContext } from './appContext'

/** Keys whose values are redacted from any config dump (env secrets, credentials). */
const SECRET_KEY = /(secret|token|password|passwd|api[_-]?key|credential|private|passphrase|auth)/i

/**
 * The ceilings of one serialisation.
 *
 * They are safety nets, not a feature: real configuration nests a dozen levels and holds a few thousand
 * values, so none of them is ever reached by an honest application. They exist so that a value nobody
 * thought about (a schema object, a client with a socket in it, a list that grew) cannot make the
 * snapshot huge, slow or endless. When one is reached, the value is replaced by a marker that says so
 * and the cut is reported, never silent.
 */
const MAX_DEPTH = 32
const MAX_NODES = 20_000
const MAX_STRING = 2_000

/** How a function (or class) is written in a serialised value, and so how to read its name back. */
const FUNCTION_LABEL = /^\[Function: (.+)\]$/

/** How an instance of a class is written in a serialised value. */
const INSTANCE_LABEL = /^\[([A-Za-z_$][\w$]*)\]$/

/** One place where a serialised value was cut or replaced. */
interface Truncation {
  /** Where, as a dotted path (`stone.router.definitions[0].children`). */
  path: string
  /** Why: too deep, too many values, a value that refers to itself, or a string that was too long. */
  reason: 'depth' | 'size' | 'circular' | 'string'
  /** What was kept, or what it refers to. */
  detail: string
}

/** What bounds one {@link sanitize} call, and where it reports what it cut. */
interface SanitizeOptions {
  /** Where the value sits, as a dotted path, so that a cut can say where it happened. */
  path?: string
  /** Deepest nesting walked. */
  maxDepth?: number
  /** Most values kept. */
  maxNodes?: number
  /** Longest string kept, in characters. */
  maxString?: number
  /** Give every entry of the value its own budget of values, so a big entry cannot starve its siblings. */
  budgetPerEntry?: boolean
  /** Receives one entry for everything that was cut or replaced. */
  truncated?: Truncation[]
}

/**
 * Best-effort name of a module reference (class, function, or meta-module `{ module }`).
 *
 * It reads a live value and the same value after it was serialised, so that what an agent is told does
 * not depend on whether the tools read the running blueprint or the file the application published.
 *
 * @param value - The reference to name.
 * @returns The resolved name.
 */
export function moduleName (value: unknown): string {
  if (value === undefined || value === null) { return 'unknown' }
  if (typeof value === 'string') { return (FUNCTION_LABEL.exec(value) ?? INSTANCE_LABEL.exec(value))?.[1] ?? value }
  if (typeof value === 'function') { return value.name.length > 0 ? value.name : 'anonymous' }
  if (typeof value === 'object') {
    const meta = value as { module?: unknown, name?: unknown }
    if (meta.module !== undefined) { return moduleName(meta.module) }
    if (typeof meta.name === 'string') { return meta.name }
    if (!isPlainObject(value)) { return constructorName(value) }
  }
  return 'unknown'
}

/** Whether an object is a bare record (an object literal or `Object.create(null)`), not an instance of a class. */
function isPlainObject (value: object): boolean {
  const prototype = Object.getPrototypeOf(value)
  return prototype === null || Object.getPrototypeOf(prototype) === null
}

/** The name of the class an object is an instance of. */
function constructorName (value: object): string {
  const name = (value as { constructor?: { name?: unknown } }).constructor?.name
  return typeof name === 'string' && name.length > 0 ? name : 'Object'
}

/** What one {@link sanitize} call carries from value to value: its bounds, what is left of its budget, where it has been. */
interface SanitizeState {
  /** Deepest nesting walked. */
  maxDepth: number
  /** Most values kept (and what each entry of the root gets when `budgetPerEntry` is set). */
  maxNodes: number
  /** Longest string kept, in characters. */
  maxString: number
  /** Whether every entry of the root value has its own budget of values. */
  budgetPerEntry: boolean
  /** How many values may still be kept. */
  budget: number
  /** Receives one entry for everything that was cut or replaced. */
  truncated: Truncation[]
  /** The containers being walked, with where each sits, to spot one that contains itself. */
  ancestors: Map<object, string>
}

/** Say that a value was cut or replaced. */
function recordCut (state: SanitizeState, path: string, reason: Truncation['reason'], detail: string): void {
  state.truncated.push({ path, reason, detail })
}

/** Where a value sits, for a message: the root has no path, so it is named. */
const labelOf = (path: string): string => path.length > 0 ? path : '(root)'

/** The path of an entry of a record, under the path of the record. */
const entryPath = (path: string, key: string): string => path.length > 0 ? `${path}.${key}` : key

/** A string, shortened when it is longer than the bound, and the cut reported. */
function boundedText (state: SanitizeState, value: string, path: string): string {
  if (value.length <= state.maxString) { return value }
  recordCut(state, path, 'string', `${String(value.length)} characters, ${String(state.maxString)} kept`)
  return `${value.slice(0, state.maxString)}…[truncated: ${String(value.length - state.maxString)} more characters]`
}

/** What a value that is not an object is written as: a string is bounded, a function is a label, the rest are as they are. */
function scalarForm (state: SanitizeState, current: unknown, path: string): unknown {
  switch (typeof current) {
    case 'string': return boundedText(state, current, path)
    case 'bigint': return `${String(current)}n`
    case 'symbol': return current.toString()
    case 'function': return `[Function: ${current.name.length > 0 ? current.name : 'anonymous'}]`
    default: return current
  }
}

/** The items of an array, as many as the budget allows, with a marker for the ones left out. */
function walkItems (state: SanitizeState, items: unknown[], path: string, depth: number): unknown[] {
  const out: unknown[] = []
  for (const [index, item] of items.entries()) {
    if (state.budget <= 0) {
      recordCut(state, path, 'size', `${String(index)} of ${String(items.length)} items kept`)
      out.push(`[truncated: ${String(items.length - index)} more items]`)
      break
    }
    out.push(walkValue(state, item, `${path}[${String(index)}]`, depth + 1))
  }
  return out
}

/** The entries of a record, as many as the budget allows, with a marker for the ones left out. */
function walkEntries (state: SanitizeState, record: Record<string, unknown>, path: string, depth: number): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  const entries = Object.entries(record)
  for (const [index, [key, val]] of entries.entries()) {
    if (depth === 0 && state.budgetPerEntry) { state.budget = state.maxNodes }
    if (state.budget <= 0) {
      recordCut(state, path, 'size', `${String(index)} of ${String(entries.length)} entries kept`)
      out['[truncated]'] = `${String(entries.length - index)} more entries`
      break
    }
    // A secret is never walked, so nothing inside it can leak and none of it is counted.
    out[key] = SECRET_KEY.test(key) ? '[redacted]' : walkValue(state, val, entryPath(path, key), depth + 1)
  }
  return out
}

/** An array or a bare record: followed, unless it is one already being followed or sits too deep. */
function walkContainer (state: SanitizeState, current: object, path: string, depth: number): unknown {
  const seenAt = state.ancestors.get(current)
  if (seenAt !== undefined) {
    recordCut(state, path, 'circular', seenAt)
    return `[circular: ${seenAt}]`
  }

  if (depth >= state.maxDepth) {
    recordCut(state, path, 'depth', `nesting deeper than ${String(state.maxDepth)}`)
    return `[truncated: nesting deeper than ${String(state.maxDepth)}]`
  }

  state.ancestors.set(current, labelOf(path))

  try {
    return Array.isArray(current)
      ? walkItems(state, current, path, depth)
      : walkEntries(state, current as Record<string, unknown>, path, depth)
  } finally {
    state.ancestors.delete(current)
  }
}

/** What an object is written as: `null` as it is, a `RegExp` or a `Date` as text, an instance of a class as its label, and a container is followed. */
function objectForm (state: SanitizeState, current: object | null, path: string, depth: number): unknown {
  if (current === null) { return current }
  if (current instanceof RegExp) { return current.toString() }
  if (current instanceof Date) { return Number.isNaN(current.getTime()) ? 'Invalid Date' : current.toISOString() }
  if (!Array.isArray(current) && !isPlainObject(current)) { return `[${constructorName(current)}]` }

  return walkContainer(state, current, path, depth)
}

/** One value of a {@link sanitize} walk, counted against the budget. */
function walkValue (state: SanitizeState, current: unknown, path: string, depth: number): unknown {
  state.budget--

  return typeof current === 'object'
    ? objectForm(state, current, path, depth)
    : scalarForm(state, current, path)
}

/**
 * Produce a JSON-safe, secret-redacted copy of a config value.
 *
 * Functions and classes become a label, `RegExp` its source, a `Date` its ISO form, an instance of a
 * class a label with its class name (what is inside a schema or a client is not configuration), and
 * secret-looking keys `[redacted]`.
 *
 * It does not cut blindly at a fixed depth. It follows the value as far as it goes, and stops at a
 * value that refers back to one it is already inside (a cycle), at a nesting deeper than `maxDepth`,
 * after `maxNodes` values, and shortens a string past `maxString` characters. Every stop leaves a
 * marker in place that says what happened, and is added to `options.truncated`, so a reader is told
 * rather than left to find a hole.
 *
 * @param value - The value to sanitize.
 * @param options - The bounds, and where to report what was cut.
 * @returns A serializable value.
 */
export function sanitize (value: unknown, options: SanitizeOptions = {}): unknown {
  const maxNodes = options.maxNodes ?? MAX_NODES

  return walkValue({
    maxNodes,
    maxDepth: options.maxDepth ?? MAX_DEPTH,
    maxString: options.maxString ?? MAX_STRING,
    budgetPerEntry: options.budgetPerEntry === true,
    budget: maxNodes,
    truncated: options.truncated ?? [],
    ancestors: new Map<object, string>()
  }, value, options.path ?? '', 0)
}

/** Remove `undefined` and empty arrays from an object, so tool output stays terse. */
function clean (obj: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [key, val] of Object.entries(obj)) {
    if (val === undefined) { continue }
    if (Array.isArray(val) && val.length === 0) { continue }
    out[key] = val
  }
  return out
}

/** A route definition as the router declares it: a record, with children when it is a group. */
type RouteRecord = Record<string, unknown>

/** What a route entry shows as a field of its own. Anything else a definition carries is an option. */
const ROUTE_FIELDS = new Set(['name', 'path', 'method', 'methods', 'handler', 'middleware', 'excludeMiddleware', 'children', 'prefix'])

/** Most levels of groups inside groups followed. A safety net: the router itself stops at `maxDepth`. */
const MAX_GROUP_DEPTH = 64

/** Whether a value says something: not absent, not empty. */
const isFilled = (value: unknown): boolean => value !== undefined && value !== null && value !== ''

/** A value, or a list of them, as a list without the absent ones. */
const asList = (value: unknown): unknown[] => [value].flat(2).filter((item) => item !== undefined && item !== null)

/** Merge two optional records, the second winning, and say nothing when neither exists. */
const mergeRecords = (parent: unknown, child: unknown): Record<string, unknown> | undefined => (
  parent === undefined && child === undefined ? undefined : { ...(parent as object), ...(child as object) }
)

/** Whether a handler is a bare function, live or as the label a serialised function leaves behind. */
const isFunctionHandler = (handler: unknown): boolean => (
  typeof handler === 'function' || (typeof handler === 'string' && FUNCTION_LABEL.test(handler))
)

/** A route path as a client would write it: one leading slash, no repeated or trailing ones. */
const canonicalPath = (...parts: unknown[]): string => (
  `/${parts.filter((part): part is string => typeof part === 'string').join('/').split('/').filter((part) => part.length > 0).join('/')}`
)

/**
 * Fold a route into the group that encloses it, the way the router does when it builds its routes.
 *
 * The group's name and path come first, its middleware runs enclosing the route's, and what both
 * declare is merged with the route's own value winning, except for the options a module declared
 * composable, which accumulate down the group (an authorization on a group holds for every route in it).
 * The methods are the route's alone: a group does not decide which verb its routes answer.
 *
 * @param parent - The group, already folded into its own group.
 * @param child - The route or sub-group.
 * @param composable - The option names that accumulate rather than being replaced.
 * @returns The merged definition.
 */
function mergeRoute (parent: RouteRecord, child: RouteRecord, composable: string[]): RouteRecord {
  const merged: RouteRecord = { ...parent, ...child, method: child.method, methods: child.methods }

  merged.name = [parent.name, child.name].filter(isFilled).join('.')
  merged.path = ['/', parent.path, child.path].filter(isFilled).join('/')
  merged.middleware = [...asList(parent.middleware), ...asList(child.middleware)]
  merged.excludeMiddleware = [...asList(child.excludeMiddleware), ...asList(parent.excludeMiddleware)]

  for (const key of ['rules', 'defaults', 'bindings']) {
    const value = mergeRecords(parent[key], child[key])
    if (value !== undefined) { merged[key] = value }
  }

  for (const key of composable) {
    if (parent[key] !== undefined && child[key] !== undefined) { merged[key] = [parent[key], child[key]].flat() }
  }

  if (child.handler !== undefined && !isFunctionHandler(parent.handler) && !isFunctionHandler(child.handler)) {
    merged.handler = { ...(parent.handler as object), ...(child.handler as object) }
  }

  return merged
}

/**
 * Name what runs for a route, the way `stone router list` does: `Class@action`, the function's name,
 * or `redirect`.
 *
 * @param route - The merged route.
 * @returns The name, or `undefined` for a route that declares no handler.
 */
function handlerName (route: RouteRecord): string | undefined {
  if (isFilled(route.redirect)) { return 'redirect' }
  if (route.handler === undefined || route.handler === null) { return undefined }
  if (typeof route.handler !== 'object') { return moduleName(route.handler) }

  const { action, isClass } = route.handler as { action?: unknown, isClass?: unknown }
  const name = moduleName(route.handler)
  const actionName = typeof action === 'string' ? action : undefined

  // A class, or a handler that names its action, is told by the action it runs; any other is just its name.
  if (isClass !== true && actionName === undefined) { return name }
  return `${name}@${actionName ?? 'handle'}`
}

/**
 * One entry of the route list: a method and a path, and everything an agent needs to know about it.
 *
 * @param route - The merged route.
 * @param method - The HTTP method of this entry.
 * @param prefix - The router's global prefix.
 * @returns The terse, serializable entry.
 */
function routeEntry (route: RouteRecord, method: unknown, prefix: string): RouteRecord {
  const options = Object.fromEntries(Object.entries(route).filter(([key]) => !ROUTE_FIELDS.has(key)))
  const own = route.prefix === false ? undefined : (route.prefix ?? prefix)
  const name = typeof route.name === 'string' ? route.name.split('.').filter((part) => part.length > 0).join('.') : ''

  return clean({
    method,
    path: canonicalPath(own, route.path),
    name: name.length > 0 ? name : undefined,
    handler: handlerName(route),
    middleware: asList(route.middleware).map(moduleName),
    excludeMiddleware: asList(route.excludeMiddleware).map(moduleName),
    options: Object.keys(options).length > 0 ? sanitize(options) : undefined
  })
}

/** What {@link collectRoutes} needs to know that does not change while it walks. */
interface RouteWalk {
  /** The router's global prefix. */
  prefix: string
  /** The option names that accumulate down a group. */
  composable: string[]
  /** The entries, in declaration order. */
  routes: RouteRecord[]
}

/**
 * List the routes one route (a path of a definition, already folded into its group) makes: one entry
 * per method when it is a route, or the routes of its children when it is a group.
 *
 * @param group - The definition.
 * @param path - One of the paths the definition answers.
 * @param parent - The group enclosing the definition, already merged.
 * @param walk - What does not change during the walk, and where the entries go.
 * @param ancestors - The groups being walked, to spot one that contains itself.
 */
function collectRoute (group: RouteRecord, path: unknown, parent: RouteRecord | undefined, walk: RouteWalk, ancestors: object[]): void {
  const own: RouteRecord = { ...group, path }
  const merged = parent === undefined ? own : mergeRoute(parent, own, walk.composable)
  const children = asList(group.children)

  if (children.length === 0) {
    const methods = asList([merged.method, merged.methods]).filter(isFilled)
    for (const method of methods.length > 0 ? methods : ['GET']) { walk.routes.push(routeEntry(merged, method, walk.prefix)) }
  } else if (ancestors.length >= MAX_GROUP_DEPTH) {
    walk.routes.push({ path: canonicalPath(merged.path), note: `route groups nested deeper than ${String(MAX_GROUP_DEPTH)}: the routes inside are not listed` })
  } else {
    collectRoutes(children, merged, walk, [...ancestors, group])
  }
}

/**
 * Walk route definitions and list the routes they make, which is not the same as the definitions.
 *
 * A controller is a group: its path and its middleware are the routes' as well, and its routes name
 * the action that runs, so the definitions alone read as one entry with children whose paths are
 * relative and whose handlers have no class. The router folds them together before it matches; this
 * folds them the same way, so the list is what the kernel answers (the tests send each entry through a
 * real kernel to prove it).
 *
 * The walk is bounded in the way the data allows: a group that contains itself, and groups nested
 * absurdly deep, end with an entry that says so instead of recursing forever or vanishing.
 *
 * @param definitions - The definitions at this level.
 * @param parent - The group enclosing them, already merged.
 * @param walk - What does not change during the walk, and where the entries go.
 * @param ancestors - The groups being walked, to spot one that contains itself.
 */
function collectRoutes (definitions: unknown, parent: RouteRecord | undefined, walk: RouteWalk, ancestors: object[]): void {
  for (const definition of asList(definitions)) {
    // What stands where a definition should be is a marker a serialisation left (a cycle, a cut), or noise.
    if (typeof definition !== 'object') {
      if (typeof definition === 'string') { walk.routes.push({ path: canonicalPath(parent?.path), note: definition }) }
      continue
    }

    const group = definition as RouteRecord

    if (ancestors.includes(group)) {
      walk.routes.push({ path: canonicalPath(parent?.path), note: 'a route group contains itself: the routes inside it are not listed' })
      continue
    }

    for (const path of asList(group.path).filter(isFilled)) { collectRoute(group, path, parent, walk, ancestors) }
  }
}

/**
 * Every route the application answers, one entry per method and path.
 *
 * Read by `stone_routes`, and by `stone check`, so that the two describe the same routes.
 *
 * @param source - The blueprint, or a reader over a published snapshot.
 * @returns The entries, in declaration order.
 */
export function listRoutes (source: ContextReader): Array<Record<string, unknown>> {
  const walk: RouteWalk = {
    routes: [],
    prefix: String(source.get('stone.router.prefix', '')),
    composable: source.get<string[]>('stone.router.composableProps', [])
  }

  collectRoutes(source.get('stone.router.definitions', []), undefined, walk, [])

  return walk.routes
}

/** How many of the entries are routes, as opposed to notes about what could not be listed. */
const countRoutes = (routes: RouteRecord[]): number => routes.filter((route) => route.method !== undefined).length

/** How many cuts a description names before it says how many more there are. */
const MAX_LISTED_CUTS = 20

/**
 * What the tools are describing, and how they know.
 *
 * The MCP server is a console command, so the blueprint it holds is the one a *console* boot resolves:
 * its adapter, its response type and every platform-conditional contribution belong to a different
 * application than the one running under `stone dev`. When the running application has published its
 * own configuration, that is the better answer and it is used; otherwise the console boot still
 * answers for everything platform-independent (routes, providers, key routes) and says which of its
 * answers describe the console rather than the application, instead of pretending to be it.
 *
 * Which tool is which was measured, not assumed: the same application booted as `node_http` and as
 * `node_console` gives identical answers for the first group and different ones for the second, and a
 * test pins both lists to that.
 *
 * @param blueprint - The blueprint of the process the MCP server runs in.
 * @param cwd - The project root.
 * @returns The reader to introspect, and a description of it.
 */
export function resolveSource (
  blueprint: IBlueprint,
  cwd?: string
): { source: ContextReader, describes: Record<string, unknown> } {
  const published = readAppContext(cwd)

  if (published === undefined) {
    return {
      source: blueprint,
      describes: {
        source: 'console-boot',
        platform: blueprint.get<string>('stone.adapter.platform'),
        platformIndependent: ['stone_routes', 'stone_providers', 'stone_key_routes'],
        platformDependent: {
          stone_app: 'its platform and its command count are the console\'s',
          stone_commands: 'only the console platform registers commands, so this is the CLI\'s list and the running application has none',
          stone_adapters: 'the active adapter is the console\'s',
          stone_kernel: 'the console replaces the event handler with its command router and skips the kernel middleware',
          stone_config: 'the keys under `stone.kernel` and `stone.adapter` are the console\'s'
        },
        why:
          'No running application has published its configuration, so this describes what a console ' +
          'boot resolves. The tools in `platformIndependent` answer the same on every platform; the ' +
          'ones in `platformDependent` describe the console platform, not the application you are ' +
          'running. Install `@stone-js/mcp-dev` as a devDependency and run the app once (`stone dev`): ' +
          `the build injects a publisher that writes ${APP_CONTEXT_FILE}, and the next call to these ` +
          'tools describes that application.'
      }
    }
  }

  const cuts = published.truncated ?? []

  return {
    source: contextReader(published),
    describes: {
      source: 'running-app',
      platform: published.platform,
      env: published.env,
      nodeEnv: published.nodeEnv,
      name: published.name,
      file: APP_CONTEXT_FILE,
      ...(cuts.length > 0 ? { truncated: cuts.slice(0, MAX_LISTED_CUTS), truncatedCount: cuts.length } : {}),
      why:
        'This describes the application that actually ran, as it resolved itself: its platform, its ' +
        'adapters and its configuration. Values that change after boot, such as a `live` ' +
        'configuration, are as of that boot.' +
        (cuts.length > 0
          ? ' Parts of the configuration were truncated when it was published: `truncated` says where and ' +
            'why, and the value in that place is a marker, not the real value.'
          : '')
    }
  }
}

/**
 * Build the read-only introspection tools bound to the app's resolved blueprint.
 *
 * These expose what the app actually declares (routes, commands, adapters, providers, kernel
 * pipeline, config) so a coding agent understands *this* app, not just the framework. They read
 * only, never mutate, and redact secret-looking config values.
 *
 * What they describe is decided at each call, not once: an agent's session starts `stone mcp` before
 * the app runs, and the file the app publishes appears (and is rewritten) afterwards.
 *
 * @param blueprint - The resolved application blueprint.
 * @param cwd - The project root.
 * @returns The introspection tools.
 */
export function createIntrospectionTools (blueprint: IBlueprint, cwd?: string): McpToolDef[] {
  const current = (): { source: ContextReader, describes: Record<string, unknown> } => resolveSource(blueprint, cwd)
  const commands = (source: ContextReader): Array<{ options?: Record<string, unknown> }> => source.get('stone.adapter.commands', [])

  return [
    {
      name: 'stone_describes',
      description: 'Say which application the introspection tools are describing and how they know, which of their answers depend on the platform, and what was truncated.',
      handler: () => current().describes
    },
    {
      name: 'stone_app',
      description: 'Summarize the current Stone.js app: name, `env` (what `stone.env` resolved to), `nodeEnv` (the NODE_ENV of the process that ran it, when it published one), active platform, and counts of routes/commands/providers/adapters.',
      handler: () => {
        const { source, describes } = current()
        return clean({
          name: source.get('stone.name'),
          env: source.get('stone.env'),
          nodeEnv: describes.nodeEnv,
          platform: source.get('stone.adapter.platform'),
          counts: {
            routes: countRoutes(listRoutes(source)),
            commands: commands(source).length,
            providers: source.get<unknown[]>('stone.providers', []).length,
            adapters: source.get<unknown[]>('stone.adapters', []).length
          }
        })
      }
    },
    {
      name: 'stone_routes',
      description:
        'List every route the app answers, one entry per method and path: the full path (router prefix and ' +
        'group paths included), name, handler as `Class@action`, the middleware declared for it (its group\'s ' +
        'first), and the options modules declared on it (validation, rules, auth, ...). GET routes also answer ' +
        'HEAD. The router\'s global middleware runs on every route and is not repeated. An entry with a `note` ' +
        'is something that could not be listed.',
      handler: () => listRoutes(current().source)
    },
    {
      name: 'stone_commands',
      description: 'List the app\'s CLI commands (name, alias, args, description).',
      handler: () => commands(current().source).map((c) => clean({
        name: c.options?.name,
        alias: c.options?.alias,
        args: c.options?.args,
        desc: c.options?.desc
      }))
    },
    {
      name: 'stone_adapters',
      description: 'List the registered adapters (platform, alias, default/current) and the active platform.',
      handler: () => {
        const { source } = current()
        return {
          active: source.get('stone.adapter.platform'),
          adapters: source.get<Array<Record<string, unknown>>>('stone.adapters', []).map((a) => clean({
            platform: a.platform,
            alias: a.alias,
            current: a.current,
            default: a.default
          }))
        }
      }
    },
    {
      name: 'stone_providers',
      description: 'List the app\'s service providers.',
      handler: () => current().source.get<unknown[]>('stone.providers', []).map(moduleName)
    },
    {
      name: 'stone_kernel',
      description: 'Show the kernel pipeline: the event handler, middleware, and registered error handlers.',
      handler: () => {
        const kernel = current().source.get<Record<string, unknown>>('stone.kernel', {})
        return clean({
          eventHandler: kernel.eventHandler !== undefined ? moduleName(kernel.eventHandler) : undefined,
          middleware: ((kernel.middleware as unknown[] | undefined) ?? []).map(moduleName),
          errorHandlers: Object.keys((kernel.errorHandlers as Record<string, unknown> | undefined) ?? {})
        })
      }
    },
    {
      name: 'stone_key_routes',
      description: 'List the key-routing definitions (event-bus / realtime / keyed events): key to handler.',
      handler: () => current().source.get<Array<Record<string, unknown>>>('stone.keyRouting.definitions', []).map((d) => clean({
        key: d.key,
        action: d.action,
        handler: d.module !== undefined ? moduleName(d.module) : undefined
      }))
    },
    {
      name: 'stone_config',
      description: 'Read a resolved config value by dotted key under `stone.*` (secrets redacted). Omit `key` to list the top-level `stone` keys.',
      inputSchema: {
        key: z.string().optional().describe('A dotted key such as `stone.router`. Omit it to list the top-level `stone` keys instead.')
      },
      handler: (args) => {
        const { source } = current()
        const key = String(args.key ?? '')
        if (key.length === 0) { return Object.keys(source.get<Record<string, unknown>>('stone', {})) }
        return sanitize(source.get(key), { path: key })
      }
    }
  ]
}

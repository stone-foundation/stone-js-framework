import { DECLARATION_KEYS } from './constants'
import { McpConfigurationError } from './errors/McpError'
import { TOOL_KEY } from './decorators/constants'
import { IncomingHttpEvent } from '@stone-js/http-core'
import { ClassType, getMetadata, hasMetadata, IBlueprint, IContainer, ILogger } from '@stone-js/core'
import { JsonSchema, McpConfig, McpInput, McpTool, McpToolDeclaration, McpToolRoute, RouteLike, RouterLike } from './declarations'

/** What a handler's `@Tool` decorator records. */
interface ToolDeclarationEntry {
  action?: string | symbol
  mcp: McpInput
}

/**
 * Turns the routes an application already has into the tools an agent can call.
 *
 * The whole design in one sentence: **a tool is a route that said so.** Nothing is registered twice,
 * nothing is described twice, and the permission that guards the route is the permission that guards
 * the tool, because the tool call is dispatched to that route.
 *
 * Everything else is derivation, and every source of it is optional. A route that declares a
 * validation schema gets an input schema for free. One that carries a `contract` summary gets a
 * description for free. An application using neither still gets tools, built from what a route
 * always has: a path, a method, and its parameters. That degradation is the point, not a fallback:
 * this module must not require a stack to be useful.
 *
 * The registry holds no state. Deriving is a pure read of the router, and the router belongs to the
 * container, which is rebuilt for every event: a registry that cached would be caching something
 * whose lifetime it does not own.
 */
/**
 * The route option `@stone-js/openapi` publishes a contract under.
 *
 * Read as a string, never imported, the same convention the declaration keys follow: this module
 * derives tools from what an application declares and must not depend on the modules that declare
 * it. Kept private, because a second package exporting this name would put one word with two owners
 * in the public surface.
 *
 * It is `contract` rather than `openapi`, because naming an option after a specification would put
 * that specification's name in the router's vocabulary.
 */
/** What this module reads from `@stone-js/openapi`, which is an optional peer. */
interface OpenApiDerivations {
  readResource?: (declared: unknown, registries: Record<string, unknown>, route: string) => { schema?: unknown } | undefined
  readValidation?: (declared: unknown, registries?: Record<string, unknown>) => Record<string, unknown> | undefined
  toJsonSchema?: (schema: unknown, direction: string) => unknown
}

/**
 * The methods whose request carries a body, which is where a tool call puts the arguments the path
 * does not take. `McpHandler.callEvent` builds the call with the same three, and the tests that
 * announce and call a `GET` and a `POST` keep the two in step. Private: this package exports every
 * file, and a list of methods is not an API.
 */
const BODY_METHODS = new Set(['POST', 'PUT', 'PATCH'])

/** The named fields of an object schema. */
const propertiesOf = (schema: JsonSchema): Record<string, unknown> =>
  typeof schema.properties === 'object' && schema.properties !== null ? schema.properties as Record<string, unknown> : {}

/** The names an object schema requires. */
const requiredOf = (schema: JsonSchema): string[] => Array.isArray(schema.required) ? schema.required as string[] : []

/** A route middleware that decides from what its route declares, which is what makes it safe to ask. */
interface DeclaredGuard {
  handle: (event: IncomingHttpEvent, next: (event: IncomingHttpEvent) => Promise<unknown>) => Promise<unknown>
}

/**
 * What a guard is given as `next` when it is only being asked a question: the handler it would reach
 * is nothing, so the event comes straight back. It stays a promise, as a real `next` always is, for a
 * guard that chains on it.
 */
async function handlerOfNothing (event: IncomingHttpEvent): Promise<IncomingHttpEvent> {
  return await Promise.resolve(event)
}

/** A guard class, and the declaration on a route that it enforces. */
interface GuardKind {
  guard: ClassType
  concern: 'auth' | 'authz'
}

const CONTRACT_OPTION = 'contract'

export class McpToolRegistry {
  private readonly blueprint: IBlueprint
  private readonly container?: IContainer

  /**
   * @param dependencies - Auto-wired services.
   */
  constructor ({ blueprint, container }: { blueprint: IBlueprint, container?: IContainer }) {
    this.blueprint = blueprint
    this.container = container
  }

  /**
   * Every tool this application exposes, with the route each one leads to.
   *
   * @param caller - The request being answered, handed to the application's `filter`.
   * @returns The tools, in the order the router holds their routes.
   */
  async tools (caller?: IncomingHttpEvent): Promise<McpToolRoute[]> {
    const options = this.options()
    const found: McpToolRoute[] = []
    const claimed = new Map<string, string>()

    for (const route of this.routes()) {
      const declaration = this.declarationOn(route)

      if (declaration === undefined) { continue }

      const tool = await this.toolFrom(route, declaration)

      if (tool === undefined) { continue }
      // `caller` is the request the endpoint is answering. It is absent only when something other
      // than the endpoint reads the tools, which has no one to be filtered for.
      if (await options.filter?.(tool, route, caller as IncomingHttpEvent) === false) { continue }

      const path = this.pathOf(route)
      const already = claimed.get(tool.name)

      if (already !== undefined) {
        // A declared `GET` is mapped to a `GET` and a `HEAD`, so one declaration arrives twice and
        // the same tool would be listed twice. Same path, same declaration: the router's own
        // pairing, and nothing to report. A different path is two routes claiming one name, which
        // is a mistake an agent would experience as a tool that sometimes does something else.
        if (already !== path) {
          this.logger()?.warn(
            `[@stone-js/mcp] two routes claim the tool name '${tool.name}'. The first is kept.`,
            { kept: already, ignored: path }
          )
        }
        continue
      }

      claimed.set(tool.name, path)
      found.push({ tool, route })
    }

    return found
  }

  /**
   * The tools whose route will not turn this caller away before a handler runs.
   *
   * It asks the guards the route already has, never a copy of their rules: where `auth` or `authz`
   * stands on a tool's chain, that very middleware is put the question, on an event shaped like the
   * tool's call, with the handler left out. What it cannot ask it does not hide, because a tool
   * listed by mistake is still guarded by the call, and a tool hidden by mistake cannot be found:
   *
   * - `auth` (signed in, scopes) never depends on the arguments, so it is always asked.
   * - `authz` as an ability does not either, and is always asked.
   * - `authz` as a policy receives the event and may read the arguments, so it is asked only for a
   *   tool that takes none. A tool that takes some stays listed, and the call decides.
   * - A route that is guarded by anything else, a middleware an application wrote, a rate limit, a
   *   validation, is not asked: none of those can be run without side effects or without the call.
   *
   * @param tools - The tools to choose from.
   * @param probeFor - The event to put to a tool's guards.
   * @returns The tools the caller can reach, in the order they came.
   */
  async reachableBy (
    tools: McpToolRoute[],
    probeFor: (found: McpToolRoute) => IncomingHttpEvent
  ): Promise<McpToolRoute[]> {
    const guards = await this.guards()
    const reachable: McpToolRoute[] = []

    for (const found of tools) {
      if (await this.reaches(found, guards, probeFor)) { reachable.push(found) }
    }

    return reachable
  }

  /**
   * Whether every guard on the tool's chain that can be asked lets the caller through.
   *
   * @param found - The tool and its route.
   * @param guards - The guards that can be asked.
   * @param probeFor - The event to put to the guards.
   * @returns Whether the tool is reachable, as far as it can be told without the call.
   */
  private async reaches (
    found: McpToolRoute,
    guards: GuardKind[],
    probeFor: (found: McpToolRoute) => IncomingHttpEvent
  ): Promise<boolean> {
    const chain = this.chainOf(found.route)

    for (const { guard, concern } of guards) {
      if (!chain.some((pipe) => (pipe as { module?: unknown } | undefined)?.module === guard)) { continue }
      if (concern === 'authz' && this.mayReadArguments(found)) { continue }
      if (!(await this.lets(guard, found, probeFor))) { return false }
    }

    return true
  }

  /**
   * Put the question to one guard: would it let this caller through to the handler?
   *
   * @param guard - The guard class.
   * @param found - The tool and its route.
   * @param probeFor - The event to put to the guard.
   * @returns `false` when the guard refuses the caller, `true` when it lets them through or cannot say.
   */
  private async lets (
    guard: ClassType,
    found: McpToolRoute,
    probeFor: (found: McpToolRoute) => IncomingHttpEvent
  ): Promise<boolean> {
    try {
      const instance = this.container?.resolve?.<DeclaredGuard>(guard as any, true)

      // A guard that lets the request through calls `next`; the handler is what `next` would run,
      // and here it is nothing.
      await instance?.handle(probeFor(found), handlerOfNothing)

      return true
    } catch (error: any) {
      // Refusing a caller is what a guard is for, and it says so with a status: 401 for a caller who
      // is nobody, 403 for one who may not. Anything else is a guard that failed, which says nothing
      // about the caller, so the tool stays listed and the call, which will fail the same way, says why.
      if (error?.statusCode === 401 || error?.statusCode === 403) { return false }

      this.logger()?.debug(
        '[@stone-js/mcp] a route guard could not decide for `tools/list`, so the tool stays listed.',
        { tool: found.tool.name, reason: error?.message }
      )

      return true
    }
  }

  /**
   * Whether the route's `authz` could depend on what the call sends.
   *
   * Only a policy can: it receives the event and may load the record a path parameter names. An
   * ability is the same question whatever the arguments are.
   *
   * @param found - The tool and its route.
   * @returns Whether the rule is a policy and the tool takes arguments.
   */
  private mayReadArguments (found: McpToolRoute): boolean {
    const isPolicy = [this.declaredOn(found.route, 'authz')].flat().some((gate) => typeof gate === 'string')
    const properties = found.tool.inputSchema.properties

    return isPolicy && typeof properties === 'object' && properties !== null && Object.keys(properties).length > 0
  }

  /**
   * The middleware a request to this route runs through.
   *
   * @param route - The route.
   * @returns The chain, empty when the router does not say.
   */
  private chainOf (route: RouteLike): unknown[] {
    const router = this.router()

    return router.gatherRouteMiddleware?.(route) ?? []
  }

  /**
   * The guards that can be asked about a route, when their packages are installed.
   *
   * Imported lazily and optional, like `@stone-js/openapi`: a package that is not installed declares
   * nothing a route could carry, so there is nothing to ask and nothing to hide.
   *
   * @returns The guards, in the order a request meets them.
   */
  private async guards (): Promise<GuardKind[]> {
    const kinds: GuardKind[] = []

    try {
      kinds.push({ guard: (await import('@stone-js/auth')).ProtectRouteMiddleware, concern: 'auth' })
    } catch { /* not installed: no route declares `auth` */ }

    try {
      kinds.push({ guard: (await import('@stone-js/authz')).CanRouteMiddleware, concern: 'authz' })
    } catch { /* not installed: no route declares `authz` */ }

    return kinds
  }

  /** The path a route declared, which is not the path it is serving. */
  private pathOf (route: RouteLike): string {
    return route.getOption<string>('path') ?? ''
  }

  /**
   * The tool an agent named, or nothing.
   *
   * @param name - The tool's name.
   * @param caller - The request being answered, handed to the application's `filter`.
   * @returns The tool and its route.
   */
  async find (name: string, caller?: IncomingHttpEvent): Promise<McpToolRoute | undefined> {
    return (await this.tools(caller)).find(({ tool }) => tool.name === name)
  }

  /**
   * What a route declared, on itself or on its handler.
   *
   * The route's own option comes first, because when a router is in play a route is the single
   * description of itself. Failing that, the handler's `@Tool` is read, which is the form a
   * controller-first application writes.
   *
   * @param route - The route.
   * @returns The declaration, or nothing when the route is not a tool.
   */
  private declarationOn (route: RouteLike): McpToolDeclaration | undefined {
    const onRoute = route.getOption<McpInput>('mcp')

    if (onRoute !== undefined) { return this.normalize(onRoute) }

    const handler = route.getOption<{ module?: ClassType, action?: string | symbol }>('handler')
    const module = handler?.module

    if (module === undefined || !hasMetadata(module, TOOL_KEY)) { return undefined }

    const declarations = getMetadata<ClassType, ToolDeclarationEntry[]>(module, TOOL_KEY, [])
    const action = handler?.action
    const entry = action === undefined ? declarations[0] : declarations.find((d) => d.action === action)

    return entry === undefined ? undefined : this.normalize(entry.mcp)
  }

  /** The short form and the long form say the same thing; this is where they become one. */
  private normalize (input: McpInput): McpToolDeclaration {
    return typeof input === 'string' ? { name: input } : input
  }

  /**
   * One tool, from what the route declared and what the rest of the application already knows.
   *
   * @param route - The route.
   * @param declaration - What it declared.
   * @returns The tool, or nothing when it cannot honestly be exposed.
   */
  private async toolFrom (route: RouteLike, declaration: McpToolDeclaration): Promise<McpTool | undefined> {
    const name = declaration.name ?? route.getOption<string>('name')

    if (name === undefined || name === '') {
      // A tool is called by name, so a nameless one cannot be called at all. Naming the route in the
      // log is the only way the author finds it, since nothing else will fail.
      this.logger()?.warn(
        '[@stone-js/mcp] a route declares `mcp` but has no name, so it cannot be exposed as a tool. ' +
        'Name the tool (`mcp: \'create-note\'`) or the route (`name: \'notes.create\'`).',
        { method: route.getOption('method'), path: this.pathOf(route) }
      )
      return undefined
    }

    const description = declaration.description ?? this.describedBy(route)

    if (description === undefined) {
      const message =
        `[@stone-js/mcp] the tool '${name}' has no description. An agent reading a bare name will ` +
        'guess what it does. Write `mcp: { name, description }`, or a `contract` summary on the route.'

      if (this.options().requireDescription === true) {
        this.logger()?.warn(`${message} It is left out, because \`stone.mcp.requireDescription\` is on.`)
        return undefined
      }

      this.logger()?.warn(message)
    }

    return {
      name,
      ...(description !== undefined ? { description } : {}),
      inputSchema: declaration.inputSchema ?? await this.inputSchemaFor(route),
      ...(await this.outputSchemaEntry(route, declaration)),
      ...(declaration.annotations !== undefined ? { annotations: declaration.annotations } : {})
    }
  }

  /**
   * What the route says about itself elsewhere, when the tool declaration says nothing.
   *
   * `contract` is read as a plain route option rather than through the package: a route carrying a
   * summary has documented itself for a reader, and a model is a reader.
   *
   * The name is `contract`, not `openapi`. `@stone-js/openapi` renamed it so a specification's name
   * would not sit in the router's vocabulary, and this module read the old one for a release: an
   * application declaring `contract:` on two hundred routes had every one of its tools exposed
   * without a description, silently, because nothing here was looking at the right key.
   *
   * @param route - The route.
   * @returns A description, or nothing.
   */
  private describedBy (route: RouteLike): string | undefined {
    const contract = route.getOption<{ summary?: string, description?: string }>(CONTRACT_OPTION)

    return contract?.description ?? contract?.summary
  }

  /**
   * The arguments a tool takes.
   *
   * In order: what the route validates, converted to JSON Schema, because an application that
   * already says what a request must contain should not say it twice. Failing that, the parameters
   * the path itself declares, which every route has. The result is always an object schema, since
   * MCP arguments are named.
   *
   * @param route - The route.
   * @returns The input schema.
   */
  private async inputSchemaFor (route: RouteLike): Promise<JsonSchema> {
    const fromValidation = await this.fromValidation(route)

    return fromValidation ?? this.fromPathParams(route)
  }

  /**
   * What the route validates, as the arguments of a tool, when there is something and something can
   * convert it.
   *
   * A tool call is a request, so the arguments an agent is told about are what that request is read
   * for: the path parameters, plus the fields of the source the call fills. Arguments travel as they
   * always have: path parameters into the path, and the rest into the body for a method that carries
   * one (`POST`, `PUT`, `PATCH`) and into the query for any other. So the fields announced next to the
   * path parameters are those of the `body` schema, which is what a bare schema is, and, for a method
   * without a body, those of the `query` schema. A source the call cannot fill (a `query` on a `POST`)
   * is left out, because announcing an argument that would not reach the route is worse than not
   * announcing it. A validated `params` source describes the path parameters better than the path
   * can, and does so in place.
   *
   * The reading and the conversion are `@stone-js/openapi`'s, imported lazily and optional: it already
   * knows how to read what this framework validates with (a schema, a named schema, a class whose
   * `rules()` answers a map of sources) and turn it into JSON Schema, and duplicating that here would
   * be a second implementation to keep in step. Without the package, the derivation simply does not
   * happen and the path parameters are used instead.
   *
   * @param route - The route.
   * @returns The schema, or nothing.
   */
  private async fromValidation (route: RouteLike): Promise<JsonSchema | undefined> {
    const declared = this.declaredOn(route, 'validation')

    if (declared === undefined) { return undefined }

    const schema = this.resolveSchema(declared)

    if (schema === undefined) { return undefined }

    const openapi = await this.openapi()

    if (typeof openapi?.toJsonSchema !== 'function' || typeof openapi.readValidation !== 'function') {
      this.logger()?.debug(
        '[@stone-js/mcp] a route declares a validation schema, but `@stone-js/openapi` is not ' +
        'installed to convert it. The tool takes its path parameters instead.',
        { method: route.getOption('method'), path: this.pathOf(route) }
      )
      return undefined
    }

    try {
      const sources = openapi.readValidation(schema) ?? {}
      const carriesBody = BODY_METHODS.has((route.getOption<string>('method') ?? 'GET').toUpperCase())
      const filled = carriesBody ? 'body' : 'query'
      const fromPath = this.fromPathParams(route)
      const properties = { ...propertiesOf(fromPath) }
      const required = new Set<string>(requiredOf(fromPath))
      let described = false

      if (sources.query !== undefined && carriesBody) {
        this.logger()?.debug(
          '[@stone-js/mcp] a route validates its query, but a call to a method that carries a body sends ' +
          'its arguments in the body, so the query fields are not announced.',
          { method: route.getOption('method'), path: this.pathOf(route) }
        )
      }

      for (const source of new Set(['params', 'body', filled])) {
        const converted = sources[source] === undefined ? undefined : openapi.toJsonSchema(sources[source], 'input') as JsonSchema | undefined

        if (converted?.type !== 'object') { continue }

        described = true
        // A path parameter keeps the place the path gave it, and takes the description the schema
        // gave it. Any other field joins the arguments.
        Object.assign(properties, propertiesOf(converted))
        requiredOf(converted).forEach((name) => required.add(name))
      }

      return described ? { type: 'object', properties, ...(required.size > 0 ? { required: [...required] } : {}) } : undefined
    } catch (error: any) {
      // A schema that cannot be described leaves the tool with a poorer one, which is recoverable.
      // Letting the throw out would take down `tools/list` entirely, which is not.
      this.logger()?.warn(
        `[@stone-js/mcp] a validation schema could not be described: ${String(error?.message)}`,
        { method: route.getOption('method'), path: this.pathOf(route) }
      )
      return undefined
    }
  }

  /**
   * What a route declares for one concern, on itself or on its handler.
   *
   * The same two places `@stone-js/openapi` reads, by the same string keys, so a handler decorated
   * with `@Validate` is understood as well as a route option is.
   *
   * @param route - The route.
   * @param concern - What to look for.
   * @returns What was declared, or nothing.
   */
  private declaredOn (route: RouteLike, concern: keyof typeof DECLARATION_KEYS): unknown {
    const onRoute = route.getOption(concern)

    if (onRoute !== undefined) { return onRoute }

    const handler = route.getOption<{ module?: ClassType, action?: string | symbol }>('handler')
    const module = handler?.module
    const key = DECLARATION_KEYS[concern]

    if (module === undefined || !hasMetadata(module, key)) { return undefined }

    const declarations = getMetadata<ClassType, Array<Record<string, unknown>>>(module, key, [])
    const action = handler?.action
    const entry = action === undefined
      ? declarations[0]
      : declarations.find((d) => d.action === action)

    return entry?.[concern]
  }

  /**
   * A declaration turned into the schema it names.
   *
   * A route may state a schema outright or name one the application registered. A class is built
   * through the container, so a schema whose rules need a service gets that service.
   *
   * @param declared - What the route declared.
   * @returns The schema, or nothing when it cannot be read.
   */
  private resolveSchema (declared: unknown): unknown {
    const registry = this.blueprint.get<Record<string, unknown>>('stone.validation.schemas', {})
    const named = typeof declared === 'string' ? registry[declared] : declared

    if (named === undefined) { return undefined }

    // A schema class is built through the container, so one whose `rules()` needs a service gets
    // that service. Without a container it cannot be read at all, and the tool falls back to its
    // path: a poorer tool is recoverable, a wrong one is not.
    const instance = typeof named === 'function' ? this.build(named) : named

    if (instance === undefined) { return undefined }

    // What a schema class holds is what `rules()` answers, which is the same unwrapping the contract
    // generator does. Converting the instance itself describes the class, not the shape.
    return typeof (instance as { rules?: unknown }).rules === 'function'
      ? (instance as { rules: () => unknown }).rules()
      : instance
  }

  /**
   * A schema class, built.
   *
   * @param target - The class.
   * @returns The instance, or nothing when it cannot be built.
   */
  private build (target: unknown): unknown {
    try {
      return this.container?.resolve?.(target as any, true) ?? undefined
    } catch {
      return undefined
    }
  }

  /** `@stone-js/openapi`'s converter, when the package is installed. */
  /**
   * The `outputSchema` entry, when there is a shape somebody promised.
   *
   * Spread rather than assigned, because the field is absent from the tool when nothing describes the
   * answer: an agent told a tool returns an object it may not return is worse off than one told
   * nothing, since it will parse against a promise the application never made.
   *
   * @param route - The route.
   * @param declaration - What the tool declared.
   * @returns The entry, or an empty object.
   */
  private async outputSchemaEntry (
    route: RouteLike,
    declaration: McpToolDeclaration
  ): Promise<{ outputSchema?: JsonSchema }> {
    const outputSchema = declaration.outputSchema ?? await this.fromResource(route)

    return outputSchema === undefined ? {} : { outputSchema }
  }

  /**
   * The resource the route publishes, as JSON Schema, when there is one and something can read it.
   *
   * The symmetry of the input side: an application that already says what a route answers with, in
   * `@Returns` or in the route's own `resource`, should not say it a second time for an agent. The
   * reading and the conversion are both `@stone-js/openapi`'s, imported lazily and optional, because
   * they are the same ones that build the document a human reads: a tool and a contract describing
   * the same answer differently would be two answers.
   *
   * Only an object schema is published. A resource answering a bare array is a real thing, and MCP
   * carries structured output as an object, so wrapping it here would invent a shape the application
   * never declared. That case gets no `outputSchema`, which is the honest answer.
   *
   * @param route - The route.
   * @returns The schema, or nothing.
   */
  private async fromResource (route: RouteLike): Promise<JsonSchema | undefined> {
    const declared = this.declaredOn(route, 'resource')

    if (declared === undefined) { return undefined }

    const openapi = await this.openapi()

    if (openapi === undefined) {
      this.logger()?.debug(
        '[@stone-js/mcp] a route declares a resource, but `@stone-js/openapi` is not installed to ' +
        'read it. The tool publishes no output schema.',
        { method: route.getOption('method'), path: this.pathOf(route) }
      )
      return undefined
    }

    try {
      const read = openapi.readResource?.(declared, this.derivationRegistries(), this.pathOf(route))

      if (read?.schema === undefined) { return undefined }

      const converted = openapi.toJsonSchema?.(read.schema, 'output') as JsonSchema | undefined

      return converted?.type === 'object' ? converted : undefined
    } catch (error: any) {
      // Same rule as the input side: a schema that cannot be described leaves the tool poorer, which
      // is recoverable. Letting the throw out would take down `tools/list` entirely, which is not.
      this.logger()?.warn(
        `[@stone-js/mcp] a resource schema could not be described: ${String(error?.message)}`,
        { method: route.getOption('method'), path: this.pathOf(route) }
      )
      return undefined
    }
  }

  /**
   * What reading a declared resource needs to resolve one declared by name.
   *
   * A route may name its resource instead of pointing at it, and the registry that resolves the name
   * is the one the runtime projects through, so a tool describes the shape a caller actually gets.
   *
   * @returns The registries.
   */
  private derivationRegistries (): Record<string, unknown> {
    return {
      resources: this.blueprint.get<Record<string, unknown>>('stone.resources.registry', {}),
      resolve: (Class: ClassType) => this.container?.has?.(Class) === true ? this.container.make(Class) : undefined
    }
  }

  /**
   * `@stone-js/openapi`, when the application installed it.
   *
   * Typed by what is read from it rather than as the whole module: an optional peer is a duck, and
   * naming the two functions used says which parts this module actually depends on.
   *
   * @returns The module, or nothing.
   */
  private async openapi (): Promise<OpenApiDerivations | undefined> {
    try {
      return await import('@stone-js/openapi') as unknown as OpenApiDerivations
    } catch {
      return undefined
    }
  }

  /**
   * The parameters the path declares, as an object schema.
   *
   * What every route has, whatever else it does not. A tool whose arguments are only its path
   * parameters is still a useful tool, and it is what an application with no validation layer gets.
   *
   * @param route - The route.
   * @returns The schema.
   */
  private fromPathParams (route: RouteLike): JsonSchema {
    const properties: Record<string, unknown> = {}
    const required: string[] = []

    for (const [, name, optional] of this.pathOf(route).matchAll(/:(\w+)(\?)?/g)) {
      properties[name] = { type: 'string', description: `The ${name} in the path.` }
      if (optional === undefined) { required.push(name) }
    }

    return {
      type: 'object',
      properties,
      ...(required.length > 0 ? { required } : {})
    }
  }

  /** Every route the application declared. */
  private routes (): RouteLike[] {
    return this.router().getRoutes().getRoutes()
  }

  /** The router, or a setup error saying why there are no tools. */
  private router (): RouterLike {
    const router = this.container?.has?.('router') === true
      ? this.container.make<RouterLike>('router')
      : undefined

    if (router?.getRoutes === undefined) {
      throw new McpConfigurationError(
        'Cannot expose tools without a router: a tool is a route that said so, and there are no ' +
        'routes. Enable the router with `@Routing()`, or with `routerBlueprint` on the manifest.'
      )
    }

    return router
  }

  /** The `stone.mcp` bucket. */
  private options (): McpConfig {
    return this.blueprint.get<McpConfig>('stone.mcp', {})
  }

  /** The logger, when one is bound. */
  private logger (): ILogger | undefined {
    return this.container?.has?.('logger') === true ? this.container.make<ILogger>('logger') : undefined
  }
}

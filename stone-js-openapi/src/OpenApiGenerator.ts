import { SchemaDirection, toJsonSchema } from './toJsonSchema'
import { DerivationRegistries, routesFromRouter, RouterLike } from './fromRouter'
import {
  JsonSchema,
  OpenApiHttpMethod,
  OpenApiInfo,
  OpenApiRoute,
  OpenApiServer,
  SchemaInput,
  OpenApiDocument,
  OpenApiOperation
} from './declarations'

/** The scheme a protected route requires: a bearer token in the `Authorization` header. */
const BEARER_SCHEME = { type: 'http', scheme: 'bearer' }

/** The name a route's `auth` requirement uses unless the application chose another. */
const DEFAULT_SECURITY_SCHEME = 'bearerAuth'

/**
 * Builds an OpenAPI 3.0.3 document from your Zod schemas and routes.
 *
 * You describe operations declaratively (request/response as Zod schemas or raw JSON Schema); the
 * generator converts them, assembles parameters, request bodies and responses, and emits a valid
 * document you can serve as JSON and render with Swagger UI. It is decoupled from the router:
 * feed it routes via {@link OpenApiGenerator.addRoutes} or add paths explicitly.
 *
 * The document is OpenAPI 3.0.3, and stays so: what a schema says is said in the 3.0 dialect, and the
 * document is self-consistent. Every security scheme an operation requires is defined, and no two
 * operations share an `operationId`.
 */
export class OpenApiGenerator {
  private readonly servers: OpenApiServer[] = []
  private readonly tags: Array<{ name: string, description?: string }> = []
  private readonly paths: Record<string, Record<string, unknown>> = {}
  private readonly schemas: Record<string, JsonSchema> = {}
  /** The schemes this generator knows how to define. Only the ones an operation requires are emitted. */
  private readonly securitySchemes: Record<string, Record<string, unknown>> = { [DEFAULT_SECURITY_SCHEME]: BEARER_SCHEME }

  /**
   * @param info - The document info.
   * @returns A new generator.
   */
  static create (info: OpenApiInfo, onSkipped?: (skipped: { what: string, reason: string }) => void): OpenApiGenerator {
    return new this(info, onSkipped)
  }

  /**
   * @param info - The document info.
   * @param onSkipped - Told when a schema could not be described, so a gap is visible rather than silent.
   */
  constructor (
    private readonly info: OpenApiInfo,
    private readonly onSkipped?: (skipped: { what: string, reason: string }) => void
  ) {}

  /**
   * Add a server entry.
   *
   * @param url - The server URL.
   * @param description - Optional description.
   * @returns This generator.
   */
  addServer (url: string, description?: string): this {
    this.servers.push(description === undefined ? { url } : { url, description })
    return this
  }

  /**
   * Add a tag.
   *
   * @param name - The tag name.
   * @param description - Optional description.
   * @returns This generator.
   */
  addTag (name: string, description?: string): this {
    this.tags.push(description === undefined ? { name } : { name, description })
    return this
  }

  /**
   * Register a reusable component schema.
   *
   * @param name - The schema name.
   * @param schema - The schema (Zod or JSON Schema).
   * @returns This generator.
   */
  addSchema (name: string, schema: SchemaInput): this {
    this.schemas[name] = toJsonSchema(schema)
    return this
  }

  /**
   * Add one operation.
   *
   * @param method - The HTTP method.
   * @param path - The path (OpenAPI style, e.g. `/users/{id}`).
   * @param operation - The operation definition.
   * @returns This generator.
   */
  addPath (method: OpenApiHttpMethod | (string & {}), path: string, operation: OpenApiOperation): this {
    this.paths[path] = this.paths[path] ?? {}
    this.paths[path][method.toLowerCase()] = this.buildOperation(operation)
    return this
  }

  /**
   * Derive operations from a list of routes (those carrying an `openapi` annotation).
   *
   * @param routes - The routes.
   * @returns This generator.
   */
  /**
   * Derive every documented path from a router.
   *
   * The routing table already says what each endpoint is: its path, its method, what it accepts and
   * whether it is protected. Reading it makes the document a view of the application rather than a
   * second description of it, so there is nothing to restate and nothing that can drift.
   *
   * @param router - The router, duck-typed so this module does not depend on `@stone-js/router`.
   * @param registries - How to resolve a name a route used instead of an inline value.
   * @returns This generator.
   */
  addRouter (router: RouterLike, registries: DerivationRegistries = {}): this {
    // A route's `auth` names a scheme, and the name is the application's to choose. What it stands for
    // is a bearer token, which is what `auth` checks, so the name is defined as one.
    if (registries.securityScheme !== undefined) { this.securitySchemes[registries.securityScheme] = BEARER_SCHEME }

    return this.addRoutes(routesFromRouter(router, registries))
  }

  addRoutes (routes: OpenApiRoute[]): this {
    for (const route of routes) {
      if (route.openapi !== undefined) {
        this.addPath(route.method, route.path, route.openapi)
      }
    }
    return this
  }

  /**
   * Build the OpenAPI document.
   *
   * @returns The document.
   */
  build (): OpenApiDocument {
    const paths = this.withUniqueOperationIds()
    const securitySchemes = this.requiredSecuritySchemes(paths)
    const hasComponents = Object.keys(this.schemas).length > 0 || Object.keys(securitySchemes).length > 0

    return {
      openapi: '3.0.3',
      info: this.info,
      ...(this.servers.length > 0 ? { servers: this.servers } : {}),
      ...(this.tags.length > 0 ? { tags: this.tags } : {}),
      paths,
      ...(hasComponents
        ? { components: { schemas: this.schemas, ...(Object.keys(securitySchemes).length > 0 ? { securitySchemes } : {}) } }
        : {})
    }
  }

  /**
   * The paths, with an `operationId` of its own on every operation.
   *
   * An `operationId` names an operation for whoever generates a client from the document, and two
   * operations with one name are two functions with one name. The router makes it easy to produce
   * that: a definition answering two methods carries one name, and a route with an optional segment
   * is two paths. The first operation keeps the name it was given, and a later one that would repeat
   * it takes its method as a suffix (`tasks.list.head`), then a counter if even that is taken.
   *
   * @returns The paths, where an operation that needed no new name is the very object that was added.
   */
  private withUniqueOperationIds (): Record<string, Record<string, unknown>> {
    const taken = new Set<string>()
    const paths: Record<string, Record<string, unknown>> = {}

    for (const [path, item] of Object.entries(this.paths)) {
      paths[path] = {}

      for (const [method, operation] of Object.entries(item)) {
        const id = (operation as { operationId?: string }).operationId

        if (id === undefined) {
          paths[path][method] = operation
          continue
        }

        const unique = this.uniqueId(id, method, taken)

        taken.add(unique)
        paths[path][method] = unique === id ? operation : { ...(operation as object), operationId: unique }
      }
    }

    return paths
  }

  /**
   * A name nobody has taken, as close to the wanted one as it can be.
   *
   * @param wanted - The name the operation was given.
   * @param method - The operation's method.
   * @param taken - The names already used.
   * @returns The wanted name, or the closest free one.
   */
  private uniqueId (wanted: string, method: string, taken: Set<string>): string {
    let candidate = wanted
    let count = 1

    while (taken.has(candidate)) {
      candidate = count === 1 ? `${wanted}.${method}` : `${wanted}.${method}.${count}`
      count++
    }

    return candidate
  }

  /**
   * The security schemes the operations require, each with its definition.
   *
   * A requirement naming a scheme nothing defines is a document no tool can use: a client generator
   * cannot know what to send. The schemes this generator derives are defined, and one an author wrote
   * by hand that nothing defines is reported, because the document cannot define what it cannot know.
   *
   * @param paths - The paths, with every operation.
   * @returns The definitions to publish.
   */
  private requiredSecuritySchemes (paths: Record<string, Record<string, unknown>>): Record<string, Record<string, unknown>> {
    const required = new Set(
      Object.values(paths).flatMap((item) => Object.values(item)).flatMap(
        (operation) => ((operation as { security?: Array<Record<string, string[]>> }).security ?? []).flatMap(Object.keys)
      )
    )
    const defined: Record<string, Record<string, unknown>> = {}

    for (const name of required) {
      if (this.securitySchemes[name] !== undefined) {
        defined[name] = this.securitySchemes[name]
      } else {
        this.onSkipped?.({
          what: `the security scheme "${name}"`,
          reason: 'an operation requires it and nothing defines it, so the document is not self-consistent'
        })
      }
    }

    return defined
  }

  /**
   * Assemble a single OpenAPI operation object.
   *
   * @param operation - The operation definition.
   * @returns The operation object.
   */
  private buildOperation (operation: OpenApiOperation): Record<string, unknown> {
    const result: Record<string, unknown> = {}

    if (operation.summary !== undefined) { result.summary = operation.summary }
    if (operation.description !== undefined) { result.description = operation.description }
    if (operation.tags !== undefined) { result.tags = operation.tags }
    // An unnamed route has no operation id, and `""` is not one: readers key generated clients off it.
    if (operation.operationId !== undefined && operation.operationId !== '') { result.operationId = operation.operationId }
    // A protected endpoint must SAY it is protected: a contract that omits it invites a caller to
    // try the endpoint unauthenticated and read the 401 as a bug.
    if (operation.security !== undefined) { result.security = operation.security }

    const parameters = [
      ...this.parametersFrom('path', operation.request?.params),
      ...this.parametersFrom('query', operation.request?.query),
      ...this.parametersFrom('header', operation.request?.headers),
      // Stated outright, for what a schema cannot express: a closed set of fragment names.
      ...(operation.parameters ?? [])
    ]
    if (parameters.length > 0) { result.parameters = parameters }

    if (operation.request?.body !== undefined) {
      const body = this.describe(operation.request.body, 'input', 'the request body')
      if (body !== undefined) {
        result.requestBody = { required: true, content: { 'application/json': { schema: body } } }
      }
    }

    const responses = operation.responses ?? { 200: { description: 'OK' } }
    result.responses = Object.fromEntries(
      Object.entries(responses).map(([code, response]) => {
        const item = response.schema === undefined
          ? undefined
          : this.describe(response.schema, 'output', `the ${code} response`)
        // A collection is a JSON array of what the schema describes, which is what a list answers.
        const described = item !== undefined && response.collection === true ? { type: 'array', items: item } : item
        return [
          code,
          described === undefined
            ? { description: response.description }
            : { description: response.description, content: { 'application/json': { schema: described } } }
        ]
      })
    )

    return result
  }

  /**
   * Describe one schema, and refuse to let it take the document with it.
   *
   * A conversion can fail for reasons that belong to a single schema: a transform has no output shape,
   * an engine may not know a construct. Before this, one such schema threw out of the whole generation
   * and the endpoint that served the contract answered 500, so an API documented nothing because one
   * of its bodies normalised a string.
   *
   * What it does instead is leave that one schema out and say so. The rest of the document stands, and
   * the gap is visible, which is the same rule the derivation already follows: a missing contract beats
   * a wrong one.
   *
   * @param schema - The schema to describe.
   * @param direction - Whether it describes what is sent or what is answered.
   * @param what - What is being described, for the diagnostic.
   * @returns The JSON Schema, or nothing when it could not be described.
   */
  private describe (schema: SchemaInput, direction: SchemaDirection, what: string): JsonSchema | undefined {
    try {
      return toJsonSchema(schema, direction, (reason) => this.onSkipped?.({ what, reason }))
    } catch (error: any) {
      this.onSkipped?.({ what, reason: String(error?.message ?? error) })
      return undefined
    }
  }

  /**
   * Turn an object schema into OpenAPI parameters for a given location.
   *
   * @param location - `path`, `query` or `header`.
   * @param schema - The object schema (optional).
   * @returns The parameter objects.
   */
  private parametersFrom (location: 'path' | 'query' | 'header', schema?: SchemaInput): Array<Record<string, unknown>> {
    if (schema === undefined) { return [] }

    const json = this.describe(schema, 'input', `the ${location} parameters`) ?? {}
    const properties = (json.properties ?? {}) as Record<string, JsonSchema>
    const required = new Set((json.required ?? []) as string[])

    return Object.entries(properties).map(([name, propertySchema]) => ({
      name,
      in: location,
      required: location === 'path' ? true : required.has(name),
      schema: propertySchema
    }))
  }
}

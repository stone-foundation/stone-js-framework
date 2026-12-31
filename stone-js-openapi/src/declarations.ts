/** A plain JSON Schema object. */
export type JsonSchema = Record<string, unknown>

/** Structural shape of a Zod schema (so this module never hard-depends on Zod). */
export interface ZodLike {
  safeParse: (data: unknown) => unknown
  _def: unknown
}

/** Either a Zod schema (converted to JSON Schema) or a raw JSON Schema object. */
export type SchemaInput = ZodLike | JsonSchema

/** HTTP methods an operation can use. */
export type OpenApiHttpMethod = 'get' | 'post' | 'put' | 'patch' | 'delete' | 'head' | 'options'

/** The `info` object of the document. */
export interface OpenApiInfo {
  title: string
  version: string
  description?: string
}

/** A server entry. */
export interface OpenApiServer {
  url: string
  description?: string
}

/** A single response definition. */
export interface OpenApiResponse {
  description: string
  schema?: SchemaInput
  /**
   * Whether the response is a collection: a JSON array of `schema`, not one `schema`.
   *
   * Derived for a `GET` that lists a resource, when the router also serves one item below it (`/tasks`
   * next to `/tasks/:id`). State it for a list the router gives no sign of, or state `false` where the
   * derivation read a list that is not one.
   */
  collection?: boolean
}

/** A single operation (one method on one path). */
export interface OpenApiOperation {
  summary?: string
  description?: string
  tags?: string[]
  operationId?: string
  request?: {
    body?: SchemaInput
    query?: SchemaInput
    params?: SchemaInput
    headers?: SchemaInput
  }
  responses?: Record<string | number, OpenApiResponse>

  /**
   * Parameters stated outright, merged with those derived from the request schemas.
   *
   * For anything a schema cannot express: the fragment a resource lets a caller select, for instance,
   * which is a closed set of names rather than a shape.
   */
  parameters?: Array<Record<string, unknown>>

  /**
   * Security requirements for this operation, as OpenAPI expects them.
   *
   * Derived from a route's `auth` and `authz` when the document is built from the router, so a
   * protected endpoint documents itself as protected without anyone restating it.
   */
  security?: Array<Record<string, string[]>>
}

/** A route to derive an operation from (generic — decoupled from the router). */
export interface OpenApiRoute {
  method: OpenApiHttpMethod | (string & {})
  path: string
  openapi?: OpenApiOperation
}

/** The generated OpenAPI document. */
export interface OpenApiDocument {
  openapi: string
  info: OpenApiInfo
  servers?: OpenApiServer[]
  tags?: Array<{ name: string, description?: string }>
  paths: Record<string, Record<string, unknown>>
  components?: {
    schemas: Record<string, JsonSchema>
    /** The security schemes operations require, defined whenever one does. */
    securitySchemes?: Record<string, Record<string, unknown>>
  }
}

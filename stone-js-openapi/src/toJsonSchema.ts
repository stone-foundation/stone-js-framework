import { zodToJsonSchema } from 'zod-to-json-schema'
import { JsonSchema, SchemaInput, ZodLike } from './declarations'

/**
 * Whether a value is a Zod schema (structurally — no runtime dependency on Zod).
 *
 * @param value - The value to test.
 * @returns True when it looks like a Zod schema.
 */
export function isZodSchema (value: unknown): value is ZodLike {
  const candidate = value as ZodLike | undefined
  return typeof candidate?.safeParse === 'function' && candidate?._def !== undefined
}

/**
 * Which side of the exchange a schema is being described for.
 *
 * It is not cosmetic. A request schema that normalises before it judges (a trimmed handle, an
 * upper-cased country) is a transform, and a transform has no output shape to describe: asking for one
 * throws. `input` is also the honest direction for a request, which is what the caller sends, before
 * coercion and defaults, and `output` is the honest one for a response.
 */
export type SchemaDirection = 'input' | 'output'

/**
 * Whether a schema knows how to describe itself.
 *
 * Zod 4 answers yes, and so does anything else that grew the same method. Asking the schema is
 * better than knowing its internals: the external converter reads Zod 3's `_def`, and a Zod 4 schema
 * still has a `_def` while holding something else inside it, so the conversion returned `{}`. An
 * empty object is a valid JSON Schema meaning "anything", which is why nothing failed: every
 * documented body and response silently became unconstrained.
 *
 * @param value - The value to test.
 * @returns True when the schema can convert itself.
 */
export function isSelfDescribing (value: unknown): value is { toJSONSchema: (options?: unknown) => JsonSchema } {
  return typeof (value as { toJSONSchema?: unknown } | undefined)?.toJSONSchema === 'function'
}

/**
 * What a schema carries when it could not be described: the library that wrote it, in an extension
 * keyword. OpenAPI 3.0 allows `x-` keywords on a Schema Object, so the placeholder is still a valid
 * schema, and a reader can tell "could not be described" from "accepts anything".
 */
const UNCONVERTED = 'x-stone-unconverted'

/**
 * Converts a schema input into a JSON Schema.
 *
 * Four ways in, in order: a schema that describes itself is asked to (Zod 4 and anything like it), a
 * Zod 3 schema goes through the external converter, a schema that implements Standard JSON Schema
 * (`~standard.jsonSchema`) is asked for the OpenAPI 3.0 target, and a plain JSON Schema object passes
 * through so any engine at all can be used.
 *
 * Anything else that is clearly a validation library's object (callable, or holding functions, which
 * no JSON Schema can) is not a JSON Schema and is never published as one. Valibot is the example: it
 * implements Standard Schema for validation, and its converter is a separate package this module does
 * not depend on. It becomes `{ description, 'x-stone-unconverted': '<library>' }`, a valid schema that
 * says what it is, and `onUnconverted` is told why so the gap is reported rather than silent.
 *
 * The document declares OpenAPI 3.0, so that dialect is requested: it is the difference between
 * `nullable: true` and a `anyOf` with a null branch, and between a document tools accept and one
 * they reject. A converter too old to know the dialect still answers, and what it brings from a later
 * draft is said the 3.0 way: `$schema` goes, a `null` in a type list becomes `nullable`, `examples`
 * becomes `example`, `const` becomes a one-value `enum`, a numeric `exclusiveMinimum` becomes the
 * boolean 3.0 has. A schema that needs none of it comes back as the same object it went in as.
 *
 * @param schema - The schema input.
 * @param direction - Whether it describes what is sent or what is answered.
 * @param onUnconverted - Told why when the schema could not be described and a placeholder stands in.
 * @returns The JSON Schema.
 */
export function toJsonSchema (
  schema: SchemaInput,
  direction: SchemaDirection = 'output',
  onUnconverted?: (reason: string) => void
): JsonSchema {
  return asOpenApi30(convert(schema, direction, onUnconverted))
}

/**
 * Convert with whichever way in the schema offers.
 *
 * @param schema - The schema input.
 * @param direction - Whether it describes what is sent or what is answered.
 * @param onUnconverted - Told why when a placeholder stands in.
 * @returns The JSON Schema, in whatever draft its converter spoke.
 */
function convert (schema: SchemaInput, direction: SchemaDirection, onUnconverted?: (reason: string) => void): JsonSchema {
  if (isSelfDescribing(schema)) {
    return openApiDialect(schema, direction)
  }
  if (isZodSchema(schema)) {
    return withoutDialect(zodToJsonSchema(schema as never, { target: 'openApi3', $refStrategy: 'none' }) as JsonSchema)
  }

  const standard = standardJsonSchema(schema)

  if (standard !== undefined) {
    try {
      return withoutDialect(standard[direction]({ target: 'openapi-3.0' }))
    } catch (error: any) {
      // The standard has a library throw rather than answer for a target it does not know. Anything
      // else would be a guess about which draft to publish.
      return placeholder(schema, `its Standard JSON Schema converter refused the OpenAPI 3.0 target (${String(error?.message ?? error)})`, onUnconverted)
    }
  }

  if (isLibrarySchema(schema)) {
    return placeholder(schema, 'it has no JSON Schema conversion this module can use without a new dependency', onUnconverted)
  }

  // A plain JSON Schema passes through, minus its draft marker: an application that converted a schema
  // itself has no way to know this document is OpenAPI 3.0, where `$schema` has no place.
  return withoutDialect(schema)
}

/**
 * The converter a schema offers through Standard JSON Schema, when it offers one.
 *
 * Standard JSON Schema is how an engine answers "what is your JSON Schema?" without this module
 * knowing the engine: `~standard.jsonSchema.input(options)` and `.output(options)`.
 *
 * @param value - The value to ask.
 * @returns The `input` and `output` converters, or `undefined`.
 */
function standardJsonSchema (value: unknown): { input: (options: { target: string }) => JsonSchema, output: (options: { target: string }) => JsonSchema } | undefined {
  const converter = (value as { '~standard'?: { jsonSchema?: { input?: unknown, output?: unknown } } } | undefined)?.['~standard']?.jsonSchema
  return typeof converter?.input === 'function' && typeof converter?.output === 'function'
    ? converter as ReturnType<typeof standardJsonSchema>
    : undefined
}

/**
 * Whether a value is a validation library's schema object rather than a JSON Schema.
 *
 * A JSON Schema is data. A function cannot be part of one, so a callable value, or one carrying a
 * method (`parse`, `safeParse`, `validate`, `~run`), was built by an engine. So was anything that
 * implements Standard Schema.
 *
 * @param value - The value to test.
 * @returns True when it is a library object.
 */
function isLibrarySchema (value: unknown): boolean {
  if (typeof value === 'function') { return true }
  if (typeof value !== 'object' || value === null) { return false }
  return '~standard' in value || Object.values(value).some((member) => typeof member === 'function')
}

/**
 * The schema published for one this module could not describe.
 *
 * @param schema - The library object.
 * @param why - The reason, for the report.
 * @param onUnconverted - Told the reason.
 * @returns The placeholder.
 */
function placeholder (schema: unknown, why: string, onUnconverted?: (reason: string) => void): JsonSchema {
  const vendor = (schema as { '~standard'?: { vendor?: unknown } } | undefined)?.['~standard']?.vendor
  const library = typeof vendor === 'string' ? vendor : undefined
  const subject = library === undefined ? 'schema' : `${library} schema`

  onUnconverted?.(`a ${subject} could not be described: ${why}, so the document carries a placeholder marked ${UNCONVERTED}`)

  return {
    description: `Not described: this ${subject} has no JSON Schema conversion available to @stone-js/openapi.`,
    [UNCONVERTED]: library ?? 'unknown'
  }
}

/**
 * Strip the draft marker an OpenAPI 3.0 document has nowhere to put.
 *
 * @param schema - A JSON Schema.
 * @returns The same schema, without `$schema`.
 */
function withoutDialect (schema: JsonSchema): JsonSchema {
  if (typeof schema !== 'object' || schema === null || !('$schema' in schema)) { return schema }
  // Copied only when there is something to remove, so a schema handed in untouched comes back
  // untouched, the same object it went in as.
  const { $schema: _dropped, ...rest } = schema as JsonSchema & { $schema?: string }
  return rest
}

/** Whether a value is a JSON object, which is what a schema is. */
function isObject (value: unknown): value is JsonSchema {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Whether two objects hold the same members, by identity: what changed is what was replaced. */
function sameMembers (left: JsonSchema, right: JsonSchema): boolean {
  const keys = Object.keys(left)
  return keys.length === Object.keys(right).length && keys.every((key) => left[key] === right[key])
}

/**
 * Say a schema the way an OpenAPI 3.0 Schema Object says it.
 *
 * 3.0 is an extended subset of JSON Schema draft 4, and what a converter or an author brings from
 * 2020-12 is not in it. Each of these is a rule a 3.0 tool enforces:
 *
 * - `type: ['string', 'null']` is `type: 'string'` and `nullable: true`;
 * - there is no `examples`, only `example`;
 * - there is no `const`, only a one-value `enum`;
 * - `exclusiveMinimum` and `exclusiveMaximum` are booleans qualifying `minimum` and `maximum`.
 *
 * It reaches the schemas inside a schema (`properties`, `items`, `additionalProperties`, `not`,
 * `allOf`, `anyOf`, `oneOf`) and nothing that merely looks like one, an `example` value for instance.
 * It does not mutate its input, and it returns the object it was given when there was nothing to say
 * differently.
 *
 * @param schema - A JSON Schema.
 * @returns The same schema, in the 3.0 dialect.
 */
function asOpenApi30 (schema: JsonSchema): JsonSchema {
  if (!isObject(schema)) { return schema }

  const next: JsonSchema = { ...schema }

  for (const key of ['items', 'not', 'additionalProperties']) {
    if (isObject(next[key])) { next[key] = asOpenApi30(next[key]) }
  }
  if (isObject(next.properties)) { next.properties = mapMembers(next.properties) }
  for (const key of ['allOf', 'anyOf', 'oneOf']) {
    if (Array.isArray(next[key])) { next[key] = mapList(next[key] as JsonSchema[]) }
  }

  nullableTypes(next)
  singleExample(next)
  constAsEnum(next)

  exclusiveBound(next, 'exclusiveMinimum', 'minimum', (exclusive, bound) => exclusive >= bound)
  exclusiveBound(next, 'exclusiveMaximum', 'maximum', (exclusive, bound) => exclusive <= bound)

  return sameMembers(schema, next) ? schema : next
}

/**
 * Replace `examples` by the `example` 3.0 has: the first of them, unless the schema already gives one.
 *
 * @param schema - The schema, rewritten in place (it is a copy).
 */
function singleExample (schema: JsonSchema): void {
  if (!('examples' in schema)) { return }

  const [first] = Array.isArray(schema.examples) ? schema.examples : []
  delete schema.examples
  if (first !== undefined && schema.example === undefined) { schema.example = first }
}

/**
 * Replace `const` by the one-value `enum` 3.0 has, unless the schema already lists its values.
 *
 * @param schema - The schema, rewritten in place (it is a copy).
 */
function constAsEnum (schema: JsonSchema): void {
  if (!('const' in schema)) { return }

  schema.enum ??= [schema.const]
  delete schema.const
}

/** The schemas of a `properties` map, said the 3.0 way; the same map when none changed. */
function mapMembers (members: JsonSchema): JsonSchema {
  const mapped = Object.fromEntries(Object.entries(members).map(([name, member]) => [name, asOpenApi30(member as JsonSchema)]))
  return sameMembers(members, mapped) ? members : mapped
}

/** The schemas of an `allOf`, `anyOf` or `oneOf`, said the 3.0 way; the same list when none changed. */
function mapList (members: JsonSchema[]): JsonSchema[] {
  const mapped = members.map(asOpenApi30)
  return mapped.every((member, index) => member === members[index]) ? members : mapped
}

/**
 * The types a schema's `type` lists, when it says something 3.0 cannot: a list, or `null` alone.
 *
 * @param type - The `type` of the schema.
 * @returns The listed types, or `undefined` for a `type` that 3.0 says as it is.
 */
function listedTypes (type: unknown): string[] | undefined {
  if (Array.isArray(type)) { return type as string[] }
  return type === 'null' ? ['null'] : undefined
}

/**
 * Replace a `type` that 3.0 cannot say: a list, or `null`.
 *
 * @param schema - The schema, rewritten in place (it is a copy).
 */
function nullableTypes (schema: JsonSchema): void {
  const listed = listedTypes(schema.type)

  if (listed === undefined) { return }

  const types = listed.filter((type) => type !== 'null')
  const nullable = types.length !== listed.length

  if (types.length === 1) {
    schema.type = types[0]
    if (nullable) { schema.nullable = true }
    return
  }

  delete schema.type

  if (types.length === 0) {
    // Only null: 3.0 has no `null` type, so it is a nullable schema that admits nothing else.
    schema.nullable = true
    schema.enum ??= [null]
    return
  }

  const union = { anyOf: types.map((type) => ({ type, ...(nullable ? { nullable: true } : {}) })) }

  // A schema already holding an `anyOf` keeps it: the union of types is one more thing it must satisfy.
  if (schema.anyOf === undefined) {
    schema.anyOf = union.anyOf
  } else {
    schema.allOf = [...(schema.allOf as unknown[] ?? []), union]
  }
}

/**
 * Turn a numeric `exclusiveMinimum` or `exclusiveMaximum` into the 3.0 boolean.
 *
 * Both a plain and an exclusive bound may be present, and both must hold, so the stricter one is kept.
 *
 * @param schema - The schema, rewritten in place (it is a copy).
 * @param exclusive - The exclusive keyword.
 * @param bound - The plain keyword it qualifies.
 * @param stricter - Whether the exclusive value is at least as strict as the plain one.
 */
function exclusiveBound (schema: JsonSchema, exclusive: string, bound: string, stricter: (exclusive: number, bound: number) => boolean): void {
  const value = schema[exclusive]

  if (typeof value !== 'number') { return }

  if (typeof schema[bound] !== 'number' || stricter(value, schema[bound])) {
    schema[bound] = value
    schema[exclusive] = true
  } else {
    Reflect.deleteProperty(schema, exclusive)
  }
}

/**
 * Ask a self-describing schema for the OpenAPI 3.0 dialect, and accept what it can give.
 *
 * @param schema - The schema.
 * @returns The JSON Schema.
 */
function openApiDialect (
  schema: { toJSONSchema: (options?: unknown) => JsonSchema },
  direction: SchemaDirection
): JsonSchema {
  const converted = ((): JsonSchema => {
    try {
      return schema.toJSONSchema({ target: 'openapi-3.0', io: direction })
    } catch {
      // A converter too old to know the dialect still describes the schema, which is worth far more
      // than nothing at all.
      return schema.toJSONSchema({ io: direction })
    }
  })()

  // `$schema` names a JSON Schema draft, and an OpenAPI 3.0 document has nowhere to put one.
  const { $schema: _dropped, ...rest } = converted as JsonSchema & { $schema?: string }

  return rest
}

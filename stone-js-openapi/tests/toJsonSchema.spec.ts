import { z } from 'zod'
// Zod 3 as it shipped, still published inside the Zod 4 package: the real implementation, with the
// `_def.typeName` shape the external converter reads, so the Zod 3 path is exercised against the
// library and not against a stand-in.
import { z as z3 } from 'zod/v3'
import { isZodSchema, toJsonSchema } from '../src/toJsonSchema'
import { openApi30Problems } from './support/openApi30'

describe('isZodSchema', () => {
  it('detects zod schemas and rejects plain objects', () => {
    expect(isZodSchema(z.string())).toBe(true)
    expect(isZodSchema(z3.string())).toBe(true)
    expect(isZodSchema({ type: 'string' })).toBe(false)
    expect(isZodSchema(undefined)).toBe(false)
  })
})

describe('toJsonSchema', () => {
  it('converts a zod schema to JSON Schema', () => {
    const json = toJsonSchema(z.object({ id: z.string() }))
    expect(json.type).toBe('object')
    expect((json.properties as any).id.type).toBe('string')
    expect(json.required).toContain('id')
  })

  it('passes a raw JSON Schema through untouched', () => {
    const raw = { type: 'integer', minimum: 0 }
    expect(toJsonSchema(raw)).toBe(raw)
  })
})

describe('a schema engine newer than the converter', () => {
  it('documents a Zod 4 schema instead of documenting nothing', () => {
    // Verified against the real library, not a stand-in: the external converter reads Zod 3's `_def`,
    // a Zod 4 schema still has a `_def` holding something else, and the conversion returned `{}`. An
    // empty object is a valid JSON Schema meaning "anything", which is why nothing ever failed: every
    // body and every response silently became unconstrained.
    const schema = z.object({ id: z.number(), name: z.string() })

    const json: any = toJsonSchema(schema as any)

    expect(json.type).toBe('object')
    expect(Object.keys(json.properties)).toEqual(['id', 'name'])
    expect(json.required).toEqual(['id', 'name'])
  })

  it('asks for the dialect the document declares', () => {
    // The document says OpenAPI 3.0, where a nullable string is `nullable: true` and not an `anyOf`
    // with a null branch. Tools reject the wrong dialect.
    const json: any = toJsonSchema(z.object({ tag: z.string().nullable() }) as any)

    expect(json.properties.tag).toMatchObject({ type: 'string', nullable: true })
    expect(json.$schema).toBeUndefined()
  })

  it('accepts any schema that can describe itself', () => {
    // The contract is a method, not a library: an engine nobody has written yet documents itself the
    // same way.
    const own = { toJSONSchema: () => ({ type: 'string', $schema: 'https://example.test/draft' }) }

    expect(toJsonSchema(own as any)).toEqual({ type: 'string' })
  })

  it('still converts a Zod 3 schema through the converter', () => {
    const json: any = toJsonSchema(z3.object({ id: z3.number(), tag: z3.string().nullable() }) as any)

    expect(json.type).toBe('object')
    expect(json.properties.id.type).toBe('number')
    expect(json.properties.tag).toMatchObject({ type: 'string', nullable: true })
    expect(json.$schema).toBeUndefined()
  })
})

describe('a schema that normalises before it judges', () => {
  it('describes a transform as what the caller sends', () => {
    // A request schema that trims and lowercases a handle is a transform, and a transform has no
    // output shape to describe: asking for one throws. A request is what the caller sends, so it is
    // described as input, which is both correct and possible.
    const schema = z.object({ handle: z.string().transform((value: string) => value.trim().toLowerCase()) })

    const json: any = toJsonSchema(schema as any, 'input')

    expect(json.type).toBe('object')
    expect(json.properties.handle.type).toBe('string')
  })

  it('is what the old default could not do', () => {
    // The defect: the derivation asked for the output shape of request schemas, so one normalising
    // body threw and the endpoint serving the contract answered 500 for the whole document.
    const schema = z.object({ handle: z.string().transform((value: string) => value.trim().toLowerCase()) })

    // Zod says it plainly: "Transforms cannot be represented in JSON Schema".
    expect(() => toJsonSchema(schema as any, 'output')).toThrow(/[Tt]ransform/)
  })

  it('drops a draft marker a hand-converted schema carries in', () => {
    // An application that converts a schema itself cannot know this document is OpenAPI 3.0, where
    // `$schema` has no place. One was found in a deployed contract.
    const converted = { $schema: 'http://json-schema.org/draft-07/schema#', type: 'object' }

    expect(toJsonSchema(converted as any)).toEqual({ type: 'object' })
  })
})

/**
 * A Valibot schema, as the library builds it. Valibot describes a schema as data (`kind`, `entries`,
 * `pipe`) plus the functions that run it, and it implements Standard Schema for validation only: its
 * JSON Schema converter is a separate package this module does not depend on.
 */
const valibotSchema = {
  kind: 'schema',
  type: 'object',
  expects: 'Object',
  async: false,
  entries: { title: { kind: 'schema', type: 'string', expects: 'string', async: false } },
  message: undefined,
  reference: () => {},
  '~standard': { version: 1, vendor: 'valibot', validate: () => ({ value: {} }) },
  '~run': () => ({ typed: true, value: {} })
}

describe('a schema from a library this module cannot convert', () => {
  it('never lets the library object into the document', () => {
    // The defect: anything that was not Zod passed through "as a JSON Schema", so a Valibot schema
    // was published as itself: `kind`, `entries`, `~standard`, none of which a contract reader knows.
    const json: any = toJsonSchema(valibotSchema as any, 'input')

    expect(json).not.toHaveProperty('kind')
    expect(json).not.toHaveProperty('entries')
    expect(json).not.toHaveProperty('~standard')
    expect(json).toEqual({
      description: 'Not described: this valibot schema has no JSON Schema conversion available to @stone-js/openapi.',
      'x-stone-unconverted': 'valibot'
    })
  })

  it('is a valid placeholder, marked so a reader can tell it from "anything goes"', () => {
    const document = {
      openapi: '3.0.3',
      info: { title: 'T', version: '1' },
      paths: { '/x': { post: { requestBody: { content: { 'application/json': { schema: toJsonSchema(valibotSchema as any, 'input') } } }, responses: { 200: { description: 'ok' } } } } }
    }

    expect(openApi30Problems(document)).toEqual([])
  })

  it('says why, so the gap is visible instead of silent', () => {
    const reasons: string[] = []

    toJsonSchema(valibotSchema as any, 'input', (reason) => reasons.push(reason))

    expect(reasons).toEqual([expect.stringContaining('valibot')])
  })

  it('treats anything callable, or holding a function, as a library rather than as data', () => {
    // A JSON Schema is data. A function cannot be in one, so its presence says an engine built this.
    const callable: any = Object.assign(() => {}, { toJsonSchemaLater: true })
    const withMethod = { type: 'object', parse: () => ({}) }

    expect(toJsonSchema(callable)).toMatchObject({ 'x-stone-unconverted': 'unknown' })
    expect(toJsonSchema(withMethod as any)).toMatchObject({ 'x-stone-unconverted': 'unknown' })
  })

  it('does not report a schema that is plain data', () => {
    const reasons: string[] = []

    toJsonSchema({ type: 'string' }, 'input', (reason) => reasons.push(reason))

    expect(reasons).toEqual([])
  })

  it('converts it when the library describes itself through Standard JSON Schema', () => {
    // Standard JSON Schema is the shared way for an engine to answer, with no dependency on the engine.
    // Zod implements it, so the real library stands in for any other that does: only the standard
    // surface is handed over, none of Zod's own `toJSONSchema`.
    const standardOnly = { '~standard': (z.object({ tag: z.string().nullable() }) as any)['~standard'] }

    const json: any = toJsonSchema(standardOnly as any, 'input')

    expect(json).toMatchObject({ type: 'object', properties: { tag: { type: 'string', nullable: true } } })
    expect(json).not.toHaveProperty('x-stone-unconverted')
  })

  it('asks the standard for the direction it is describing', () => {
    const calls: string[] = []
    const standard = {
      '~standard': {
        vendor: 'test',
        jsonSchema: {
          input: () => { calls.push('input'); return { type: 'string' } },
          output: () => { calls.push('output'); return { type: 'number' } }
        }
      }
    }

    expect(toJsonSchema(standard as any, 'input')).toEqual({ type: 'string' })
    expect(toJsonSchema(standard as any, 'output')).toEqual({ type: 'number' })
    expect(calls).toEqual(['input', 'output'])
  })

  it('falls back to the placeholder, and says why, when the standard refuses the OpenAPI 3.0 target', () => {
    // The standard says a library must throw rather than answer for a target it does not know.
    const reasons: string[] = []
    const refusing = {
      '~standard': {
        vendor: 'strict',
        jsonSchema: { input: () => { throw new Error('unsupported target: openapi-3.0') }, output: () => ({}) }
      }
    }

    const json = toJsonSchema(refusing as any, 'input', (reason) => reasons.push(reason))

    expect(json).toMatchObject({ 'x-stone-unconverted': 'strict' })
    expect(reasons[0]).toContain('unsupported target: openapi-3.0')
  })

  it('reports a refusal that is not an Error as what it is', () => {
    const reasons: string[] = []
    const refusing = { '~standard': { vendor: 'terse', jsonSchema: { input: () => { throw 'nope' }, output: () => ({}) } } } // eslint-disable-line no-throw-literal

    toJsonSchema(refusing as any, 'input', (reason) => reasons.push(reason))

    expect(reasons[0]).toContain('(nope)')
  })
})

describe('a schema written for a later draft than the document declares', () => {
  // The document is OpenAPI 3.0.3, whose Schema Object is an extended subset of JSON Schema draft 4.
  // What a hand-written or converted schema brings from 2020-12 has to be said the 3.0 way, or the
  // document is one a 3.0 tool refuses.
  const table: Array<[string, any, any]> = [
    ['a nullable type list', { type: ['string', 'null'] }, { type: 'string', nullable: true }],
    ['a type list without null', { type: ['string', 'number'] }, { anyOf: [{ type: 'string' }, { type: 'number' }] }],
    ['a nullable union of types', { type: ['string', 'number', 'null'] }, { anyOf: [{ type: 'string', nullable: true }, { type: 'number', nullable: true }] }],
    ['a null type alone', { type: 'null' }, { nullable: true, enum: [null] }],
    ['a null type alone, in a list', { type: ['null'] }, { nullable: true, enum: [null] }],
    ['a type list next to an anyOf', { type: ['string', 'number'], anyOf: [{ minLength: 1 }] }, { anyOf: [{ minLength: 1 }], allOf: [{ anyOf: [{ type: 'string' }, { type: 'number' }] }] }],
    ['examples', { type: 'string', examples: ['a', 'b'] }, { type: 'string', example: 'a' }],
    ['examples that is not a list', { type: 'string', examples: 'x' }, { type: 'string' }],
    ['a type list of one type', { type: ['string'] }, { type: 'string' }],
    ['examples next to an example', { type: 'string', example: 'x', examples: ['a'] }, { type: 'string', example: 'x' }],
    ['empty examples', { type: 'string', examples: [] }, { type: 'string' }],
    ['a const', { const: 'x' }, { enum: ['x'] }],
    ['a const next to an enum', { const: 'x', enum: ['x', 'y'] }, { enum: ['x', 'y'] }],
    ['a numeric exclusiveMinimum', { type: 'number', exclusiveMinimum: 0 }, { type: 'number', minimum: 0, exclusiveMinimum: true }],
    ['a numeric exclusiveMaximum', { type: 'number', exclusiveMaximum: 10 }, { type: 'number', maximum: 10, exclusiveMaximum: true }],
    ['an exclusive bound the plain one already beats', { type: 'number', minimum: 5, exclusiveMinimum: 1 }, { type: 'number', minimum: 5 }],
    ['an exclusive bound that beats the plain one', { type: 'number', maximum: 9, exclusiveMaximum: 3 }, { type: 'number', maximum: 3, exclusiveMaximum: true }],
    ['a boolean exclusive bound, which is already 3.0', { type: 'number', minimum: 0, exclusiveMinimum: true }, { type: 'number', minimum: 0, exclusiveMinimum: true }]
  ]

  it.each(table)('says %s the 3.0 way', (_name, input, expected) => {
    expect(toJsonSchema(input)).toEqual(expected)
  })

  it('reaches every schema inside a schema, and no value that only looks like one', () => {
    const input = {
      type: 'object',
      properties: {
        a: { type: ['string', 'null'] },
        // a property NAMED like a keyword is a property, and an example value is data
        type: { type: 'string', example: { type: ['x', 'null'] } }
      },
      items: { const: 1 },
      additionalProperties: { examples: [true] },
      not: { const: 2 },
      allOf: [{ const: 3 }],
      anyOf: [{ const: 4 }],
      oneOf: [{ const: 5 }]
    }

    expect(toJsonSchema(input as any)).toEqual({
      type: 'object',
      properties: {
        a: { type: 'string', nullable: true },
        type: { type: 'string', example: { type: ['x', 'null'] } }
      },
      items: { enum: [1] },
      additionalProperties: { example: true },
      not: { enum: [2] },
      allOf: [{ enum: [3] }],
      anyOf: [{ enum: [4] }],
      oneOf: [{ enum: [5] }]
    })
  })

  it('writes the keys of the document in the same order, since tools read it as text', () => {
    const input = {
      title: 'T',
      type: ['string', 'null'],
      examples: ['a'],
      const: 'x',
      minimum: 0,
      exclusiveMinimum: 1,
      properties: { p: { const: 1, examples: [2], type: ['number', 'null'] } }
    }

    expect(JSON.stringify(toJsonSchema(input as any))).toBe(
      '{"title":"T","type":"string","minimum":1,"exclusiveMinimum":true,' +
      '"properties":{"p":{"type":"number","nullable":true,"example":2,"enum":[1]}},' +
      '"nullable":true,"example":"a","enum":["x"]}'
    )
  })

  it('also fixes what a schema engine brought, such as an example a Zod schema carries', () => {
    const json: any = toJsonSchema(z.object({ title: z.string().meta({ examples: ['write the contract'] }) }) as any)

    expect(json.properties.title).toMatchObject({ type: 'string', example: 'write the contract' })
    expect(json.properties.title).not.toHaveProperty('examples')
  })

  it('hands back what is not an object as it came, rather than making a schema of it', () => {
    expect(toJsonSchema(undefined as any)).toBeUndefined()
    expect(toJsonSchema(null as any)).toBeNull()
    expect(toJsonSchema('string' as any)).toBe('string')
  })

  it('hands back the very object it was given when there was nothing to say differently', () => {
    const raw = { type: 'object', properties: { id: { type: 'integer', minimum: 0 } }, required: ['id'] }

    expect(toJsonSchema(raw)).toBe(raw)
  })

  it('produces nothing a 3.0 schema may not hold', () => {
    const schema = toJsonSchema({
      type: 'object',
      properties: { a: { type: ['string', 'null'], examples: ['x'] }, b: { const: 1 }, c: { type: 'number', exclusiveMinimum: 0 } }
    })
    const document = {
      openapi: '3.0.3',
      info: { title: 'T', version: '1' },
      paths: { '/x': { get: { responses: { 200: { description: 'ok', content: { 'application/json': { schema } } } } } } }
    }

    expect(openApi30Problems(document)).toEqual([])
  })
})

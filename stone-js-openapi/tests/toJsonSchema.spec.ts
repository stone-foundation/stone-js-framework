import { z } from 'zod'
// Zod 3 as it shipped, still published inside the Zod 4 package: the real implementation, with the
// `_def.typeName` shape the external converter reads, so the Zod 3 path is exercised against the
// library and not against a stand-in.
import { z as z3 } from 'zod/v3'
import { isZodSchema, toJsonSchema } from '../src/toJsonSchema'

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

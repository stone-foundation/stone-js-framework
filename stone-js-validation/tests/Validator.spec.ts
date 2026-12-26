import { z } from 'zod'
// Zod 3 as it shipped, still published inside the Zod 4 package: the real implementation, so an
// application that has not moved yet is checked against the library and not against a stand-in.
import { z as z3 } from 'zod/v3'
import { Validator } from '../src/Validator'
import { fromZod, isZodLike } from '../src/adapters/zod'
import { resolveSchema } from '../src/schema'
import { ValidationError } from '../src/errors/ValidationError'
import { fromStandard, isStandardSchema } from '../src/adapters/standardSchema'
import { NativeSchema, StandardSchemaV1, ZodLikeSchema } from '../src/declarations'

const UserSchema = z.object({ name: z.string().min(2), age: z.number().int().positive() })

describe('adapters/zod', () => {
  it('adapts a passing zod schema', () => {
    const schema = fromZod(z.string())
    expect(schema.validate('hi')).toEqual({ success: true, value: 'hi' })
  })

  it('normalises zod issues (path, message, code)', () => {
    const result = fromZod(UserSchema).validate({ name: 'a', age: -1 })
    expect(result.success).toBe(false)
    if (result.success) return
    expect(result.issues).toHaveLength(2)
    expect(result.issues[0].path).toEqual(['name'])
    expect(typeof result.issues[0].message).toBe('string')
    expect(result.issues[0].code).toBeDefined()
  })

  it('stringifies symbol path segments', () => {
    const sym = Symbol('secret')
    const fake: ZodLikeSchema = {
      safeParse: () => ({ success: false, error: { issues: [{ message: 'bad', path: [sym, 0], code: 'custom' }] } })
    }
    const result = fromZod(fake).validate({})
    expect(result.success).toBe(false)
    if (result.success) return
    expect(result.issues[0].path).toEqual([String(sym), 0])
  })

  it('detects zod-like schemas', () => {
    expect(isZodLike(z.string())).toBe(true)
    expect(isZodLike({})).toBe(false)
    expect(isZodLike(undefined)).toBe(false)
  })
})

describe('adapters/standardSchema', () => {
  it('adapts a passing standard schema (real zod ~standard)', () => {
    const schema = fromStandard(z.string() as unknown as StandardSchemaV1<string>)
    expect(schema.validate('ok')).toEqual({ success: true, value: 'ok' })
  })

  it('normalises standard issues incl. {key} path objects and symbols', () => {
    const sym = Symbol('k')
    const fake: StandardSchemaV1 = {
      '~standard': {
        version: 1,
        vendor: 'test',
        validate: () => ({ issues: [{ message: 'nope', path: ['a', { key: 1 }, sym] }] })
      }
    }
    const result = fromStandard(fake).validate({})
    expect(result.success).toBe(false)
    if (result.success) return
    expect(result.issues[0].path).toEqual(['a', 1, String(sym)])
  })

  it('handles issues without a path', () => {
    const fake: StandardSchemaV1 = {
      '~standard': { version: 1, vendor: 'test', validate: () => ({ issues: [{ message: 'root' }] }) }
    }
    const result = fromStandard(fake).validate(1)
    expect(result.success).toBe(false)
    if (result.success) return
    expect(result.issues[0].path).toEqual([])
  })

  it('throws on asynchronous standard schemas', () => {
    const fake: StandardSchemaV1 = {
      '~standard': { version: 1, vendor: 'test', validate: async () => ({ value: 1 }) }
    }
    expect(() => fromStandard(fake).validate(1)).toThrow(ValidationError)
  })

  it('detects standard schemas', () => {
    expect(isStandardSchema(z.string())).toBe(true)
    expect(isStandardSchema({})).toBe(false)
    expect(isStandardSchema({ '~standard': { version: 2 } })).toBe(false)
  })
})

describe.each([
  ['Zod 4', () => z.object({ name: z.string().min(2), tags: z.array(z.string()) })],
  ['Zod 3', () => z3.object({ name: z3.string().min(2), tags: z3.array(z3.string()) })]
])('a real %s schema, which this module never imports', (_line, build) => {
  // The message text is Zod's own and differs between the two lines ("String must contain at least 2
  // character(s)" against "Too small: expected string to have >=2 characters"), so what an
  // application can rely on is where the failure is and what kind it is.
  const bad = { name: 'a', tags: [1] }

  it('is resolved and normalised, path and rule code of each failure included', () => {
    const schema = resolveSchema(build() as any)

    expect(schema.validate({ name: 'ok', tags: ['a'] })).toEqual({ success: true, value: { name: 'ok', tags: ['a'] } })

    const result = schema.validate(bad)
    expect(result.success).toBe(false)
    if (result.success) return
    expect(result.issues.map((issue) => issue.path)).toEqual([['name'], ['tags', 0]])
    expect(result.issues.map((issue) => issue.code)).toEqual(['too_small', 'invalid_type'])
    expect(result.issues.every((issue) => issue.message.length > 0)).toBe(true)
  })

  it('is normalised through the safeParse adapter, codes included', () => {
    const result = fromZod(build() as any).validate(bad)

    expect(result.success).toBe(false)
    if (result.success) return
    expect(result.issues.map((issue) => [issue.path, issue.code])).toEqual([
      [['name'], 'too_small'],
      [['tags', 0], 'invalid_type']
    ])
  })
})

describe('resolveSchema', () => {
  it('prefers a zod-like schema, then standard schema, then native', () => {
    const native: NativeSchema<number> = { validate: (d) => ({ success: true, value: d as number }) }
    expect(resolveSchema(native).validate(5)).toEqual({ success: true, value: 5 })
    expect(resolveSchema(z.string()).validate('x')).toEqual({ success: true, value: 'x' })
    const zodLike: ZodLikeSchema<string> = { safeParse: (d) => ({ success: true, data: d as string }) }
    expect(resolveSchema(zodLike).validate('y')).toEqual({ success: true, value: 'y' })
  })

  it('throws on an unrecognised schema', () => {
    expect(() => resolveSchema({} as any)).toThrow(ValidationError)
  })

  it('reads a schema that is both zod-like and standard through safeParse, the only entry that carries the rule code', () => {
    const both = {
      safeParse: () => ({ success: false as const, error: { issues: [{ message: 'too short', path: ['name'], code: 'too_small' }] } }),
      '~standard': { version: 1 as const, vendor: 'test', validate: () => ({ issues: [{ message: 'too short', path: ['name'] }] }) }
    }

    expect(resolveSchema(both as any).validate({})).toEqual({
      success: false,
      issues: [{ path: ['name'], message: 'too short', code: 'too_small' }]
    })
  })

  it('still reads a standard schema that has no safeParse (Valibot, ArkType) through its standard entry', () => {
    const standardOnly: StandardSchemaV1 = {
      '~standard': { version: 1, vendor: 'test', validate: () => ({ issues: [{ message: 'nope', path: ['age'] }] }) }
    }

    expect(resolveSchema(standardOnly).validate({})).toEqual({
      success: false,
      issues: [{ path: ['age'], message: 'nope' }]
    })
  })

  it('does not let a schema with an asynchronous rule pass as valid', () => {
    // A Zod schema refusing to be read synchronously: the application hears about it instead of the
    // value going through unchecked.
    const schema = z.object({ n: z.number().refine(async (value) => value > 1) })

    expect(() => Validator.create().assert(schema, { n: 0 })).toThrow()
  })
})

describe('Validator', () => {
  const validator = Validator.create()

  it('validate returns a normalised result', () => {
    expect(validator.validate(z.number(), 3)).toEqual({ success: true, value: 3 })
    expect(validator.validate(z.number(), 'x').success).toBe(false)
  })

  it('assert returns the value or throws ValidationError with issues', () => {
    expect(validator.assert(UserSchema, { name: 'Bob', age: 30 })).toEqual({ name: 'Bob', age: 30 })
    try {
      validator.assert(UserSchema, { name: '', age: 0 })
      expect.unreachable()
    } catch (error: any) {
      expect(error).toBeInstanceOf(ValidationError)
      expect(error.issues.length).toBeGreaterThan(0)
    }
  })

  it('isValid returns a boolean', () => {
    expect(validator.isValid(z.string(), 'a')).toBe(true)
    expect(validator.isValid(z.string(), 1)).toBe(false)
  })
})

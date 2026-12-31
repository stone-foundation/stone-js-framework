import { z } from 'zod'
import { defineResource } from '../src/defineResource'
import { ResourceContractError } from '../src/errors/ResourceContractError'

/**
 * What a resource answers under `onViolation: 'warn'` when the data breaks the contract, schema shape
 * by schema shape. The projection is rebuilt from what the schema declares, and it errs towards
 * leaving out: these pin the shapes it can read and the ones it refuses to guess about.
 */
const project = async (schema: unknown, value: unknown): Promise<unknown> =>
  await defineResource({ schema: schema as any }, { onViolation: 'warn' }).item(value as any)

describe('a projection under `warn` is what the schema declares of the data', () => {
  let warn: ReturnType<typeof vi.spyOn>

  beforeEach(() => { warn = vi.spyOn(console, 'warn').mockImplementation(() => {}) })
  afterEach(() => { warn.mockRestore() })

  it('keeps the declared fields and nothing else, at every depth', async () => {
    const schema = z.object({ id: z.number(), missing: z.string(), owner: z.object({ name: z.string() }), tags: z.array(z.object({ label: z.string() })) })
    const value = { id: 1, secret: 'x', owner: { name: 'Ada', token: 'x' }, tags: [{ label: 'a', token: 'x' }] }

    await expect(project(schema, value)).resolves.toEqual({ id: 1, owner: { name: 'Ada' }, tags: [{ label: 'a' }] })
  })

  it('reads through optional, nullable and default wrappers', async () => {
    const schema = z.object({
      missing: z.string(),
      a: z.object({ x: z.number() }).optional(),
      b: z.array(z.object({ y: z.number() })).nullable(),
      c: z.object({ z: z.number() }).default({ z: 0 })
    })

    await expect(project(schema, { a: { x: 1, hidden: 1 }, b: [{ y: 2, hidden: 2 }], c: { z: 3, hidden: 3 } }))
      .resolves.toEqual({ a: { x: 1 }, b: [{ y: 2 }], c: { z: 3 } })
  })

  it('leaves out a value that broke the contract, and an entry of a list that did', async () => {
    const schema = z.object({ id: z.number(), name: z.string(), tags: z.array(z.string()) })

    await expect(project(schema, { id: 1, name: 7, tags: ['a', 2, 'c'] })).resolves.toEqual({ id: 1, tags: ['a', 'c'] })
  })

  it('does not drop a whole object because one of its own rules failed', async () => {
    // A rule on the object itself (a refinement) leaves its fields to be judged one by one.
    const schema = z.object({ id: z.number(), inner: z.object({ a: z.number() }).refine(() => false) }).refine(() => false)

    await expect(project(schema, { id: 1, inner: { a: 1, b: 2 } })).resolves.toEqual({ id: 1, inner: { a: 1 } })
  })

  it('does not take a list for an object, nor an object for a list', async () => {
    const schema = z.object({ obj: z.object({ a: z.number() }), list: z.array(z.number()) })

    await expect(project(schema, { obj: [{ a: 1 }], list: { 0: 1 } })).resolves.toEqual({})
  })

  it('keeps scalars and dates under a schema it cannot read, and nothing that has fields', async () => {
    const when = new Date('2026-01-01T00:00:00Z')
    const schema = z.object({
      missing: z.string(),
      either: z.union([z.object({ a: z.string() }), z.string()]),
      at: z.date(),
      rec: z.record(z.string(), z.string())
    })

    await expect(project(schema, { either: 'text', at: when, rec: { k: 'v' } })).resolves.toEqual({ either: 'text', at: when })
    await expect(project(schema, { either: { a: 'x' }, at: when })).resolves.toEqual({ at: when })
  })

  it('refuses to answer when the whole value is under a schema it cannot read', async () => {
    const union = z.union([z.object({ a: z.number() }), z.object({ b: z.number() })])

    await expect(project(union, { c: 1 })).rejects.toThrow(ResourceContractError)
    await expect(project(union, { c: 1 })).rejects.toThrow(/does not say which fields it exposes/)
  })

  it('refuses a schema written in a dialect it cannot read fields from', async () => {
    // A native schema exposing only `validate`: it can run, but nothing says which fields it names.
    const native = { validate: (data: any) => data?.name === undefined ? { success: false, issues: [{ message: 'name is required', path: ['name'] }] } : { success: true, value: data } }

    await expect(project(native, { id: 1, passwordHash: 'SECRET-HASH' })).rejects.toThrow(ResourceContractError)
  })
})

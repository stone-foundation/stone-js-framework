import { z } from 'zod'
import { defineConfig, defineStoneApp, type IBlueprint } from '@stone-js/core'
import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { defineRoutes, routerBlueprint } from '@stone-js/router'
import { httpCoreBlueprint, jsonHttpResponse, notFoundHttpResponse } from '@stone-js/http-core'
import { resourcesBlueprint } from '../../src/options/ResourcesBlueprint'
import { defineResource } from '../../src/defineResource'

/**
 * What leaves the process when a projection breaks the contract it publishes, measured on a real
 * application sent a real request through the full kernel.
 *
 * A resource exists so that a model can carry a field nobody may read (a password hash, an internal
 * flag) and still not publish it. The policy that decides what to do about a breach must therefore
 * never be a way to publish the model: whichever way it is set, the hidden field stays hidden.
 */

const user = defineResource({ schema: z.object({ id: z.number(), name: z.string() }) })

type Handler = () => unknown

const send = async (handler: Handler, onViolation?: 'throw' | 'warn', resource: unknown = user, envelope?: string): Promise<{ status: number, body: any, raw: string }> => {
  const Config = defineConfig((blueprint: IBlueprint) => {
    if (onViolation !== undefined) { blueprint.set('stone.resources.onViolation', onViolation) }
    if (envelope !== undefined) { blueprint.set('stone.resources.envelope', { payload: envelope }) }
  })
  const routes = defineRoutes([{ path: '/u', method: 'GET', handler, resource } as any])
  const app = await createTestApp({
    envFile: false,
    modules: [httpCoreBlueprint, defineStoneApp({ name: 'violations' }, [routerBlueprint, resourcesBlueprint]), Config, routes]
  })

  const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/u' }))
  const raw = typeof response.content === 'string' ? response.content : JSON.stringify(response.content)

  // A JSON response carries its payload as text; the object is what a caller reads out of it.
  return { status: response.statusCode ?? 200, body: typeof response.content === 'string' ? JSON.parse(response.content) : response.content, raw }
}

describe('onViolation: warn publishes the contract, never the model', () => {
  let warn: ReturnType<typeof vi.spyOn>

  beforeEach(() => { warn = vi.spyOn(console, 'warn').mockImplementation(() => {}) })
  afterEach(() => { warn.mockRestore() })

  it('drops the fields the schema does not describe, even when the model breaks the contract', async () => {
    // `name` is required and missing: the contract is broken. The model also carries two fields
    // that must never leave, and a warning is not a licence to publish them.
    const { status, body, raw } = await send(() => ({ id: 1, passwordHash: 'SECRET-HASH', internal: true }), 'warn')

    expect(status).toBe(200)
    expect(body).toEqual({ id: 1 })
    expect(raw).not.toContain('SECRET-HASH')
    expect(raw).not.toContain('internal')
  })

  it('still writes the breach to the log', async () => {
    await send(() => ({ id: 1, passwordHash: 'SECRET-HASH' }), 'warn')

    expect(warn).toHaveBeenCalledOnce()
    expect(String(warn.mock.calls[0][0])).toContain('name')
    expect(String(warn.mock.calls[0][0])).not.toContain('SECRET-HASH')
  })

  it('leaves out a field of the wrong type instead of publishing it', async () => {
    // `name` is present but is an object that carries a secret: a value that breaks the contract is
    // not what the contract promised, so it does not go out either.
    const { body, raw } = await send(() => ({ id: 1, name: { secret: 'SECRET-HASH' }, passwordHash: 'SECRET-HASH' }), 'warn')

    expect(body).toEqual({ id: 1 })
    expect(raw).not.toContain('SECRET-HASH')
  })

  it('projects nested objects and collections by their own schema', async () => {
    const account = defineResource({
      schema: z.object({
        id: z.number(),
        email: z.string(),
        profile: z.object({ name: z.string() }).optional(),
        tags: z.array(z.object({ label: z.string() })),
        note: z.string().nullable()
      })
    })

    // `email` is missing, so the contract is broken, and the nested objects hold hidden fields.
    const { body, raw } = await send(() => ({
      id: 1,
      profile: { name: 'Ada', ssn: 'SECRET-SSN' },
      tags: [{ label: 'a', token: 'SECRET-TOKEN' }, { label: 'b', token: 'SECRET-TOKEN' }],
      note: null,
      passwordHash: 'SECRET-HASH'
    }), 'warn', account)

    expect(body).toEqual({ id: 1, profile: { name: 'Ada' }, tags: [{ label: 'a' }, { label: 'b' }], note: null })
    expect(raw).not.toContain('SECRET')
  })

  it('refuses to answer when the schema does not say which fields it exposes', async () => {
    // A union of objects cannot be read for its keys. Guessing would mean publishing what nobody
    // declared, so this falls back to the one answer that cannot leak.
    const either = defineResource({
      schema: z.union([z.object({ kind: z.literal('a'), a: z.string() }), z.object({ kind: z.literal('b'), b: z.string() })])
    })

    const { status, raw } = await send(() => ({ kind: 'c', passwordHash: 'SECRET-HASH' }), 'warn', either)

    expect(status).toBe(500)
    expect(raw).not.toContain('SECRET-HASH')
  })

  it('keeps an object nested under an unreadable schema out of the answer', async () => {
    const holder = defineResource({
      schema: z.object({
        id: z.number(),
        name: z.string(),
        extra: z.union([z.object({ a: z.string() }), z.object({ b: z.string() })]).optional(),
        at: z.date()
      })
    })

    const when = new Date('2026-01-01T00:00:00Z')
    const { body, raw } = await send(() => ({ id: 1, extra: { c: 'SECRET-HASH' }, at: when }), 'warn', holder)

    expect(body).toEqual({ id: 1, at: when })
    expect(raw).not.toContain('SECRET-HASH')
  })

  it('answers a valid model exactly as it does without the policy', async () => {
    const { body } = await send(() => ({ id: 1, name: 'Ada', passwordHash: 'SECRET-HASH' }), 'warn')

    expect(body).toEqual({ id: 1, name: 'Ada' })
    expect(warn).not.toHaveBeenCalled()
  })
})

describe('the default policy still refuses to answer', () => {
  it('answers 500, and publishes nothing, when the model breaks the contract', async () => {
    const { status, raw } = await send(() => ({ id: 1, passwordHash: 'SECRET-HASH' }))

    expect(status).toBe(500)
    expect(raw).not.toContain('SECRET-HASH')
  })
})

describe('an error response on a resource route is an error, not a contract breach', () => {
  it('lets a 404 the handler returned through, with its status and its body', async () => {
    // The projection held the error body (`{ error }`) against the user schema, found `id` and `name`
    // missing, and turned an honest 404 into a 500.
    const { status, body } = await send(() => notFoundHttpResponse({ error: 'No such user.' }))

    expect(status).toBe(404)
    expect(body).toEqual({ error: 'No such user.' })
  })

  it('lets a 4xx through under the warn policy too', async () => {
    const { status, body } = await send(() => jsonHttpResponse({ error: 'Gone.' }, 410), 'warn')

    expect(status).toBe(410)
    expect(body).toEqual({ error: 'Gone.' })
  })

  it('lets a 5xx the handler chose through, unprojected', async () => {
    const { status, body } = await send(() => jsonHttpResponse({ error: 'Try later.' }, 503))

    expect(status).toBe(503)
    expect(body).toEqual({ error: 'Try later.' })
  })

  it('still projects a successful response, whatever its status', async () => {
    const { status, body } = await send(() => jsonHttpResponse({ id: 1, name: 'Ada', passwordHash: 'SECRET-HASH' }, 201))

    expect(status).toBe(201)
    expect(body).toEqual({ id: 1, name: 'Ada' })
  })
})

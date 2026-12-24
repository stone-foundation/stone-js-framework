import { z } from 'zod'
import { validationBlueprint } from '../src/options/ValidationBlueprint'
import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { defineErrorHandler, defineStoneApp } from '@stone-js/core'
import { defineRoutes, routerBlueprint } from '@stone-js/router'
import { httpCoreBlueprint, jsonHttpResponse } from '@stone-js/http-core'

/**
 * The route middleware publishes what it validated in the event's metadata, under `validatedBody`,
 * `validatedQuery` and so on. `event.get(key)` looks the key up in the route parameters, then the body,
 * then the query string, and only then in the metadata, so a client who sends a field called
 * `validatedBody` was answered with their own value in place of the one the schema produced: a value
 * no schema ever looked at, read under a name that says it was validated.
 *
 * These are real requests through the real kernel, the real router and the real middleware, with a
 * real zod schema. A handler reads the value both ways, the way an application written before this
 * was fixed does (`get`) and the way it should (`getMetadataValue`).
 */

const NewTask = z.object({ title: z.string().trim().min(1) })
const Listing = z.object({ page: z.coerce.number().int().min(1).default(1) })

const readsBoth = (name: string) => (event: any): Record<string, unknown> => ({
  viaGet: event.get(name),
  viaMetadata: event.getMetadataValue(name)
})

const Application = defineStoneApp({ name: 'forged-input' }, [httpCoreBlueprint, routerBlueprint, validationBlueprint])

const Refusal = defineErrorHandler(
  (error: any) => jsonHttpResponse({ issues: error.issues }, 422),
  { error: 'ValidationError' }
)

const Routes = defineRoutes([
  [readsBoth('validatedBody'), { path: '/tasks', method: 'POST', validation: NewTask }],
  [readsBoth('validatedQuery'), { path: '/tasks', method: 'GET', validation: { query: Listing } }],
  [readsBoth('validatedBody'), { path: '/both', method: 'POST', validation: { body: NewTask, query: Listing } }],
  [readsBoth('validatedBody'), { path: '/unvalidated', method: 'POST' }]
])

const send = async (method: string, url: string, body: Record<string, unknown> = {}): Promise<any> => {
  const app = await createTestApp({ envFile: false, modules: [Application, Refusal, Routes] as any })
  return await app.send(makeIncomingHttpEvent({ method, url, body }))
}

const issuePaths = (response: any): string[] => (JSON.parse(response.content).issues ?? []).map((issue: any) => issue.path.join('.'))

describe('what a route validated is what the handler reads', () => {
  it('publishes the parsed body, and `get` and `getMetadataValue` agree for an honest request', async () => {
    const response = await send('POST', '/tasks', { title: '  write  ' })

    expect(response.statusCode).not.toBe(422)
    expect(response.content).toEqual({ viaGet: { title: 'write' }, viaMetadata: { title: 'write' } })
  })

  it('publishes the parsed query, coerced and defaulted', async () => {
    const response = await send('GET', '/tasks?page=3')

    expect(response.content).toEqual({ viaGet: { page: 3 }, viaMetadata: { page: 3 } })
  })
})

describe('a client cannot put a value in the place of what was validated', () => {
  it('refuses a body that carries a field named like the validated body, whatever it holds', async () => {
    const response = await send('POST', '/tasks', { title: 'write', validatedBody: { title: '', role: 'admin' } })

    expect(response.statusCode).toBe(422)
    expect(issuePaths(response)).toContain('body.validatedBody')
  })

  it('refuses the same name sent in the query string, on a route that validates the body', async () => {
    const response = await send('POST', '/tasks?validatedBody=%7B%22title%22%3A%22FORGED%22%7D', { title: 'write' })

    expect(response.statusCode).toBe(422)
    expect(issuePaths(response)).toContain('query.validatedBody')
  })

  it('refuses a query that carries a field named like the validated query', async () => {
    const response = await send('GET', '/tasks?page=2&validatedQuery=FORGED')

    expect(response.statusCode).toBe(422)
    expect(issuePaths(response)).toContain('query.validatedQuery')
  })

  it('names every forged field at once, next to the ordinary issues', async () => {
    const response = await send('POST', '/both?validatedQuery=FORGED', { validatedBody: 'FORGED' })

    expect(response.statusCode).toBe(422)
    expect(issuePaths(response)).toEqual(expect.arrayContaining(['body.title', 'body.validatedBody', 'query.validatedQuery']))
  })

  it('does not refuse a field that only looks like a reserved name', async () => {
    const response = await send('POST', '/tasks', { title: 'write', validated: true, validatedAt: 'noon', validatedby: 'ada' })

    expect(response.statusCode).not.toBe(422)
    expect(response.content.viaMetadata).toEqual({ title: 'write' })
  })

  it('leaves a route that validates nothing alone: nothing is published, so nothing is shadowed', async () => {
    const response = await send('POST', '/unvalidated', { validatedBody: 'whatever the client sent' })

    expect(response.statusCode).not.toBe(422)
    expect(response.content).toEqual({ viaGet: 'whatever the client sent' })
  })
})

import { defineStoneApp } from '@stone-js/core'
import { createTestApp } from '@stone-js/testing'
import { OutgoingHttpResponse } from '@stone-js/http-core'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { defineRoutes, routerBlueprint } from '@stone-js/router'
import { nodeHttpAdapterBlueprint } from '@stone-js/node-http-adapter'
import { rateLimitBlueprint } from '../src/options/RateLimitBlueprint'
import { MemoryRateLimiter } from '../src/drivers/MemoryRateLimiter'

/**
 * What a handler can answer, and what each answer looks like once the platform has resolved it.
 *
 * A route handler returns whatever it likes: the kernel turns that value into a response only after
 * the route middleware have run, so a middleware wrapping `next` is handed the raw value. `undefined`
 * and `null` are legitimate answers (a handler that did its work and has nothing to say), and the
 * HTTP platform resolves them to an empty 200.
 */
const answers: Record<string, () => unknown> = {
  undefined: () => undefined,
  null: () => null,
  'an empty object': () => ({}),
  'an empty string': () => '',
  zero: () => 0,
  false: () => false,
  'a string': () => 'pong',
  'a document': () => ({ ok: true })
}

/**
 * A real application: the Node HTTP platform, the router and `@stone-js/rate-limit`, booted through the
 * real kernel. Every answer is served twice, on a route with no budget and on a route with one, so the
 * budget is the only thing that differs between the two.
 */
const bootApplication = async (): Promise<{ get: (url: string) => Promise<any> }> => {
  const Application = defineStoneApp({ name: 'EmptyResponse' }, [nodeHttpAdapterBlueprint, routerBlueprint, rateLimitBlueprint])

  const routes: Array<[() => unknown, Record<string, unknown>]> = []

  for (const [name, answer] of Object.entries(answers)) {
    const slug = name.replace(/ /g, '-')

    routes.push([answer, { path: `/free/${slug}`, method: 'GET', name: `free-${slug}` }])
    routes.push([answer, { path: `/limited/${slug}`, method: 'GET', name: `limited-${slug}`, rateLimit: { max: 3, window: 60, by: 'address' } }])
  }

  routes.push([
    () => OutgoingHttpResponse.create({ statusCode: 201, content: 'created' }),
    { path: '/limited/response', method: 'GET', name: 'limited-response', rateLimit: { max: 3, window: 60, by: 'address' } }
  ])

  const app = await createTestApp({ modules: [Application, defineRoutes(routes as any)], envFile: false })

  return { get: async (url) => await app.send(makeIncomingHttpEvent({ method: 'GET', url })) }
}

describe('a budget never turns a valid answer into an error', () => {
  afterEach(() => { MemoryRateLimiter.create().clear() })

  it.each(Object.keys(answers))('answers %s on a route with a budget exactly as it does without one', async (name) => {
    const app = await bootApplication()
    const slug = name.replace(/ /g, '-')

    const without = await app.get(`/free/${slug}`)
    const budgeted = await app.get(`/limited/${slug}`)

    expect(without.statusCode, `the route without a budget answered ${without.statusCode}`).toBe(200)
    expect(budgeted.statusCode, `the same handler with a budget answered ${budgeted.statusCode}: ${budgeted.content}`).toBe(200)
    expect(budgeted.content).toEqual(without.content)
  })

  it('still counts an empty answer, and refuses with a 429 once the budget is spent', async () => {
    const app = await bootApplication()

    const statuses: number[] = []
    let refusal: any

    for (let call = 0; call < 4; call++) {
      refusal = await app.get('/limited/undefined')
      statuses.push(refusal.statusCode)
    }

    expect(statuses).toEqual([200, 200, 200, 429])
    expect(Number(refusal.getHeader('Retry-After'))).toBeGreaterThan(0)
  })
})

describe('a budget still reports where the caller stands on an answer that exists', () => {
  afterEach(() => { MemoryRateLimiter.create().clear() })

  it('publishes the budget headers on a response the handler built, and leaves the rest of it alone', async () => {
    const app = await bootApplication()

    const first = await app.get('/limited/response')
    const second = await app.get('/limited/response')

    expect(first.statusCode).toBe(201)
    expect(first.content).toBe('created')
    expect(first.getHeader('RateLimit-Limit')).toBe('3')
    expect(first.getHeader('RateLimit-Remaining')).toBe('2')
    expect(Number(first.getHeader('RateLimit-Reset'))).toBeGreaterThan(0)
    expect(second.getHeader('RateLimit-Remaining')).toBe('1')
  })
})

import type { OutgoingHttpResponse } from '@stone-js/http-core'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { createTestApp, TestClient, TestResponse } from '@stone-js/testing'

/**
 * The tasks API, through the real kernel.
 *
 * Nothing is mocked and no module is listed: `createTestApp()` discovers `app/**` as the build does,
 * and every `send` is a new event with a new container, as in production. The default store is the
 * one the starter ships, so what these tests see persist is what survives between real requests.
 * They compare counts instead of absolute ids because the store is shared by the whole file.
 */
describe('Tasks API', () => {
  const create = async (app: TestClient, body: Record<string, unknown>, url = '/tasks'): Promise<TestResponse<OutgoingHttpResponse>> =>
    await app.send<OutgoingHttpResponse>(makeIncomingHttpEvent({ method: 'POST', url, body }))

  const list = async (app: TestClient): Promise<Array<{ id: number, title: string }>> => {
    const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/tasks' }))

    return response.json<Array<{ id: number, title: string }>>()
  }

  it('creates a task and answers 201 with it as JSON', async () => {
    const app = await createTestApp()

    const response = await create(app, { title: 'Write the spec' })

    expect(response.statusCode).toBe(201)
    expect(response.headers.get('content-type')).toContain('application/json')
    expect(response.json()).toEqual({ id: expect.any(Number), title: 'Write the spec' })
  })

  it('keeps a task from one event to the next, which a field on a service never could', async () => {
    const app = await createTestApp()
    const before = await list(app)

    const first = (await create(app, { title: 'First' })).json<{ id: number }>()
    const second = (await create(app, { title: 'Second' })).json<{ id: number }>()
    const after = await list(app)

    expect(second.id).toBe(first.id + 1)
    expect(after).toHaveLength(before.length + 2)
    expect(after.slice(-2)).toEqual([{ id: first.id, title: 'First' }, { id: second.id, title: 'Second' }])
  })

  it('trims the title', async () => {
    const app = await createTestApp()

    const response = await create(app, { title: '  Padded  ' })

    expect(response.statusCode).toBe(201)
    expect(response.json()).toMatchObject({ title: 'Padded' })
  })

  it.each([
    ['a missing title', {}],
    ['a blank title', { title: '   ' }],
    ['a title that is not text', { title: 42 }],
    ['a title over 120 characters', { title: 'x'.repeat(121) }]
  ])('refuses %s with 422 and says why, and stores nothing', async (_name, body) => {
    const app = await createTestApp()
    const before = await list(app)

    const response = await create(app, body)

    expect(response.statusCode).toBe(422)
    expect(response.json()).toEqual({ error: 'A task needs a title of 1 to 120 characters.' })
    expect(await list(app)).toEqual(before)
  })

  it('accepts a title of exactly 120 characters', async () => {
    const app = await createTestApp()

    const response = await create(app, { title: 'x'.repeat(120) })

    expect(response.statusCode).toBe(201)
  })

  it('reads the title from the body only, never from the query string', async () => {
    const app = await createTestApp()

    const response = await create(app, {}, '/tasks?title=Forged')

    expect(response.statusCode).toBe(422)
  })

  it('answers 404 on a route it does not have', async () => {
    const app = await createTestApp()

    const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/nope' }))

    expect(response.statusCode).toBe(404)
  })
})

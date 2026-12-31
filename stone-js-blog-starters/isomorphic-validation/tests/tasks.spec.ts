import { createTestApp, TestResponse } from '@stone-js/testing'
import { OutgoingHttpResponse } from '@stone-js/http-core'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'

/**
 * The whole API, booted in memory and asked real questions.
 *
 * Nothing is mocked and nothing is listed: `createTestApp()` discovers `app/**`, and each event goes
 * through the kernel production runs, including the `@Validation()` module and the error handler.
 * If these pass the API works; if they fail it is broken. A test that stubbed the framework's own
 * decorators or faked the event could pass while every request answered 500.
 */
describe('POST /tasks', () => {
  const create = async (body?: Record<string, unknown>, url = '/tasks'): Promise<TestResponse<OutgoingHttpResponse>> => {
    const app = await createTestApp()
    return await app.send<OutgoingHttpResponse>(makeIncomingHttpEvent({ method: 'POST', url, body }))
  }

  it('creates a task from a valid body', async () => {
    const response = await create({ title: 'Write docs' })

    expect(response.statusCode).toBe(201)
    expect(String(response.getHeader('content-type'))).toContain('application/json')
    expect(response.json()).toEqual({ id: expect.any(Number), title: 'Write docs', done: false })
  })

  it('keeps an explicit done flag', async () => {
    const response = await create({ title: 'Already done', done: true })

    expect(response.statusCode).toBe(201)
    expect(response.json()).toMatchObject({ title: 'Already done', done: true })
  })

  it('hands the handler the parsed value: keys the schema does not declare are stripped', async () => {
    const response = await create({ title: 'Stripped', admin: true })

    expect(response.statusCode).toBe(201)
    expect(response.json()).toEqual({ id: expect.any(Number), title: 'Stripped', done: false })
  })

  it('answers 422 and lists every issue at once, keyed by source and field', async () => {
    const response = await create({ title: 5, done: 'yes' })
    const { message, errors } = response.json<{ message: string, errors: Record<string, string[]> }>()

    expect(response.statusCode).toBe(422)
    expect(String(response.getHeader('content-type'))).toContain('application/json')
    expect(message).toBe('The given data failed validation.')
    expect(Object.keys(errors).sort()).toEqual(['body.done', 'body.title'])
    expect(errors['body.title']).toHaveLength(1)
    expect(errors['body.done']).toHaveLength(1)
  })

  it('refuses an empty title', async () => {
    const response = await create({ title: '' })

    expect(response.statusCode).toBe(422)
    expect(Object.keys(response.json<{ errors: object }>().errors)).toEqual(['body.title'])
  })

  it('refuses a title of 121 characters and accepts one of 120', async () => {
    expect((await create({ title: 'x'.repeat(121) })).statusCode).toBe(422)
    expect((await create({ title: 'x'.repeat(120) })).statusCode).toBe(201)
  })

  it('refuses a request with no body', async () => {
    const response = await create()

    expect(response.statusCode).toBe(422)
    expect(response.json<{ errors: Record<string, string[]> }>().errors).toHaveProperty(['body.title'])
  })

  it('stores nothing for a refused task', async () => {
    const app = await createTestApp()
    const before = (await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/tasks' }))).json<unknown[]>().length

    const refused = await app.send(makeIncomingHttpEvent({ method: 'POST', url: '/tasks', body: { title: '' } }))
    expect(refused.statusCode).toBe(422)

    const after = (await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/tasks' }))).json<unknown[]>().length
    expect(after).toBe(before)
  })

  it('refuses a client that sends the framework\'s own key', async () => {
    // `validatedBody` is what the module publishes once the check has passed. A request that carries a
    // field of that name, in the body or in the query string, is refused: a handler never reads a
    // value a client wrote in the place of the one the schema produced.
    const inBody = await create({ title: 'real', validatedBody: { title: 'forged' } })
    const inQuery = await create({ title: 'real' }, '/tasks?validatedBody=forged')

    expect(inBody.statusCode).toBe(422)
    expect(Object.keys(inBody.json<{ errors: object }>().errors)).toEqual(['body.validatedBody'])
    expect(inQuery.statusCode).toBe(422)
    expect(Object.keys(inQuery.json<{ errors: object }>().errors)).toEqual(['query.validatedBody'])
  })
})

describe('GET /tasks', () => {
  it('lists the tasks created by earlier requests', async () => {
    const app = await createTestApp()
    const created = (await app.send(makeIncomingHttpEvent({ method: 'POST', url: '/tasks', body: { title: 'Listed later' } }))).json<{ id: number }>()

    // A new event is a new container: the task is still there because the store is the application's,
    // not a field on a service the kernel rebuilt.
    const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/tasks' }))

    expect(response.statusCode).toBe(200)
    expect(response.json<Array<{ id: number }>>().map(({ id }) => id)).toContain(created.id)
  })
})

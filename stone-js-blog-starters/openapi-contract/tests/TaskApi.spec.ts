import { createTestApp, TestResponse } from '@stone-js/testing'
import { OutgoingHttpResponse } from '@stone-js/http-core'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'

/**
 * The API, booted in memory and asked real questions.
 *
 * Nothing is mocked and nothing is listed: `createTestApp()` discovers `app/**` and the event goes
 * through the kernel production runs, validation module and error handler included. A test that
 * stubbed the framework's decorators would pass while the endpoint answered 500.
 */
describe('POST /tasks', () => {
  const create = async (body: Record<string, unknown>): Promise<TestResponse<OutgoingHttpResponse>> => {
    const app = await createTestApp()
    return await app.send<OutgoingHttpResponse>(makeIncomingHttpEvent({ method: 'POST', url: '/tasks', body }))
  }

  it('creates a task and answers 201 with the published shape', async () => {
    const response = await create({ title: 'Ship it' })

    expect(response.statusCode).toBe(201)
    expect(response.getHeader('content-type')).toContain('application/json')
    expect(response.json()).toEqual({ id: expect.stringMatching(/^[0-9a-f-]{36}$/), title: 'Ship it', done: false })
  })

  it('does not publish what the resource does not describe', async () => {
    const body = (await create({ title: 'Ship it' })).json<Record<string, unknown>>()

    expect(Object.keys(body).sort()).toEqual(['done', 'id', 'title'])
    expect(body).not.toHaveProperty('createdAt')
  })

  it('keeps nothing between requests: every call is a new task', async () => {
    const first = (await create({ title: 'Same title' })).json<{ id: string }>()
    const second = (await create({ title: 'Same title' })).json<{ id: string }>()

    expect(first.id).not.toBe(second.id)
  })

  it('accepts a title of exactly 120 characters', async () => {
    expect((await create({ title: 'x'.repeat(120) })).statusCode).toBe(201)
  })

  it.each([
    ['an empty title', { title: '' }, 'body.title'],
    ['a title of 121 characters', { title: 'x'.repeat(121) }, 'body.title'],
    ['a missing title', {}, 'body.title'],
    ['a title that is not a string', { title: 5 }, 'body.title']
  ])('rejects %s with 422 and names the field', async (_name, body, field) => {
    const response = await create(body)

    expect(response.statusCode).toBe(422)
    expect(response.getHeader('content-type')).toContain('application/json')
    expect(response.json()).toEqual({
      message: 'The given data failed validation.',
      errors: { [field]: [expect.any(String)] }
    })
  })

  it('refuses a key a caller forged in the place of the checked body', async () => {
    const response = await create({ title: 'legit', validatedBody: { title: 'forged' } })

    expect(response.statusCode).toBe(422)
    expect(Object.keys(response.json<{ errors: object }>().errors)).toEqual(['body.validatedBody'])
  })
})

describe('GET /health', () => {
  it('answers for the platform', async () => {
    const app = await createTestApp()
    const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/health' }))

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ status: 'ok' })
  })
})

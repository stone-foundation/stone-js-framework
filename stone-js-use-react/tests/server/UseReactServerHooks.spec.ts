// @vitest-environment node
import { OutgoingHttpResponse } from '@stone-js/http-core'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { onPreparingResponse } from '../../src/UseReactPageHooks'
import { onPreparingServerResponse } from '../../src/server/UseReactServerHooks'

/**
 * What a server answers a client that asked for JSON, with the events and responses a server has.
 * The shared hook, which renders the pages, is the only double: what is under test is the decision
 * that is taken before it, and the answer that is built instead of it.
 */
vi.mock('../../src/UseReactPageHooks', () => ({ onPreparingResponse: vi.fn() }))

const BROWSER = 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8'

const logger = { error: vi.fn() }
const container = { make: vi.fn() } as any

const request = (headers: Record<string, string>): ReturnType<typeof makeIncomingHttpEvent> => {
  return makeIncomingHttpEvent({ method: 'POST', url: '/tasks', headers })
}

/** What the kernel hands over for an error nothing answered: the status, and the error in the content. */
const failure = (statusCode: number, error: Error): OutgoingHttpResponse => {
  return OutgoingHttpResponse.create({ statusCode, content: { error } })
}

const bodyOf = (response: OutgoingHttpResponse): unknown => JSON.parse(String(response.content))

beforeEach(() => {
  vi.clearAllMocks()
  container.make.mockReturnValue(logger)
})

describe('onPreparingServerResponse, for a client that wants JSON', () => {
  const json = { accept: 'application/json' }

  it('answers an error nothing handled with { error }, the status the handler chose, and logs it', async () => {
    const event = request(json)
    const error = new Error('The task could not be saved.')
    const response = failure(409, error)

    await onPreparingServerResponse({ container, event, response })

    expect(response.statusCode).toBe(409)
    expect(String(response.getHeader('content-type'))).toContain('application/json')
    expect(bodyOf(response)).toEqual({ error: 'The task could not be saved.' })
    expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('/tasks'), { error })
    expect(onPreparingResponse).not.toHaveBeenCalled()
  })

  it('keeps the message an error declares for itself', async () => {
    const error = Object.assign(new Error('Conflict'), { statusMessage: 'That title is already taken.' })
    const response = failure(409, error)

    await onPreparingServerResponse({ container, event: request(json), response })

    expect(bodyOf(response)).toEqual({ error: 'That title is already taken.' })
  })

  it('never says more than "Internal Server Error" for a server error', async () => {
    const response = failure(503, new Error('connect ECONNREFUSED db.internal.example:5432'))

    await onPreparingServerResponse({ container, event: request(json), response })

    expect(response.statusCode).toBe(503)
    expect(bodyOf(response)).toEqual({ error: 'Internal Server Error' })
    expect(JSON.stringify(response.content)).not.toContain('db.internal')
  })

  it('leaves the body a controller or an error handler produced as it is', async () => {
    const body = { message: 'Invalid input', errors: [{ field: 'title', message: 'Expected string' }] }
    const response = OutgoingHttpResponse.create({ statusCode: 422, content: body })

    await onPreparingServerResponse({ container, event: request(json), response })

    expect(response.statusCode).toBe(422)
    expect(response.content).toEqual(body)
    expect(logger.error).not.toHaveBeenCalled()
    expect(onPreparingResponse).not.toHaveBeenCalled()
  })

  it('leaves an error response that has no content at all', async () => {
    const response = OutgoingHttpResponse.create({ statusCode: 404 })

    await onPreparingServerResponse({ container, event: request(json), response })

    expect(response.statusCode).toBe(404)
    expect(onPreparingResponse).not.toHaveBeenCalled()
  })

  it('does not fail the answer because logging failed', async () => {
    container.make.mockImplementation(() => { throw new Error('no logger') })
    const response = failure(500, new Error('boom'))

    await onPreparingServerResponse({ container, event: request(json), response })

    expect(bodyOf(response)).toEqual({ error: 'Internal Server Error' })
  })

  it('hands a response that is not an error to the shared hook, which renders the page', async () => {
    const options = { container, event: request(json), response: OutgoingHttpResponse.create({ statusCode: 200, content: { ok: true } }) }

    await onPreparingServerResponse(options)

    expect(onPreparingResponse).toHaveBeenCalledWith(options)
  })
})

describe('onPreparingServerResponse, for a client with no preference', () => {
  it('answers JSON to a request that sends a JSON body', async () => {
    const response = failure(500, new Error('boom'))

    await onPreparingServerResponse({ container, event: request({ 'content-type': 'application/json' }), response })

    expect(bodyOf(response)).toEqual({ error: 'Internal Server Error' })
    expect(onPreparingResponse).not.toHaveBeenCalled()
  })

  it('answers JSON to an XMLHttpRequest', async () => {
    const response = failure(500, new Error('boom'))

    await onPreparingServerResponse({ container, event: request({ 'x-requested-with': 'XMLHttpRequest' }), response })

    expect(bodyOf(response)).toEqual({ error: 'Internal Server Error' })
  })

  it.each([
    ['sends no header at all', {}],
    ['accepts anything', { accept: '*/*' }],
    ['sends a form', { 'content-type': 'application/x-www-form-urlencoded' }]
  ])('keeps the page for a client that %s', async (_, headers) => {
    const options = { container, event: request(headers), response: failure(500, new Error('boom')) }

    await onPreparingServerResponse(options)

    expect(onPreparingResponse).toHaveBeenCalledWith(options)
    expect(logger.error).not.toHaveBeenCalled()
  })
})

describe('onPreparingServerResponse, for a client that wants a page', () => {
  it('keeps the page for a browser, even when it sends a JSON body or says it is an XMLHttpRequest', async () => {
    const browsers: Array<Record<string, string>> = [
      { accept: BROWSER },
      { accept: 'text/html', 'content-type': 'application/json' },
      { accept: 'text/html', 'x-requested-with': 'XMLHttpRequest' }
    ]

    for (const headers of browsers) {
      const options = { container, event: request(headers), response: failure(500, new Error('boom')) }

      await onPreparingServerResponse(options)

      expect(onPreparingResponse).toHaveBeenLastCalledWith(options)
    }

    expect(onPreparingResponse).toHaveBeenCalledTimes(3)
  })
})

describe('onPreparingServerResponse, and what the answer depends on', () => {
  const vary = (response: OutgoingHttpResponse): string => String(response.getHeader('vary') ?? '')

  it('says an error response varies on Accept, whether the client got JSON or the page', async () => {
    const asJson = failure(500, new Error('boom'))
    const asPage = failure(500, new Error('boom'))

    await onPreparingServerResponse({ container, event: request({ accept: 'application/json' }), response: asJson })
    await onPreparingServerResponse({ container, event: request({ accept: BROWSER }), response: asPage })

    expect(vary(asJson)).toContain('Accept')
    expect(vary(asPage)).toContain('Accept')
  })

  it('adds Accept to what the response already varies on, never in place of it', async () => {
    const response = failure(500, new Error('boom')).addVary('Origin')

    await onPreparingServerResponse({ container, event: request({ accept: 'application/json' }), response })

    expect(vary(response)).toContain('Origin')
    expect(vary(response)).toContain('Accept')
  })

  it('says nothing of it for an answer that is not an error', async () => {
    const response = OutgoingHttpResponse.create({ statusCode: 200, content: { ok: true } })

    await onPreparingServerResponse({ container, event: request({ accept: 'application/json' }), response })

    expect(vary(response)).toBe('')
  })
})


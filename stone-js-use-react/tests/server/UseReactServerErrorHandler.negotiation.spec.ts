// @vitest-environment node
import { IBlueprint, ILogger, Logger, AdapterEventBuilder, AdapterErrorContext } from '@stone-js/core'
import { UseReactServerErrorHandler } from '../../src/server/UseReactServerErrorHandler'

/**
 * What the adapter error handler answers, for the shapes of raw request that server adapters hand
 * over: a plain headers object (Node, Lambda), a list for a repeated header, a Fetch `Headers`, no
 * headers at all, headers nothing can read. The same fixture application answers real requests over
 * a real socket in `AdapterErrors.spec.ts`; this one covers what only another platform would send.
 *
 * The builder is the framework's own, and its options are what the platform would be told to send.
 * Rendering the HTML page is not what is under test here (the real-server suite renders it), so the
 * page is replaced by a marker.
 */

type Sent = Record<string, any>

class ClientError extends Error {
  readonly statusCode: number = 404
  readonly name = 'ClientError'
}

describe('UseReactServerErrorHandler negotiation', () => {
  let handler: UseReactServerErrorHandler

  beforeEach(() => {
    // The handler reports what it answers; no application booted here, so no logger either.
    const logger = { error: vi.fn() } as unknown as ILogger
    vi.spyOn(Logger, 'getInstance').mockReturnValue(logger)
    handler = new UseReactServerErrorHandler({ blueprint: {} as unknown as IBlueprint, logger })
    vi.spyOn(handler as any, 'getErrorBody').mockResolvedValue('<html>the error page</html>')
  })

  afterEach(() => { vi.restoreAllMocks() })

  const answer = async (error: unknown, rawEvent?: unknown): Promise<Sent> => {
    const rawResponseBuilder = AdapterEventBuilder.create<Sent, Sent>({ resolver: (options) => options })
    const context = { rawEvent, rawResponseBuilder } as unknown as AdapterErrorContext<unknown, unknown, unknown>

    const builder = await handler.handle(error, context)

    return (builder as unknown as AdapterEventBuilder<Sent, Sent>).build()
  }

  const contentType = (sent: Sent): string | null => (sent.headers as Headers).get('content-type')
  const vary = (sent: Sent): string | null => (sent.headers as Headers).get('vary')

  it('answers JSON to a client whose headers are a plain object', async () => {
    const sent = await answer(new ClientError('Tenant acme is suspended.'), { headers: { accept: 'application/json' } })

    expect(sent.statusCode).toBe(404)
    expect(contentType(sent)).toBe('application/json; charset=utf-8')
    expect(vary(sent)).toBe('Accept')
    expect(JSON.parse(sent.body)).toEqual({ error: 'Tenant acme is suspended.' })
  })

  it('reads the headers of a platform that keeps a repeated header as a list', async () => {
    const sent = await answer(new ClientError('Nope.'), { headers: { accept: ['text/plain', 'application/json'], 'x-trace': undefined } })

    expect(contentType(sent)).toBe('application/json; charset=utf-8')
  })

  it('reads the headers of a platform that hands over a Fetch `Headers`', async () => {
    const sent = await answer(new ClientError('Nope.'), { headers: new Headers({ Accept: 'application/json' }) })

    expect(contentType(sent)).toBe('application/json; charset=utf-8')
  })

  it('reads the headers of a platform that does not lowercase them', async () => {
    const sent = await answer(new ClientError('Nope.'), { headers: { Accept: 'application/json', 'Content-Type': 'application/json' } })

    expect(contentType(sent)).toBe('application/json; charset=utf-8')
  })

  it('answers the page to a client that prefers one, and says the answer depends on Accept', async () => {
    const sent = await answer(new ClientError('Nope.'), { headers: { accept: 'text/html,*/*;q=0.8' } })

    expect(sent.statusCode).toBe(404)
    expect(contentType(sent)).toBe('text/html')
    expect(vary(sent)).toBe('Accept')
    expect(sent.body).toBe('<html>the error page</html>')
  })

  it('answers the page, and says nothing about Accept, when there is no request to read', async () => {
    for (const rawEvent of [undefined, null, {}, { headers: null }, { headers: 'accept: application/json' }]) {
      const sent = await answer(new ClientError('Nope.'), rawEvent)

      expect(contentType(sent)).toBe('text/html')
      expect(vary(sent)).toBeNull()
      expect(sent.body).toBe('<html>the error page</html>')
    }
  })

  it('answers the page, and says nothing about Accept, when the headers cannot be read', async () => {
    // A header name no `Headers` accepts: reading the request must never fail an error response.
    const sent = await answer(new ClientError('Nope.'), { headers: { 'not a header name': 'application/json' } })

    expect(sent.statusCode).toBe(404)
    expect(contentType(sent)).toBe('text/html')
    expect(vary(sent)).toBeNull()
  })

  describe('the status', () => {
    const json = { headers: { accept: 'application/json' } }

    it('is the status of the cause, where the Node adapter reads it', async () => {
      const sent = await answer(Object.assign(new Error('Too large'), { cause: { status: 413 } }), json)

      expect(sent.statusCode).toBe(413)
    })

    it('is the statusCode of the cause, where the Lambda and Fetch adapters also read it', async () => {
      const sent = await answer(Object.assign(new Error('Gone'), { cause: { statusCode: 410 } }), json)

      expect(sent.statusCode).toBe(410)
    })

    it('is the statusCode of the error, which is what http-core errors carry', async () => {
      const sent = await answer(new ClientError('Missing'), json)

      expect(sent.statusCode).toBe(404)
    })

    it('prefers the cause, as the Node adapter does', async () => {
      const sent = await answer(Object.assign(new ClientError('Missing'), { cause: { status: 400 } }), json)

      expect(sent.statusCode).toBe(400)
    })

    it('skips a claim that is not an error status and takes the next one', async () => {
      const sent = await answer(Object.assign(new ClientError('Missing'), { cause: { status: 200 } }), json)

      expect(sent.statusCode).toBe(404)
    })

    it('is 500 when the error claims none, or something that is not a status', async () => {
      for (const error of [
        new Error('plain'),
        Object.assign(new Error('a string'), { statusCode: '404' }),
        Object.assign(new Error('success'), { statusCode: 200 }),
        Object.assign(new Error('a redirect'), { statusCode: 302 }),
        Object.assign(new Error('out of range'), { statusCode: 1000 }),
        Object.assign(new Error('fractional'), { statusCode: 404.5 }),
        Object.assign(new Error('no cause status'), { cause: {} })
      ]) {
        expect((await answer(error, json)).statusCode).toBe(500)
      }
    })

    it('hides the message of a server error from a JSON client, whatever it says', async () => {
      const sent = await answer(new Error('connect ECONNREFUSED db-primary.internal:5432'), json)

      expect(JSON.parse(sent.body)).toEqual({ error: 'Internal Server Error' })
    })
  })
})

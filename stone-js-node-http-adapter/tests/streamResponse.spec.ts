import http from 'node:http'
import { Readable } from 'node:stream'
import { once } from 'node:events'
import { RunningApp, send, serveHandler } from './helpers/serveApp'

/** `ReadableStream.from` exists in Node 22 but not yet in the type library the tests are checked against. */
const readableStreamFrom = (chunks: Uint8Array[]): ReadableStream<Uint8Array> =>
  (ReadableStream as unknown as { from: (source: Iterable<Uint8Array>) => ReadableStream<Uint8Array> }).from(chunks)

/**
 * A reader of a streamed response: it hands each chunk to the test as it arrives, so the test can
 * tell a stream that is sent as it is produced from one that is held back and sent at the end.
 */
function open (url: string, options: { method?: string } = {}): Promise<{ response: http.IncomingMessage, request: http.ClientRequest }> {
  return new Promise((resolve, reject) => {
    const request = http.request(url, { method: options.method ?? 'GET', agent: false }, (response) => resolve({ response, request }))
    request.on('error', reject)
    request.end()
  })
}

describe('a handler that returns a stream', () => {
  let app: RunningApp | undefined

  afterEach(async () => {
    await app?.stop()
    app = undefined
  })

  it.each([
    ['a Node Readable', () => Readable.from([Buffer.from('chunk one, '), Buffer.from('chunk two')])],
    ['a Web ReadableStream', () => readableStreamFrom([new TextEncoder().encode('chunk one, '), new TextEncoder().encode('chunk two')])]
  ])('sends the bytes of %s, not its fields written as JSON', async (_name, makeStream) => {
    app = await serveHandler(() => makeStream())

    const answer = await send(`${app.url}/`)

    expect(answer.status).toBe(200)
    expect(answer.body.toString('utf-8')).toBe('chunk one, chunk two')
    expect(answer.headers['content-length']).toBeUndefined()
    expect(answer.headers['transfer-encoding']).toBe('chunked')
    expect(answer.headers['content-type']).toMatch(/^application\/octet-stream/)
  })

  it('keeps the type and the status the handler gave it', async () => {
    const { createHttpResponse } = await import('@stone-js/http-core')

    app = await serveHandler(() => createHttpResponse(Readable.from(['data: hello\n\n']), 201, { 'Content-Type': 'text/event-stream' }))

    const answer = await send(`${app.url}/`)

    expect(answer.status).toBe(201)
    expect(answer.headers['content-type']).toMatch(/^text\/event-stream/)
    expect(answer.body.toString('utf-8')).toBe('data: hello\n\n')
  })

  it('sends a chunk as soon as it is produced, not when the stream ends', async () => {
    let finish: () => void = () => {}
    const finished = new Promise<void>((resolve) => { finish = resolve })

    async function * events (): AsyncGenerator<string> {
      yield 'first\n'
      await finished
      yield 'second\n'
    }

    app = await serveHandler(() => Readable.from(events()))

    const { response, request } = await open(`${app.url}/`)
    const [first] = await once(response, 'data')

    // The stream has not ended, and the client already has its first event.
    expect(String(first)).toBe('first\n')

    finish()
    const [second] = await once(response, 'data')
    expect(String(second)).toBe('second\n')
    request.destroy()
  })

  it('stops producing when the client goes away', async () => {
    let closed: () => void = () => {}
    const sourceClosed = new Promise<void>((resolve) => { closed = resolve })

    async function * endless (): AsyncGenerator<string> {
      try {
        while (true) {
          yield 'tick\n'
          await new Promise((resolve) => setTimeout(resolve, 5))
        }
      } finally {
        closed()
      }
    }

    app = await serveHandler(() => Readable.from(endless()))

    const { response, request } = await open(`${app.url}/`)
    await once(response, 'data')
    request.destroy()

    // The source is released: without that, it produces ticks for as long as the process lives.
    await sourceClosed
  })

  it('cuts the connection, and says why, when the stream fails after the answer has started', async () => {
    const failures: string[] = []
    const source = new Readable({
      read () {
        this.push('start of the body, ')
        setTimeout(() => this.destroy(new Error('the render failed')), 10)
      }
    })

    app = await serveHandler(() => source, {
      configure: (blueprint) => {
        blueprint.set<unknown>('stone.logger.resolver', () => ({ error: (message: string, context: any) => failures.push(`${message} ${String(context?.error?.message ?? '')}`), warn () {}, info () {}, debug () {}, trace () {} }))
      }
    })

    // The status was already sent: the client cannot be told, so it must not be handed a body that
    // looks complete. It sees the connection cut.
    const { response } = await open(`${app.url}/`)
    response.on('error', () => {})
    response.resume()
    await new Promise<void>((resolve) => response.on('close', resolve))

    expect(response.complete).toBe(false)
    await vi.waitFor(() => { expect(failures.join('\n')).toContain('the render failed') })
    // Nothing was left unhandled: the failure is reported once, by the adapter, not by the process.
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(failures.join('\n')).not.toContain('Unhandled promise rejection')
  })

  it('sends no body to a HEAD request and releases the stream', async () => {
    const source = Readable.from(['never sent'])

    app = await serveHandler(() => source)

    const answer = await send(`${app.url}/`, { method: 'HEAD' })

    expect(answer.status).toBe(200)
    expect(answer.body.length).toBe(0)
    expect(source.destroyed).toBe(true)
  })
})

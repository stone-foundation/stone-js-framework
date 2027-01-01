import http from 'node:http'
import { once } from 'node:events'
import { Readable } from 'node:stream'
import { AddressInfo } from 'node:net'
import { ServerResponseWrapper } from '../src/ServerResponseWrapper'

/** `ReadableStream.from` exists in Node 22 but not yet in the type library the tests are checked against. */
const readableStreamFrom = (chunks: Uint8Array[]): ReadableStream<Uint8Array> =>
  (ReadableStream as unknown as { from: (source: Iterable<Uint8Array>) => ReadableStream<Uint8Array> }).from(chunks)

/**
 * A real HTTP server whose only handler answers with what the wrapper is told to send, so what is
 * tested is the bytes that reach a client and what becomes of the source when the client leaves.
 */
async function serve (stream: () => Readable | ReadableStream<Uint8Array>): Promise<{ url: string, stop: () => Promise<void> }> {
  const server = http.createServer((_request, response) => {
    void ServerResponseWrapper.create(response, { statusCode: 200, stream: stream() as any }).respond().catch(() => {})
  })

  server.listen(0, '127.0.0.1')
  await once(server, 'listening')

  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`,
    stop: async () => {
      server.closeAllConnections()
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  }
}

function open (url: string): Promise<{ response: http.IncomingMessage, request: http.ClientRequest }> {
  return new Promise((resolve, reject) => {
    const request = http.request(url, { agent: false }, (response) => resolve({ response, request }))
    request.on('error', reject)
    request.end()
  })
}

describe('a response that streams', () => {
  it('sends a Web ReadableStream as it is produced', async () => {
    const app = await serve(() => readableStreamFrom([new TextEncoder().encode('chunk one, '), new TextEncoder().encode('chunk two')]))

    try {
      const { response } = await open(app.url)
      const chunks: Buffer[] = []
      for await (const chunk of response) { chunks.push(chunk as Buffer) }

      expect(response.statusCode).toBe(200)
      expect(Buffer.concat(chunks).toString('utf-8')).toBe('chunk one, chunk two')
    } finally {
      await app.stop()
    }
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

    const app = await serve(() => Readable.from(endless()))

    try {
      const { response, request } = await open(app.url)
      await once(response, 'data')
      request.destroy()

      // Without the release, the source produces ticks for as long as the process lives.
      await sourceClosed
    } finally {
      await app.stop()
    }
  })
})

import { once } from 'node:events'
import { connect, Socket } from 'node:net'
import { ILogger } from '@stone-js/core'
import { createServer, IncomingMessage, Server, ServerResponse } from 'node:http'
import { RunningApp, serveHandler } from './helpers/serveApp'

/**
 * What Node answers to a request it cannot parse, and what the adapter adds to it.
 *
 * Node answers such a request itself, before any application code sees it: `431` for a request whose
 * headers are too many or too large, `408` for one that never finishes its headers, `413` for chunk
 * extensions beyond its limit, `400` for the rest, and nothing at all when the socket cannot be
 * written to or the response in flight has started. The adapter listens to `clientError` to say which
 * key raises the limit when it is the headers that were refused, and **taking that event over means
 * writing Node's answer ourselves**. So every case here is run twice, against a plain Node server
 * with nobody listening (what Node does by itself, on the Node that runs these tests) and against the
 * real adapter, and the bytes that come back must be the same.
 */

const DOCS = 'https://stonejs.dev/docs/adapters/node-http#request-limits'

/** The settings both servers get, so that a timeout takes a tenth of a second instead of a minute. */
const FAST = { connectionsCheckingInterval: 50, headersTimeout: 100, requestTimeout: 200 }

const COUNT_LINE = 'Request refused with 431: Node itself refused the headers, which are too many ' +
  '(limit stone.adapter.server.maxHeadersCount: 100) or too large ' +
  '(limit stone.adapter.server.maxHeaderSize: 16384 bytes). ' +
  'Raise the one that applies with blueprint.set(\'stone.adapter.server.maxHeadersCount\', 200) ' +
  'or blueprint.set(\'stone.adapter.server.maxHeaderSize\', 32768) in a configuration step, ' +
  `and raise stone.http.limits.maxHeaders along with the first one. Documentation: ${DOCS}`

/** A request that carries `count` headers besides the `Host` one. */
const withHeaders = (count: number, extra = ''): string =>
  `GET / HTTP/1.1\r\nHost: x\r\n${Array.from({ length: count }, (_, i) => `X-Header-${i}: v\r\n`).join('')}${extra}\r\n`

/** A request with one header of `size` bytes. */
const withBigHeader = (size: number): string => `GET / HTTP/1.1\r\nHost: x\r\nX-Big: ${'a'.repeat(size)}\r\nConnection: close\r\n\r\n`

/**
 * Writes `bytes` on a fresh connection and returns everything the server wrote before it closed it.
 * The server closes the connection after each of the answers these tests provoke; a test that waited
 * for more would have hung, so the wait has an end.
 */
async function exchange (port: number, bytes: string, then?: { when: string, write: string }): Promise<Buffer> {
  return await new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let sentThen = then === undefined
    const timer = setTimeout(() => { client.destroy(); reject(new Error(`No close within 3s, received ${JSON.stringify(Buffer.concat(chunks).toString('latin1'))}`)) }, 3000)
    const client = connect(port, '127.0.0.1', () => client.write(bytes))

    client.on('data', (chunk: Buffer) => {
      chunks.push(chunk)
      if (!sentThen && then !== undefined && Buffer.concat(chunks).toString('latin1').includes(then.when)) {
        sentThen = true
        client.write(then.write)
      }
    })
    client.on('error', () => {})
    client.on('close', () => { clearTimeout(timer); resolve(Buffer.concat(chunks)) })
  })
}

/** The bytes of an answer without the `Date` line, which changes with the second. */
const withoutDate = (bytes: Buffer): string => bytes.toString('latin1').replace(/Date: [^\r]*\r\n/g, 'Date: -\r\n')

/** The response a handler starts and does not finish: its headers are on the wire, its body is not complete. */
const startAnswer = (request: IncomingMessage, response: ServerResponse, next: (error?: unknown) => void): void => {
  if (request.url !== '/stream') { next(); return }
  response.writeHead(200, { 'content-type': 'text/plain' })
  response.write('start')
}

/** Plain Node, as it is when nobody listens to `clientError`: the reference. */
async function plainNode (): Promise<{ server: Server, port: number }> {
  const server = createServer(FAST, (request, response) => {
    startAnswer(request, response, () => { setTimeout(() => response.end('late'), 200) })
  })
  server.maxHeadersCount = 100
  server.headersTimeout = FAST.headersTimeout
  server.requestTimeout = FAST.requestTimeout
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))

  return { server, port: (server.address() as { port: number }).port }
}

const portOf = (app: RunningApp): number => Number(new URL(app.url).port)

describe('what the adapter answers to a request Node cannot parse', () => {
  const infos: string[] = []
  let app: RunningApp
  let reference: { server: Server, port: number }
  let loggerDown = false

  const logger = {
    info: (message: string) => {
      if (loggerDown) { throw new Error('the logger is down') }
      infos.push(message)
    },
    debug: () => {},
    warn: () => {},
    trace: () => {},
    error: () => {}
  } as unknown as ILogger

  beforeAll(async () => {
    reference = await plainNode()
    app = await serveHandler(async () => await new Promise((resolve) => setTimeout(() => resolve({ content: 'late' }), 200)), {
      configure: (blueprint) => {
        blueprint.set('stone.logger.resolver', () => logger)
        blueprint.set('stone.adapter.server', FAST)
        blueprint.set('stone.adapter.serverMiddleware', [startAnswer])
      }
    })
    infos.length = 0
  })

  afterAll(async () => {
    reference.server.closeAllConnections()
    await new Promise<void>((resolve) => reference.server.close(() => resolve()))
    await app.stop()
  })

  beforeEach(() => {
    infos.length = 0
    loggerDown = false
  })

  const cases: Array<[string, string, string]> = [
    ['more headers than Node counts', withHeaders(150, 'Connection: close\r\n'), 'HTTP/1.1 431 Request Header Fields Too Large\r\nConnection: close\r\n\r\n'],
    ['a header larger than Node reads', withBigHeader(20_000), 'HTTP/1.1 431 Request Header Fields Too Large\r\nConnection: close\r\n\r\n'],
    ['a request line that is not HTTP', 'NOPE\r\n\r\n', 'HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n'],
    ['a method with a character no method has', 'G@T / HTTP/1.1\r\nHost: x\r\n\r\n', 'HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n'],
    ['chunk extensions beyond the limit', `POST / HTTP/1.1\r\nHost: x\r\nTransfer-Encoding: chunked\r\n\r\n1;${'a'.repeat(20_000)}\r\nA\r\n0\r\n\r\n`, 'HTTP/1.1 413 Payload Too Large\r\nConnection: close\r\n\r\n'],
    ['headers that are never finished', 'GET / HTTP/1.1\r\nHost: x\r\n', 'HTTP/1.1 408 Request Timeout\r\nConnection: close\r\n\r\n']
  ]

  it.each(cases)('answers %s with the very bytes Node writes by itself', async (_, request, expected) => {
    const byNode = await exchange(reference.port, request)
    const byAdapter = await exchange(portOf(app), request)

    expect(byNode.toString('latin1')).toBe(expected)
    expect(byAdapter.toString('latin1')).toBe(expected)
  })

  it('writes the line that says which key raises the limit when Node refuses too many headers', async () => {
    await exchange(portOf(app), withHeaders(150, 'Connection: close\r\n'))

    expect(infos).toEqual([COUNT_LINE])
  })

  it('writes the same line when Node refuses a header section that is too large', async () => {
    await exchange(portOf(app), withBigHeader(20_000))

    expect(infos).toEqual([COUNT_LINE])
  })

  it('writes no line for a request that is invalid for another reason', async () => {
    await exchange(portOf(app), 'NOPE\r\n\r\n')
    await exchange(portOf(app), `POST / HTTP/1.1\r\nHost: x\r\nTransfer-Encoding: chunked\r\n\r\n1;${'a'.repeat(20_000)}\r\nA\r\n0\r\n\r\n`)
    await exchange(portOf(app), 'GET / HTTP/1.1\r\nHost: x\r\n')

    expect(infos).toEqual([])
  })

  it('writes no line, and no header or value of the request, for a request that is accepted', async () => {
    const answer = await exchange(portOf(app), 'GET / HTTP/1.1\r\nHost: x\r\nX-Secret: do-not-log\r\nConnection: close\r\n\r\n')

    expect(answer.toString('latin1')).toContain('200 OK')
    expect(infos).toEqual([])
  })

  it('never writes what the request carried when it refuses it', async () => {
    await exchange(portOf(app), `GET / HTTP/1.1\r\nHost: x\r\nCookie: session=do-not-log\r\n${withHeaders(150).slice('GET / HTTP/1.1\r\nHost: x\r\n'.length)}`)

    expect(infos).toHaveLength(1)
    expect(infos[0]).not.toContain('do-not-log')
    expect(infos[0]).not.toContain('X-Header-')
  })

  it('answers a request pipelined behind one whose response has not started as Node does, with its 400 alone', async () => {
    // The first response is not on the wire yet, so Node may answer: it writes the 400 and closes.
    const request = 'GET /slow HTTP/1.1\r\nHost: x\r\n\r\nNOPE\r\n\r\n'
    const byNode = await exchange(reference.port, request)
    const byAdapter = await exchange(portOf(app), request)

    expect(byNode.toString('latin1')).toBe('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n')
    expect(byAdapter.toString('latin1')).toBe(byNode.toString('latin1'))
  })

  it('writes nothing into a response that has started when the next request on the connection is invalid', async () => {
    // Writing an error segment after the headers of another response would corrupt what the client
    // reads. Node does not, and closes: so does the adapter.
    const request = 'GET /stream HTTP/1.1\r\nHost: x\r\n\r\n'
    const byNode = await exchange(reference.port, request, { when: 'start', write: 'NOPE\r\n\r\n' })
    const byAdapter = await exchange(portOf(app), request, { when: 'start', write: 'NOPE\r\n\r\n' })

    expect(withoutDate(byNode)).toContain('200 OK')
    expect(withoutDate(byNode)).not.toContain('400')
    expect(withoutDate(byAdapter)).toBe(withoutDate(byNode))
  })

  it('does not write that a header limit was exceeded to a response that has started', async () => {
    await exchange(portOf(app), 'GET /stream HTTP/1.1\r\nHost: x\r\n\r\n', { when: 'start', write: withHeaders(150) })

    expect(infos).toEqual([])
  })

  it('writes nothing, and fails nothing, when the client is gone by the time the error is raised', async () => {
    const accepted: Socket[] = []
    app.server.on('connection', (socket) => accepted.push(socket))
    const client = connect(portOf(app), '127.0.0.1')
    await once(client, 'connect')
    client.destroy()
    // The server has accepted the connection and then learns that the client left.
    await vi.waitFor(() => { expect(accepted).toHaveLength(1) })
    await vi.waitFor(() => { expect(accepted[0].destroyed).toBe(true) })

    const overflow = Object.assign(new Error('Parse Error: Header overflow'), { code: 'HPE_HEADER_OVERFLOW' })

    expect(() => app.server.emit('clientError', overflow, accepted[0])).not.toThrow()
    expect(accepted[0].bytesWritten).toBe(0)
    expect(infos).toEqual([])
  })

  it('answers as Node does even when the logger fails to write the line', async () => {
    loggerDown = true

    const answer = await exchange(portOf(app), withHeaders(150, 'Connection: close\r\n'))
    loggerDown = false
    const stillServing = await exchange(portOf(app), 'GET / HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n')

    expect(answer.toString('latin1')).toBe('HTTP/1.1 431 Request Header Fields Too Large\r\nConnection: close\r\n\r\n')
    expect(stillServing.toString('latin1')).toContain('200 OK')
  })
})

describe('the keys the line names raise the limits Node enforces', () => {
  let app: RunningApp | undefined
  const infos: string[] = []
  const logger = { info: (message: string) => { infos.push(message) }, debug: () => {}, warn: () => {}, trace: () => {}, error: () => {} } as unknown as ILogger

  afterEach(async () => {
    await app?.stop()
    app = undefined
    infos.length = 0
  })

  const serve = async (server: Record<string, unknown>, limits: Record<string, unknown> = {}): Promise<number> => {
    app = await serveHandler(() => ({ content: 'ok' }), {
      configure: (blueprint) => {
        blueprint.set('stone.logger.resolver', () => logger)
        // One key at a time, the way the line and the documentation tell to raise them.
        Object.entries(server).forEach(([key, value]) => blueprint.set(`stone.adapter.server.${key}`, value))
        Object.entries(limits).forEach(([key, value]) => blueprint.set(`stone.http.limits.${key}`, value))
      }
    })
    infos.length = 0

    return portOf(app)
  }

  const statusOf = (bytes: Buffer): string => bytes.toString('latin1').split('\r\n')[0]

  it('accepts 150 headers once maxHeadersCount and maxHeaders are raised', async () => {
    const port = await serve({ maxHeadersCount: 200 }, { maxHeaders: 200 })

    expect(statusOf(await exchange(port, withHeaders(150, 'Connection: close\r\n')))).toBe('HTTP/1.1 200 OK')
    expect(infos).toEqual([])
  })

  it('accepts a header of 20000 bytes once maxHeaderSize is raised', async () => {
    const port = await serve({ maxHeaderSize: 32_768 })

    expect(statusOf(await exchange(port, withBigHeader(20_000)))).toBe('HTTP/1.1 200 OK')
  })

  it('names the values in force: a raised count and a raised size are the ones the line starts from', async () => {
    const port = await serve({ maxHeadersCount: 30, maxHeaderSize: 4096 })

    await exchange(port, withHeaders(40, 'Connection: close\r\n'))

    expect(infos).toHaveLength(1)
    expect(infos[0]).toContain('(limit stone.adapter.server.maxHeadersCount: 30)')
    expect(infos[0]).toContain('(limit stone.adapter.server.maxHeaderSize: 4096 bytes)')
    expect(infos[0]).toContain('blueprint.set(\'stone.adapter.server.maxHeadersCount\', 60)')
    expect(infos[0]).toContain('blueprint.set(\'stone.adapter.server.maxHeaderSize\', 8192)')
  })

  it('does not name a count that is turned off, since only the size can refuse the request', async () => {
    const port = await serve({ maxHeadersCount: 0 })

    const answer = await exchange(port, withBigHeader(20_000))

    expect(statusOf(answer)).toBe('HTTP/1.1 431 Request Header Fields Too Large')
    expect(infos).toEqual([
      'Request refused with 431: Node itself refused the headers, which are too large ' +
      '(limit stone.adapter.server.maxHeaderSize: 16384 bytes). ' +
      `Raise it with blueprint.set('stone.adapter.server.maxHeaderSize', 32768) in a configuration step. Documentation: ${DOCS}`
    ])
  })
})

import { tmpdir } from 'node:os'
import { readdirSync } from 'node:fs'
import { request as httpRequest, IncomingMessage, Server, ServerResponse } from 'node:http'
import { signCookieValue, IncomingHttpEvent, OutgoingHttpResponse } from '@stone-js/http-core'
import { cloneValue, deepMerge } from '@stone-js/config'
import { StoneFactory, stoneBlueprint, ILogger } from '@stone-js/core'
import { nodeHttpAdapterBlueprint } from '../src/options/NodeHttpAdapterBlueprint'
import { MetaFilesEventMiddleware } from '../src/middleware/FilesEventMiddleware'

/**
 * These tests run the real thing: the kernel, the Node HTTP adapter and a real server listening on
 * an ephemeral port, hit with real requests. They are about what a client observes (the status, the
 * body, what reaches the handler), because a configuration key that nothing reads, or an error that
 * answers 500 for what the client did wrong, can only be seen from the outside.
 */

interface Reply {
  status: number
  text: string
  headers: IncomingMessage['headers']
}

interface Booted {
  server: Server
  logs: string[]
}

interface BootOptions {
  http?: Record<string, unknown>
  middleware?: unknown[]
  serverMiddleware?: Array<(req: IncomingMessage, res: ServerResponse, next: (error?: unknown) => void) => void>
}

const PREFIX = 'enforcement-test'
const SECRET = 'a-very-strong-cookie-secret-of-at-least-32-chars'
const opened: Server[] = []

/** Boot an application on a real Node HTTP server whose handler echoes what it received. */
async function boot ({ http = {}, middleware = [], serverMiddleware = [] }: BootOptions = {}): Promise<Booted> {
  const logs: string[] = []
  const logger: ILogger = {
    info: () => {},
    debug: () => {},
    warn: () => {},
    trace: () => {},
    error: (message: string) => { logs.push(message) }
  } as unknown as ILogger
  const adapter = cloneValue(nodeHttpAdapterBlueprint)
  const settings = { url: 'http://127.0.0.1:0', current: true, middleware, serverMiddleware }
  adapter.stone.adapters[0] = deepMerge(adapter.stone.adapters[0], settings) as any

  const overrides = { stone: { logger: { resolver: () => logger }, http: deepMerge({ files: { upload: { prefix: PREFIX } } }, http) } }
  const factory = StoneFactory.create<IncomingHttpEvent, OutgoingHttpResponse>({ modules: [stoneBlueprint, adapter, overrides] })

  const server = await factory.handle<Server>(async (event: IncomingHttpEvent) => ({
    body: event.body,
    cookie: event.cookies.get('session')?.value,
    cookies: Object.keys(event.cookies.all()),
    files: Object.fromEntries(
      Object.entries(event.files ?? {}).map(([name, files]) => [
        name,
        files.map((file) => ({ name: file.getClientOriginalName(), content: file.getContent() }))
      ])
    )
  }))

  opened.push(server)
  return { server, logs }
}

/** Send one real request to the booted server. */
async function send (
  { server }: Booted,
  { method = 'GET', headers = {}, body }: { method?: string, headers?: Record<string, string>, body?: Buffer | string } = {}
): Promise<Reply> {
  const port = (server.address() as { port: number }).port

  return await new Promise((resolve, reject) => {
    const req = httpRequest({ host: '127.0.0.1', port, method, path: '/', headers }, (res) => {
      const chunks: Buffer[] = []
      res.on('data', (chunk: Buffer) => chunks.push(chunk))
      res.on('end', () => resolve({ status: res.statusCode ?? 0, text: Buffer.concat(chunks).toString('utf-8'), headers: res.headers }))
    })
    // A refused upload may answer before the client has finished sending: that is the point.
    req.on('error', (error: NodeJS.ErrnoException) => {
      if (error.code === 'EPIPE' || error.code === 'ECONNRESET') { return }
      reject(error)
    })
    req.end(body)
  })
}

/** Build a multipart/form-data request from fields and files. */
function multipart (
  fields: Record<string, string> = {},
  files: Array<{ field: string, name: string, content: string }> = []
): { method: string, headers: Record<string, string>, body: Buffer } {
  const boundary = '----stone-boundary'
  const parts = [
    ...Object.entries(fields).map(([name, value]) =>
      `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`),
    ...files.map(({ field, name, content }) =>
      `--${boundary}\r\nContent-Disposition: form-data; name="${field}"; filename="${name}"\r\nContent-Type: text/plain\r\n\r\n${content}\r\n`)
  ]

  return {
    method: 'POST',
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
    body: Buffer.from(`${parts.join('')}--${boundary}--\r\n`)
  }
}

const leftovers = (): string[] => readdirSync(tmpdir()).filter((name) => name.startsWith(`${PREFIX}-`))

afterAll(async () => {
  await Promise.all(opened.map(async (server) => await new Promise<void>((resolve) => {
    server.closeAllConnections()
    server.close(() => resolve())
  })))
})

describe('request limits are enforced', () => {
  let app: Booted

  beforeAll(async () => {
    app = await boot({ http: { limits: { maxHeaders: 12, maxCookies: 3 } } })
  })

  it('answers 431 when a request carries more cookies than the configured limit', async () => {
    const reply = await send(app, { headers: { cookie: 'a=1; b=2; c=3; d=4' } })

    expect(reply.status).toBe(431)
  })

  it('lets a request within the limit through', async () => {
    const reply = await send(app, { headers: { cookie: 'a=1; b=2; c=3' } })

    expect(reply.status).toBe(200)
    expect(JSON.parse(reply.text).cookies).toEqual(['a', 'b', 'c'])
  })

  it('answers 431 when a request carries more headers than the configured limit', async () => {
    const headers = Object.fromEntries(Array.from({ length: 15 }, (_, index) => [`x-extra-${index}`, 'value']))

    const reply = await send(app, { headers })

    expect(reply.status).toBe(431)
  })
})

describe('request limits default to the values the blueprint documents', () => {
  let plain: Booted

  beforeAll(async () => {
    plain = await boot()
  })

  it('refuses more cookies than the default of 50, and only then', async () => {
    const app = plain
    const cookies = (count: number): string => Array.from({ length: count }, (_, index) => `c${index}=1`).join('; ')

    expect((await send(app, { headers: { cookie: cookies(50) } })).status).toBe(200)
    expect((await send(app, { headers: { cookie: cookies(51) } })).status).toBe(431)
  })

  it('imposes nothing once a limit is set to 0', async () => {
    const app = await boot({ http: { limits: { maxHeaders: 0, maxCookies: 0 } } })
    const cookies = Array.from({ length: 80 }, (_, index) => `c${index}=1`).join('; ')

    expect((await send(app, { headers: { cookie: cookies } })).status).toBe(200)
  })
})

describe('bad requests answer a 4xx status, not 500', () => {
  let app: Booted

  beforeAll(async () => {
    app = await boot({ http: { hosts: { trusted: ['127.0.0.1'] }, cookie: { secret: SECRET } } })
  })

  it('answers 400 to a host that is not trusted', async () => {
    const reply = await send(app, { headers: { host: 'evil.example' } })

    expect(reply.status).toBe(400)
  })

  it('answers a trusted host', async () => {
    const reply = await send(app)

    expect(reply.status).toBe(200)
  })

  it('answers 400 to a signed cookie whose signature does not verify', async () => {
    const reply = await send(app, { headers: { cookie: 'session=$$s$$:value.forgedsignatureforgedsignatureforgedsign' } })

    expect(reply.status).toBe(400)
  })

  it('still accepts a cookie signed with the application secret', async () => {
    const reply = await send(app, { headers: { cookie: `session=${signCookieValue('hello', SECRET)}` } })

    expect(reply.status).toBe(200)
    expect(JSON.parse(reply.text).cookie).toBe('hello')
  })
})

describe('a multipart request is never silently dropped', () => {
  let app: Booted

  beforeAll(async () => {
    app = await boot()
  })

  it('refuses it with 415 and says how to enable the parser when no parser is registered', async () => {
    const reply = await send(app, multipart({ title: 'hello' }, [{ field: 'doc', name: 'a.txt', content: 'file content' }]))

    expect(reply.status).toBe(415)
    expect(reply.text).toContain('MetaFilesEventMiddleware')
    expect(app.logs.join('\n')).toContain('MetaFilesEventMiddleware')
  })

  it('answers the refusal as JSON to a client that asks for JSON', async () => {
    const request = multipart({ title: 'hello' })

    const reply = await send(app, { ...request, headers: { ...request.headers, accept: 'application/json' } })

    expect(reply.status).toBe(415)
    expect(JSON.parse(reply.text).error).toContain('MetaFilesEventMiddleware')
  })

  it('keeps parsing JSON bodies without any configuration', async () => {
    const reply = await send(app, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ a: 1 }) })

    expect(reply.status).toBe(200)
    expect(JSON.parse(reply.text).body).toEqual({ a: 1 })
  })

  it('hands the file and the fields to the handler when the parser is registered', async () => {
    const parsing = await boot({ middleware: [MetaFilesEventMiddleware] })

    const reply = await send(parsing, multipart({ title: 'hello' }, [{ field: 'doc', name: 'a.txt', content: 'file content here' }]))
    const received = JSON.parse(reply.text)

    expect(reply.status).toBe(200)
    expect(received.body).toEqual({ title: 'hello' })
    expect(received.files).toEqual({ doc: [{ name: 'a.txt', content: 'file content here' }] })
  })

  it('leaves a request alone when something upstream already consumed it', async () => {
    // `serverMiddleware` is where an Express-style parser such as multer lives: it reads the stream
    // before this adapter does, so refusing the request would break an application that works.
    const drain = (req: IncomingMessage, _res: ServerResponse, next: (error?: unknown) => void): void => {
      req.on('data', () => {})
      req.on('end', () => next())
    }
    const upstream = await boot({ serverMiddleware: [drain] })

    const reply = await send(upstream, multipart({ title: 'hello' }))

    expect(reply.status).toBe(200)
  })
})

describe('upload limits are enforced', () => {
  let app: Booted

  beforeAll(async () => {
    app = await boot({
      middleware: [MetaFilesEventMiddleware],
      http: { files: { upload: { limits: { fileSize: '1kb', fieldSize: '200b', files: 2, fields: 3 } } } }
    })
  })

  it('accepts a limit given as a string and refuses a file beyond it with 413', async () => {
    const reply = await send(app, multipart({}, [{ field: 'doc', name: 'big.txt', content: 'x'.repeat(2000) }]))

    expect(reply.status).toBe(413)
  })

  it('accepts a file within that limit', async () => {
    const reply = await send(app, multipart({}, [{ field: 'doc', name: 'small.txt', content: 'x'.repeat(500) }]))

    expect(reply.status).toBe(200)
    expect(JSON.parse(reply.text).files.doc[0].content).toHaveLength(500)
  })

  it('refuses a form field beyond the field size limit with 413 instead of truncating it', async () => {
    const reply = await send(app, multipart({ note: 'y'.repeat(500) }))

    expect(reply.status).toBe(413)
  })

  it('refuses more files than the limit with 413', async () => {
    const files = ['a', 'b', 'c'].map((name) => ({ field: name, name: `${name}.txt`, content: 'x' }))

    const reply = await send(app, multipart({}, files))

    expect(reply.status).toBe(413)
  })

  it('refuses more fields than the limit with 413', async () => {
    const reply = await send(app, multipart({ a: '1', b: '2', c: '3', d: '4' }))

    expect(reply.status).toBe(413)
  })

  it('leaves no temporary file behind when an upload is refused', async () => {
    const files = [
      { field: 'first', name: 'big.txt', content: 'x'.repeat(2000) },
      { field: 'second', name: 'small.txt', content: 'x' }
    ]

    const reply = await send(app, multipart({}, files))
    await new Promise((resolve) => setTimeout(resolve, 100))

    expect(reply.status).toBe(413)
    expect(leftovers()).toEqual([])
  })
})

describe('an unreadable upload limit fails at startup, it does not lift the limit', () => {
  it('names the key and the accepted forms', async () => {
    await expect(boot({ http: { files: { upload: { limits: { fileSize: 'a lot' } } } } }))
      .rejects.toThrow(/stone\.http\.files\.upload\.limits\.fileSize.*a lot/s)
  })

  it('refuses a negative size', async () => {
    await expect(boot({ http: { files: { upload: { limits: { fileSize: -1 } } } } })).rejects.toThrow(/fileSize/)
  })
})

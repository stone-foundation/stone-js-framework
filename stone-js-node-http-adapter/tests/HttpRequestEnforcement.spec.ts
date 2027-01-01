import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readdirSync, rmSync } from 'node:fs'
import { request as httpRequest, IncomingMessage, Server, ServerResponse } from 'node:http'
import { signCookieValue, IncomingHttpEvent, OutgoingHttpResponse } from '@stone-js/http-core'
import { cloneValue, deepMerge } from '@stone-js/config'
import { StoneFactory, stoneBlueprint, ILogger } from '@stone-js/core'
import { nodeHttpAdapterBlueprint } from '../src/options/NodeHttpAdapterBlueprint'
import { FilesEventMiddleware, MetaFilesEventMiddleware } from '../src/middleware/FilesEventMiddleware'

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
  /** What was logged at the `error` level: a failure of the server, and never a refusal of the client. */
  logs: string[]
  /** The notices a default limit writes at the `info` level, which say where the limit comes from. */
  infos: string[]
  /** The other `info` lines: the message of each client error, one line each, which is how a refusal is logged. */
  clientErrors: string[]
}

interface BootOptions {
  /** The `stone.logger` settings of an application that keeps the real logger, which writes to the console. Left out, a recording logger is used. */
  consoleLogger?: Record<string, unknown>
  http?: Record<string, unknown>
  middleware?: unknown[]
  kernelMiddleware?: unknown[]
  serverMiddleware?: Array<(req: IncomingMessage, res: ServerResponse, next: (error?: unknown) => void) => void>
}

const PREFIX = 'enforcement-test'
const SECRET = 'a-very-strong-cookie-secret-of-at-least-32-chars'
const opened: Server[] = []
const PROCESS_EVENTS = ['SIGINT', 'SIGTERM', 'uncaughtException', 'unhandledRejection'] as const

/**
 * Run `start`, then take back the process listeners it added.
 *
 * Starting an adapter binds shutdown and crash handlers on the process, for the life of a real
 * server. A test file that starts a dozen of them would pile those up, and the first SIGTERM of the
 * test runner would then run every one of them.
 */
async function withoutProcessHandlers<T> (start: () => Promise<T>): Promise<T> {
  // The overloads of `process.listeners` are per event name; the lookup itself is the same for all.
  const listenersOf = (event: string): Function[] => process.listeners(event as 'SIGINT')
  const before = PROCESS_EVENTS.map((event) => [event, listenersOf(event)] as const)

  try {
    return await start()
  } finally {
    before.forEach(([event, known]) => listenersOf(event).filter((l) => !known.includes(l)).forEach((l) => process.off(event as 'SIGINT', l as () => void)))
  }
}

/** Boot an application on a real Node HTTP server whose handler echoes what it received. */
async function boot ({ consoleLogger = undefined, http = {}, middleware = [], kernelMiddleware = [], serverMiddleware = [] }: BootOptions = {}): Promise<Booted> {
  const logs: string[] = []
  const infos: string[] = []
  const clientErrors: string[] = []
  const logger: ILogger = {
    info: (message: string) => { (message.startsWith('Request refused with') ? infos : clientErrors).push(message) },
    debug: () => {},
    warn: () => {},
    trace: () => {},
    error: (message: string) => { logs.push(message) }
  } as unknown as ILogger
  const adapter = cloneValue(nodeHttpAdapterBlueprint)
  const settings = { url: 'http://127.0.0.1:0', current: true, middleware, serverMiddleware }
  adapter.stone.adapters[0] = deepMerge(adapter.stone.adapters[0], settings) as any

  const overrides = {
    stone: {
      kernel: { middleware: kernelMiddleware },
      logger: consoleLogger ?? { resolver: () => logger },
      http: deepMerge({ files: { upload: { prefix: PREFIX } } }, http)
    }
  }
  const factory = StoneFactory.create<IncomingHttpEvent, OutgoingHttpResponse>({ modules: [stoneBlueprint, adapter, overrides] })

  const server = await withoutProcessHandlers(async () => await factory.handle<Server>(async (event: IncomingHttpEvent) => ({
    body: event.body,
    cookie: event.cookies.get('session')?.value,
    cookies: Object.keys(event.cookies.all()),
    files: Object.fromEntries(
      Object.entries(event.files ?? {}).map(([name, files]) => [
        name,
        files.map((file) => ({ name: file.getClientOriginalName(), content: file.getContent() }))
      ])
    )
  })))

  opened.push(server)
  return { server, logs, infos, clientErrors }
}

/** Send one real request to the booted server. */
async function send (
  { server }: Booted,
  { method = 'GET', headers = {}, body }: { method?: string, headers?: Record<string, string>, body?: Buffer | string } = {}
): Promise<Reply> {
  const port = (server.address() as { port: number }).port

  return await new Promise((resolve, reject) => {
    let answered = false
    const req = httpRequest({ host: '127.0.0.1', port, method, path: '/', headers }, (res) => {
      answered = true
      const chunks: Buffer[] = []
      res.on('data', (chunk: Buffer) => chunks.push(chunk))
      res.on('end', () => resolve({ status: res.statusCode ?? 0, text: Buffer.concat(chunks).toString('utf-8'), headers: res.headers }))
    })
    // A refused upload is answered before the client has finished sending: that is the point, and the
    // connection may break under the client's feet once the answer is out. What matters is the answer.
    const brokenPipe = (error: NodeJS.ErrnoException): boolean => error.code === 'EPIPE' || error.code === 'ECONNRESET'
    req.on('socket', (socket) => socket.on('error', (error: NodeJS.ErrnoException) => { if (!brokenPipe(error)) { reject(error) } }))
    req.on('error', (error: NodeJS.ErrnoException) => { if (!answered || !brokenPipe(error)) { reject(error) } })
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
  // What a successful upload leaves on disk is the application's to move or delete: this one never does.
  leftovers().forEach((name) => rmSync(join(tmpdir(), name), { force: true }))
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

describe('request limits run before the application\'s own middleware', () => {
  it('refuses a request before any middleware of the application has seen it', async () => {
    const seen: string[] = []
    const applicationMiddleware = {
      module: async (event: IncomingHttpEvent, next: (event: IncomingHttpEvent) => Promise<unknown>) => {
        seen.push(event.method)
        return await next(event)
      },
      priority: 10
    }
    const app = await boot({ http: { limits: { maxCookies: 1 } }, kernelMiddleware: [applicationMiddleware] })

    const refused = await send(app, { headers: { cookie: 'a=1; b=2' } })
    const accepted = await send(app, { headers: { cookie: 'a=1' } })

    expect(refused.status).toBe(431)
    expect(accepted.status).toBe(200)
    expect(seen).toEqual(['GET'])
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
    expect(app.clientErrors.join('\n')).toContain('MetaFilesEventMiddleware')
    expect(app.logs).toEqual([])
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

  it('answers 413 to a large upload instead of reading all of it', async () => {
    const reply = await send(app, multipart({}, [{ field: 'doc', name: 'huge.txt', content: 'x'.repeat(5 * 1024 * 1024) }]))

    expect(reply.status).toBe(413)
  })

  it('leaves no temporary file behind when an upload is refused', async () => {
    const files = [
      { field: 'first', name: 'big.txt', content: 'x'.repeat(2000) },
      { field: 'second', name: 'small.txt', content: 'x' }
    ]

    const before = leftovers()

    const reply = await send(app, multipart({}, files))
    await new Promise((resolve) => setTimeout(resolve, 100))

    expect(reply.status).toBe(413)
    expect(leftovers()).toEqual(before)
  })
})

describe('upload limits written the way an environment variable is', () => {
  it('reads a count given as a string, and enforces it', async () => {
    const app = await boot({ middleware: [MetaFilesEventMiddleware], http: { files: { upload: { limits: { files: '1', fileSize: '2MB' } } } } })
    const files = (count: number): Array<{ field: string, name: string, content: string }> =>
      Array.from({ length: count }, (_, index) => ({ field: `f${index}`, name: `f${index}.txt`, content: 'x' }))

    expect((await send(app, multipart({}, files(1)))).status).toBe(200)
    expect((await send(app, multipart({}, files(2)))).status).toBe(413)
  })

  it('names the key when a count is unreadable', async () => {
    await expect(boot({ http: { files: { upload: { limits: { files: 'a few' } } } } }))
      .rejects.toThrow(/stone\.http\.files\.upload\.limits\.files.*a few/s)
  })
})

describe('a files parser of the application\'s own is a files parser', () => {
  it('is recognised when it extends FilesEventMiddleware', async () => {
    class AuditedFilesEventMiddleware extends FilesEventMiddleware {}
    const app = await boot({ middleware: [{ module: AuditedFilesEventMiddleware, isClass: true }] })

    const reply = await send(app, multipart({ title: 'hello' }, [{ field: 'doc', name: 'a.txt', content: 'file content' }]))

    expect(reply.status).toBe(200)
    expect(JSON.parse(reply.text).files.doc[0].content).toBe('file content')
  })
})

describe('what the body parser already answered is kept', () => {
  it('answers 413 to a JSON body beyond body.limit and 400 to invalid JSON', async () => {
    const app = await boot({ http: { body: { limit: '1kb' } } })
    const json = { 'content-type': 'application/json' }

    const large = await send(app, { method: 'POST', headers: json, body: JSON.stringify({ text: 'x'.repeat(5000) }) })
    const invalid = await send(app, { method: 'POST', headers: json, body: '{ not json' })

    expect(large.status).toBe(413)
    expect(invalid.status).toBe(400)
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

/** Where the lines below say the documentation is: the section of the Node HTTP adapter page that describes every limit. */
const DOCS = 'https://stonejs.dev/docs/adapters/node-http#request-limits'

/** `count` distinct request headers. */
const headersOf = (count: number): Record<string, string> =>
  Object.fromEntries(Array.from({ length: count }, (_, index) => [`x-extra-${index}`, 'value']))

/** A `cookie` header that carries `count` cookies. */
const cookieOf = (count: number): string => Array.from({ length: count }, (_, index) => `c${index}=1`).join('; ')

describe('a default limit that refuses a request says where it comes from and how to raise it', () => {
  it('refuses 51 cookies as it always did, and writes the line that names stone.http.limits.maxCookies', async () => {
    const app = await boot()

    const reply = await send(app, { headers: { cookie: cookieOf(51) } })

    expect(reply.status).toBe(431)
    expect(reply.text).not.toContain('stone.http')
    expect(app.infos).toEqual([
      'Request refused with 431: it carries 51 cookies (limit stone.http.limits.maxCookies: 50). ' +
      "Raise the limit with blueprint.set('stone.http.limits.maxCookies', 100) in a configuration step, or set it to 0 to turn the check off. " +
      `Documentation: ${DOCS}`
    ])
  })

  it('refuses more headers than the limit and writes the line that names stone.http.limits.maxHeaders', async () => {
    const app = await boot({ http: { limits: { maxHeaders: 12 } } })

    const reply = await send(app, { headers: headersOf(15) })

    expect(reply.status).toBe(431)
    expect(reply.text).not.toContain('stone.http')
    expect(app.infos).toHaveLength(1)
    expect(app.infos[0]).toMatch(/^Request refused with 431: it carries \d+ headers \(limit stone\.http\.limits\.maxHeaders: 12\)\. /)
    expect(app.infos[0]).toContain("blueprint.set('stone.http.limits.maxHeaders', 24)")
    expect(app.infos[0]).toContain(`Documentation: ${DOCS}`)
  })

  it('writes nothing for a request that passes, at the default limit and at a raised one', async () => {
    const plain = await boot()
    const raised = await boot({ http: { limits: { maxCookies: 60 } } })

    expect((await send(plain, { headers: { cookie: cookieOf(50) } })).status).toBe(200)
    expect((await send(raised, { headers: { cookie: cookieOf(60) } })).status).toBe(200)
    expect(plain.infos).toEqual([])
    expect(raised.infos).toEqual([])
  })

  it('moves the threshold with the limit the application raised, and the line follows', async () => {
    const app = await boot({ http: { limits: { maxCookies: 60 } } })

    const refused = await send(app, { headers: { cookie: cookieOf(61) } })

    expect(refused.status).toBe(431)
    expect(app.infos).toHaveLength(1)
    expect(app.infos[0]).toContain('it carries 61 cookies (limit stone.http.limits.maxCookies: 60)')
    expect(app.infos[0]).toContain("blueprint.set('stone.http.limits.maxCookies', 120)")
  })

  it('writes nothing once the limit is 0, which is what the line says turns the check off', async () => {
    const app = await boot({ http: { limits: { maxHeaders: 0, maxCookies: 0 } } })

    const reply = await send(app, { headers: { cookie: cookieOf(80) } })

    expect(reply.status).toBe(200)
    expect(app.infos).toEqual([])
  })

  it('tells the application which request it refused by its limits and never by its content', async () => {
    const app = await boot({ http: { limits: { maxCookies: 1 } } })

    await send(app, { headers: { cookie: 'session=top-secret-value; theme=dark' } })

    expect(app.infos).toHaveLength(1)
    for (const leaked of ['top-secret-value', 'session', 'theme', '127.0.0.1']) { expect(app.infos[0]).not.toContain(leaked) }
  })

  it('explains a multipart request that nothing parses with 415, and the answer is the one it was', async () => {
    const app = await boot()

    const reply = await send(app, multipart({ title: 'hello' }, [{ field: 'doc', name: 'a.txt', content: 'file content' }]))

    expect(reply.status).toBe(415)
    expect(reply.text).toContain('MetaFilesEventMiddleware')
    expect(app.infos).toEqual([
      'Request refused with 415: it is a multipart/form-data request and no middleware parses uploads. ' +
      'To accept uploads, add MetaFilesEventMiddleware (from @stone-js/node-http-adapter) to the adapter middleware, ' +
      'and bound them with stone.http.files.upload.limits. ' +
      `Documentation: ${DOCS}`
    ])
  })

  it('writes no 415 line once the parser is registered, or when something upstream read the request', async () => {
    const drain = (req: IncomingMessage, _res: ServerResponse, next: (error?: unknown) => void): void => {
      req.on('data', () => {})
      req.on('end', () => next())
    }

    const parsing = await boot({ middleware: [MetaFilesEventMiddleware] })
    expect((await send(parsing, multipart({ title: 'hello' }, [{ field: 'doc', name: 'a.txt', content: 'x' }]))).status).toBe(200)
    expect(parsing.infos).toEqual([])

    const upstream = await boot({ serverMiddleware: [drain] })
    expect((await send(upstream, multipart({ title: 'hello' }))).status).toBe(200)
    expect(upstream.infos).toEqual([])
  })

  it.each([
    ['fileSize', { fileSize: '1kb' }, multipart({}, [{ field: 'doc', name: 'big.txt', content: 'x'.repeat(2000) }]),
      'a file is too large (limit stone.http.files.upload.limits.fileSize: 1kb)', "'stone.http.files.upload.limits.fileSize', '2kb'"],
    ['fieldSize', { fieldSize: '200b' }, multipart({ note: 'y'.repeat(500) }),
      'a form field is too large (limit stone.http.files.upload.limits.fieldSize: 200b)', "'stone.http.files.upload.limits.fieldSize', '400b'"],
    ['files', { files: 2 }, multipart({}, ['a', 'b', 'c'].map((name) => ({ field: name, name: `${name}.txt`, content: 'x' }))),
      'it carries too many files (limit stone.http.files.upload.limits.files: 2)', "'stone.http.files.upload.limits.files', 4"],
    ['fields', { fields: 3 }, multipart({ a: '1', b: '2', c: '3', d: '4' }),
      'it carries too many form fields (limit stone.http.files.upload.limits.fields: 3)', "'stone.http.files.upload.limits.fields', 6"],
    ['parts', { parts: 2 }, multipart({ a: '1', b: '2', c: '3' }),
      'it carries too many parts, files and form fields together (limit stone.http.files.upload.limits.parts: 2)', "'stone.http.files.upload.limits.parts', 4"]
  ])('explains a 413 by the %s upload limit, and answers it as before', async (_name, limits, request, reason, raise) => {
    const app = await boot({ middleware: [MetaFilesEventMiddleware], http: { files: { upload: { limits } } } })

    const reply = await send(app, request)

    expect(reply.status).toBe(413)
    expect(reply.text).not.toContain('stone.http')
    expect(app.infos).toEqual([
      `Request refused with 413: ${reason}. ` +
      `Raise the limit with blueprint.set(${raise}) in a configuration step. ` +
      `Documentation: ${DOCS}`
    ])
  })

  it('explains the 413 of a file beyond the real default of 10mb, answers it as before and rejects nothing unhandled', async () => {
    // The limit is crossed while the file is being written to disk, which only a body of more than
    // 10 megabytes streamed to a real server does. Refused there, an upload used to leave a promise
    // rejected with ERR_STREAM_DESTROYED that nobody waited for.
    const unhandled: unknown[] = []
    const record = (reason: unknown): void => { unhandled.push(reason) }
    process.on('unhandledRejection', record)

    try {
      const app = await boot({ middleware: [MetaFilesEventMiddleware] })
      const big = multipart({}, [{ field: 'doc', name: 'big.bin', content: 'x'.repeat(11 * 1024 * 1024) }])
      const before = leftovers()

      const reply = await send(app, big)
      await new Promise((resolve) => setTimeout(resolve, 250))

      expect(reply.status).toBe(413)
      // The adapter writes no body for a refusal that is not marked to be exposed: the client learns no key.
      expect(reply.text).toBe('')
      expect(app.infos).toEqual([
        'Request refused with 413: a file is too large (limit stone.http.files.upload.limits.fileSize: 10mb). ' +
        "Raise the limit with blueprint.set('stone.http.files.upload.limits.fileSize', '20mb') in a configuration step. " +
        `Documentation: ${DOCS}`
      ])
      expect(unhandled).toEqual([])
      expect(leftovers()).toEqual(before)
    } finally {
      process.off('unhandledRejection', record)
    }
  })

  it('writes no 413 line for an upload that stays within its limits', async () => {
    const app = await boot({ middleware: [MetaFilesEventMiddleware], http: { files: { upload: { limits: { fileSize: '1kb' } } } } })

    const reply = await send(app, multipart({ title: 'hello' }, [{ field: 'doc', name: 'small.txt', content: 'x'.repeat(500) }]))

    expect(reply.status).toBe(200)
    expect(app.infos).toEqual([])
  })

  it('explains a JSON body beyond the default of 100kb with 413, and says nothing about invalid JSON', async () => {
    const app = await boot()
    const json = { 'content-type': 'application/json' }

    const large = await send(app, { method: 'POST', headers: json, body: JSON.stringify({ text: 'x'.repeat(110 * 1024) }) })
    const invalid = await send(app, { method: 'POST', headers: json, body: '{ not json' })

    expect(large.status).toBe(413)
    expect(invalid.status).toBe(400)
    // The refusal is a client error: one info line with its short message, and no error line.
    expect(app.clientErrors.filter((message) => message.includes('too large'))).toHaveLength(1)
    expect(app.logs).toEqual([])
    expect(app.infos).toEqual([
      'Request refused with 413: the body is too large (limit stone.http.body.limit: 100kb). ' +
      "Raise the limit with blueprint.set('stone.http.body.limit', '200kb') in a configuration step. " +
      `Documentation: ${DOCS}`
    ])
  })

  it('moves the body threshold with the limit the application raised', async () => {
    const app = await boot({ http: { body: { limit: '1kb' } } })
    const json = { 'content-type': 'application/json' }

    expect((await send(app, { method: 'POST', headers: json, body: JSON.stringify({ text: 'x'.repeat(500) }) })).status).toBe(200)
    expect(app.infos).toEqual([])

    expect((await send(app, { method: 'POST', headers: json, body: JSON.stringify({ text: 'x'.repeat(5000) }) })).status).toBe(413)
    expect(app.infos).toHaveLength(1)
    expect(app.infos[0]).toContain('(limit stone.http.body.limit: 1kb)')
    expect(app.infos[0]).toContain("blueprint.set('stone.http.body.limit', '2kb')")
  })
})

describe('whether the application sees the line depends on its log level', () => {
  const refuseCookies = async (app: Booted): Promise<void> => { await send(app, { headers: { cookie: cookieOf(51) } }) }

  afterEach(() => { vi.restoreAllMocks() })

  it('keeps the line out of the console at the default log level, which shows errors only, and shows it at info', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {})
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})

    await refuseCookies(await boot({ consoleLogger: {} }))
    expect(info).not.toHaveBeenCalled()
    // A refusal is what the client sent, not a failure of the server: it writes no error line at all.
    expect(error).not.toHaveBeenCalled()

    await refuseCookies(await boot({ consoleLogger: { level: 'info' } }))
    // Two lines: the notice that names the limit, and the short message of the refusal.
    expect(info).toHaveBeenCalledTimes(2)
    const lines = info.mock.calls.map(([message]) => String(message))
    expect(lines.find((line) => line.includes('stone.http.limits.maxCookies'))).toContain(DOCS)
    expect(lines.some((line) => line.includes('Too many cookies (51 > 50).'))).toBe(true)
  })
})

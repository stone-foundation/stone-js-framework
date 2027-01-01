import { once } from 'node:events'
import { type AddressInfo } from 'node:net'
import { stoneApp, defineStoneApp, type LoggerResolver } from '@stone-js/core'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { MetaBodyEventMiddleware } from '../../src/middleware/BodyEventMiddleware'
import { MetaIncomingEventMiddleware } from '../../src/middleware/IncomingEventMiddleware'
import { MetaServerResponseMiddleware } from '../../src/middleware/ServerResponseMiddleware'
import { gcpCloudFunctionsHttpAdapterBlueprint } from '../../src/options/GcpCloudFunctionsHttpAdapterBlueprint'

type HttpHandler = (req: IncomingMessage, res: ServerResponse) => Promise<void>

/**
 * The adapter's own blueprint with the body middleware added to its middleware, which is how an application
 * that wants the body read and limited by the adapter (the Functions Framework has parsed it already) asks for it.
 */
const withBodyMiddleware = {
  stone: {
    ...gcpCloudFunctionsHttpAdapterBlueprint.stone,
    adapters: [{
      ...gcpCloudFunctionsHttpAdapterBlueprint.stone.adapters?.[0],
      middleware: [MetaIncomingEventMiddleware, MetaBodyEventMiddleware, MetaServerResponseMiddleware]
    }]
  }
}

/** Everything the application logs, whatever the level and whatever is attached to the line. */
const recordingLogger = (lines: Array<{ level: string, text: string }>): LoggerResolver => () => {
  const write = (level: string) => (message: string, context?: unknown): void => {
    lines.push({ level, text: `${message} ${context === undefined ? '' : dump(context)}` })
  }

  return { error: write('error'), warn: write('warn'), info: write('info'), debug: write('debug'), trace: write('trace') } as any
}

/** Everything an object holds, causes and own properties included, as text. */
function dump (value: unknown, seen = new WeakSet<object>()): string {
  if (typeof value !== 'object' || value === null) { return String(value) }
  if (seen.has(value)) { return '[circular]' }
  seen.add(value)

  const parts = Object.getOwnPropertyNames(value).map((key) => `${key}=${dump((value as any)[key], seen)}`)

  return `{${parts.join(',')}}`
}

describe('a request body that is not JSON, on Cloud Functions', () => {
  let server: Server | undefined
  let lines: Array<{ level: string, text: string }>

  /** A real server that gives the function a request the way the Functions Framework does: the bytes on `rawBody`. */
  async function post (body: string, limit?: string): Promise<number> {
    lines = []
    const app = defineStoneApp(
      async () => ({ ok: true }),
      { name: 'orders-api', logger: { resolver: recordingLogger(lines) } },
      [withBodyMiddleware as any]
    )
    const blueprints: any[] = [app]
    if (limit !== undefined) { blueprints.push({ stone: { http: { body: { limit } } } }) }
    const handler = await stoneApp({ modules: blueprints }).run<HttpHandler>()

    server = createServer((req, res) => {
      const chunks: Buffer[] = []
      req.on('data', (chunk: Buffer) => chunks.push(chunk))
      req.on('end', () => {
        Object.assign(req, { rawBody: Buffer.concat(chunks) })
        void handler(req, res)
      })
    })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')

    const { port } = server.address() as AddressInfo
    const response = await fetch(`http://127.0.0.1:${port}/orders`, { method: 'POST', headers: { 'content-type': 'application/json' }, body })

    return response.status
  }

  afterEach(() => { server?.close(); server = undefined })

  it('answers 400, with a line in the log that tells where the JSON is wrong and holds nothing of the body', async () => {
    // Measured before the fix: V8 quotes the text around the mistake (`Unexpected token 'h', "...hunter2-se"... is
    // not valid JSON`), and that line was written to the log with the error, so a password a client mistyped
    // into a JSON body ended up in the logs of the application.
    const status = await post('{"user":"ada","password": hunter2-secret-password}')

    expect(status).toBe(400)
    expect(lines.map((line) => line.text).join('\n')).not.toContain('hunter2')
    expect(lines.some((line) => line.level === 'error')).toBe(false)
    expect(lines.some((line) => line.level === 'info' && /Failed to parse the request body: The request body is not valid JSON/.test(line.text))).toBe(true)
  })

  it('answers 400 for a body that is empty in the middle of an object, without quoting it either', async () => {
    const status = await post('{"token": "abc-123-secret", ')

    expect(status).toBe(400)
    expect(lines.map((line) => line.text).join('\n')).not.toContain('abc-123-secret')
  })

  it('answers 413 to a body beyond stone.http.body.limit, a client error and not a failure of the server', async () => {
    // Measured before the fix: a `500`, with the error and its stack in the error log.
    const status = await post(JSON.stringify({ note: 'x'.repeat(200) }), '100b')

    expect(status).toBe(413)
    expect(lines.some((line) => line.level === 'error')).toBe(false)
  })
})

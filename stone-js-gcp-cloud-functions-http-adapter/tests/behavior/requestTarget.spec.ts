import net from 'node:net'
import { once } from 'node:events'
import { type AddressInfo } from 'node:net'
import { stoneApp, defineStoneApp, type LoggerResolver } from '@stone-js/core'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { gcpCloudFunctionsHttpAdapterBlueprint } from '../../src/options/GcpCloudFunctionsHttpAdapterBlueprint'

type HttpHandler = (req: IncomingMessage, res: ServerResponse) => Promise<void>

/** A logger that records the lines it is given, so a test can tell what was logged at which level. */
const recordingLogger = (errors: string[], infos: string[]): LoggerResolver => () => ({
  error: (message: string) => { errors.push(message) },
  warn: () => {},
  info: (message: string) => { infos.push(message) },
  debug: () => {},
  trace: () => {}
}) as any

/**
 * Writes the bytes of a request on a real socket and returns the status of the answer. `fetch` rewrites
 * a request target and refuses a Host that is not a host, and those are the very things these tests
 * send, so the request line is written by hand.
 */
async function exchange (port: number, target: string, headers: string): Promise<number> {
  return await new Promise((resolve, reject) => {
    let raw = ''
    const socket = net.connect(port, '127.0.0.1', () => { socket.write(`GET ${target} HTTP/1.1\r\n${headers}Connection: close\r\n\r\n`) })
    socket.on('data', (chunk) => { raw += String(chunk) })
    socket.on('error', reject)
    socket.on('close', () => { resolve(Number(/^HTTP\/1\.[01] (\d{3})/.exec(raw)?.[1])) })
    setTimeout(() => { socket.destroy() }, 1500)
  })
}

describe('the URL of a request, on Cloud Functions', () => {
  let server: Server | undefined
  let urls: URL[]
  let errors: string[]
  let infos: string[]

  /** A real HTTP server that hands every request to the function the adapter builds, as `functions.http` does. */
  async function start (trusted?: string[]): Promise<number> {
    const app = defineStoneApp(
      async (event: any) => { urls.push(event.url); return { host: event.host } },
      { name: 'orders-api', logger: { resolver: recordingLogger(errors, infos) } },
      [gcpCloudFunctionsHttpAdapterBlueprint]
    )

    const blueprints: any[] = [app]
    if (trusted !== undefined) { blueprints.push({ stone: { http: { hosts: { trusted } } } }) }

    const handler = await stoneApp({ modules: blueprints }).run<HttpHandler>()

    server = createServer((req, res) => {
      Object.assign(req, { rawBody: undefined, body: {} })
      void handler(req, res)
    })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')

    return (server.address() as AddressInfo).port
  }

  beforeEach(() => { urls = []; errors = []; infos = [] })
  afterEach(() => { server?.close(); server = undefined })

  it('is the Host header and the request line', async () => {
    const port = await start()

    expect(await exchange(port, '/orders/1?page=2', 'Host: fn.example.com\r\n')).toBe(200)
    expect(urls[0].href).toBe('http://fn.example.com/orders/1?page=2')
  })

  it('keeps the port of the Host header', async () => {
    // Measured before the fix: the port was dropped, so a domain route written with a port never matched.
    const port = await start()

    expect(await exchange(port, '/orders/1', 'Host: fn.example.com:8443\r\n')).toBe(200)
    expect(urls[0].host).toBe('fn.example.com:8443')
  })

  it.each(['//evil.example/admin', '/\\evil.example/admin', 'http://evil.example/admin'])('refuses the request target %j, which names another host: 400, the function does not run', async (target) => {
    // Measured before the fix: the function ran with `event.host === 'evil.example'` and `/admin` as its
    // path, whatever the Host header said and whatever `stone.http.hosts.trusted` held.
    const port = await start(['fn.example.com'])

    expect(await exchange(port, target, 'Host: fn.example.com\r\n')).toBe(400)
    expect(urls).toEqual([])
    expect(errors).toEqual([])
    expect(infos.join('\n')).toContain('Invalid request target')
  })

  it('serves an ordinary path that holds a double slash after its first segment', async () => {
    const port = await start()

    expect(await exchange(port, '/files//report.txt', 'Host: fn.example.com\r\n')).toBe(200)
    expect(urls[0].host).toBe('fn.example.com')
    expect(urls[0].pathname).toBe('/files//report.txt')
  })

  it('refuses a Host header that is not in stone.http.hosts.trusted', async () => {
    const port = await start(['fn.example.com'])

    expect(await exchange(port, '/orders/1', 'Host: evil.example\r\n')).toBe(400)
    expect(urls).toEqual([])
  })
})

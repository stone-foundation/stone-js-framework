import { once } from 'node:events'
import { type AddressInfo } from 'node:net'
import { StoneApp, stoneApp } from '@stone-js/core'
import { Realtime } from '@stone-js/realtime'
import { WebSocket, type WebSocketServer } from 'ws'
import { NodeWs } from '../../src/decorators/NodeWs'

// Port 0 asks the system for a free one. The path of the URL says nothing: `server.path` does.
@NodeWs({ url: 'ws://127.0.0.1:0/ignored' })
@Realtime({ driver: 'memory' })
@StoneApp({ name: 'anywhere' })
class AcceptsAnyPath {}

@NodeWs({ url: 'ws://127.0.0.1:0', server: { path: '/ws' } })
@Realtime({ driver: 'memory' })
@StoneApp({ name: 'one-path' })
class AcceptsOnePath {}

/**
 * What `url` and `server` mean on `@NodeWs`, followed to a real `ws` server and a real client: `url`
 * gives the host and the port and nothing else, and `server` carries the options of the `ws` server,
 * `path` among them.
 */
describe('the options of the Node WebSocket server', () => {
  const servers: WebSocketServer[] = []
  const clients: WebSocket[] = []

  afterEach(async () => {
    for (const client of clients.splice(0)) { client.terminate() }
    await Promise.all(servers.splice(0).map(async (server) => await new Promise<void>((resolve) => { server.close(() => { resolve() }) })))
  })

  /** Boot the application, and try to open a socket on it at `path`: whether the server took it. */
  async function accepts (application: new () => unknown, path: string): Promise<boolean> {
    const server = await stoneApp({ modules: [application] }).handle<WebSocketServer>(() => undefined)
    servers.push(server)
    if (server.address() === null) { await once(server, 'listening') }

    const client = new WebSocket(`ws://127.0.0.1:${(server.address() as AddressInfo).port}${path}`)
    clients.push(client)
    client.on('error', () => {})

    const outcome = await Promise.race([
      once(client, 'open').then(() => true),
      once(client, 'unexpected-response').then(() => false),
      once(client, 'error').then(() => false)
    ])
    return outcome
  }

  it('ignores the path of `url`: the server takes a connection on any path', async () => {
    expect(await accepts(AcceptsAnyPath, '/')).toBe(true)
    expect(await accepts(AcceptsAnyPath, '/anything/at/all')).toBe(true)
  })

  it('takes a connection on `server.path` only', async () => {
    expect(await accepts(AcceptsOnePath, '/ws')).toBe(true)
    expect(await accepts(AcceptsOnePath, '/other')).toBe(false)
  })
})

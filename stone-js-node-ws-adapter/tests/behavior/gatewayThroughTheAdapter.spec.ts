import { once } from 'node:events'
import { type AddressInfo } from 'node:net'
import { StoneApp, stoneApp, type IncomingEvent } from '@stone-js/core'
import { WebSocket, type WebSocketServer } from 'ws'
import { OnConnect, OnEvent, Realtime, RealtimeGateway, RealtimeManager, connectionOf, type Connection } from '@stone-js/realtime'
import { NodeWs } from '../../src/decorators/NodeWs'

/** The method decorators are typed with the legacy signature; they are applied here the way the language does. */
type MethodDecoration = (target: Function, context: ClassMethodDecoratorContext) => void
const onConnect = OnConnect() as unknown as MethodDecoration
const onMessage = OnEvent('room:1', 'message') as unknown as MethodDecoration

/** What a gateway method was given: the payload, and the connection that `connectionOf` finds on the event. */
const seen: Array<{ key: string, payload: unknown, connection: Connection | undefined }> = []

@RealtimeGateway()
class Lobby {
  @onConnect
  welcome (payload: unknown, event: IncomingEvent): void {
    seen.push({ key: 'connect', payload, connection: connectionOf(event) })
  }

  @onMessage
  say (payload: unknown, event: IncomingEvent): void {
    seen.push({ key: 'message', payload, connection: connectionOf(event) })
  }
}

// `url` is documented and read by the adapter, but the options type does not declare it: it is cast here.
@NodeWs({ url: 'ws://localhost:0' } as Record<string, unknown>)
@Realtime({ driver: 'memory' })
@StoneApp({ name: 'lobby' })
class Application {}

/**
 * A gateway reached through the real adapter: the application is booted on the real Node WebSocket
 * adapter, the real realtime module and the real key-router, and a real `ws` client talks to it over a
 * socket. What the gateway receives is built by the adapter, not by the test, so this is the check that
 * the adapter and the reader of its event agree on where the connection is.
 */
describe('a gateway reached through the Node WebSocket adapter', () => {
  const servers: WebSocketServer[] = []
  const clients: WebSocket[] = []

  beforeEach(() => { seen.length = 0 })

  afterEach(async () => {
    for (const client of clients.splice(0)) { client.terminate() }
    await Promise.all(servers.splice(0).map(async (server) => await new Promise<void>((resolve) => { server.close(() => { resolve() }) })))
    RealtimeManager.setInstance(undefined)
  })

  /** Boots the application and opens one client on it. */
  async function connect (url?: string): Promise<{ url: string, client: WebSocket }> {
    let address = url

    if (address === undefined) {
      const server = await stoneApp({ modules: [Application, Lobby] }).run<WebSocketServer>()
      servers.push(server)
      if (server.address() === null) { await once(server, 'listening') }
      address = `ws://localhost:${(server.address() as AddressInfo).port}`
    }

    const client = new WebSocket(address)
    clients.push(client)
    await once(client, 'open')

    return { url: address, client }
  }

  it('hands the connection to the method that handles the connect, and to the one that handles a message', async () => {
    const { client } = await connect()

    await vi.waitFor(() => { expect(seen.map((entry) => entry.key)).toEqual(['connect']) })
    client.send(JSON.stringify({ channel: 'room:1', event: 'message', payload: { text: 'hi' } }))
    await vi.waitFor(() => { expect(seen.map((entry) => entry.key)).toEqual(['connect', 'message']) })

    expect(seen[1].payload).toEqual({ text: 'hi' })
    expect(seen[0].connection?.id).toMatch(/^conn_\d+$/)
    expect(typeof seen[0].connection?.send).toBe('function')
    expect(seen[1].connection?.id).toBe(seen[0].connection?.id)
  })

  it('tells two sockets apart', async () => {
    const first = await connect()
    const second = await connect(first.url)

    await vi.waitFor(() => { expect(seen).toHaveLength(2) })

    expect(new Set(seen.map((entry) => entry.connection?.id)).size).toBe(2)
    expect(second.client.readyState).toBe(WebSocket.OPEN)
  })
})

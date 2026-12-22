import { once } from 'node:events'
import { type AddressInfo } from 'node:net'
import { StoneApp, stoneApp, type IncomingEvent } from '@stone-js/core'
import { WebSocket, type WebSocketServer } from 'ws'
import {
  OnConnect,
  OnDisconnect,
  OnEvent,
  OnSubscribe,
  Realtime,
  RealtimeGateway,
  RealtimeManager,
  MemoryConnectionStore,
  connectionOf,
  type Connection
} from '@stone-js/realtime'
import { NodeWs } from '../../src/decorators/NodeWs'

/** The method decorators are typed with the legacy signature; they are applied here the way the language does. */
type MethodDecoration = (target: Function, context: ClassMethodDecoratorContext) => void
const onConnect = OnConnect() as unknown as MethodDecoration
const onMessage = OnEvent('room:1', 'message') as unknown as MethodDecoration
const onSubscribe = OnSubscribe() as unknown as MethodDecoration
const onDisconnect = OnDisconnect() as unknown as MethodDecoration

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

  @onSubscribe
  joined (payload: unknown, event: IncomingEvent): void {
    seen.push({ key: 'subscribe', payload, connection: connectionOf(event) })
  }

  @onDisconnect
  left (payload: unknown, event: IncomingEvent): void {
    seen.push({ key: 'disconnect', payload, connection: connectionOf(event) })
  }
}

// Port 0 asks the system for a free one, so the tests can run side by side.
@NodeWs({ url: 'ws://localhost:0' })
@Realtime({ driver: 'memory' })
@StoneApp({ name: 'lobby' })
class Application {}

// The same application, with a realtime driver that does not exist.
@NodeWs({ url: 'ws://localhost:0' })
@Realtime({ driver: 'nowhere' as unknown as 'memory' })
@StoneApp({ name: 'broken' })
class BrokenApplication {}

/**
 * A gateway reached through the real adapter: the application is booted on the real Node WebSocket
 * adapter, the real realtime module and the real key-router, and a real `ws` client talks to it over a
 * socket. What the gateway receives is built by the adapter, not by the test, so this is the check that
 * the adapter and the reader of its event agree on where the connection is.
 */
describe('a gateway reached through the Node WebSocket adapter', () => {
  const servers: WebSocketServer[] = []
  const clients: WebSocket[] = []

  beforeEach(() => {
    seen.length = 0
    MemoryConnectionStore.create('memory').clear()
  })

  afterEach(async () => {
    const opened = clients.length
    for (const client of clients.splice(0)) { client.terminate() }
    await Promise.all(servers.splice(0).map(async (server) => await new Promise<void>((resolve) => { server.close(() => { resolve() }) })))

    // A socket that has gone is still being handled for a moment: its disconnect boots the kernel, which
    // publishes a manager. Until every disconnect has reached its handler, clearing the process-wide
    // state here would be undone, and the next test would start on a server that already has a manager.
    await vi.waitFor(() => { expect(seen.filter((entry) => entry.key === 'disconnect')).toHaveLength(opened) })

    RealtimeManager.setInstance(undefined)
    MemoryConnectionStore.create('memory').clear()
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

  /** What a client is sent, parsed: the frames a broadcast to its channels produce. */
  function framesOf (client: WebSocket): Array<Record<string, unknown>> {
    const frames: Array<Record<string, unknown>> = []
    client.on('message', (data) => { frames.push(JSON.parse(String(data))) })
    return frames
  }

  /** The connection ids the server holds as members of a channel, read from the store the application's broadcaster uses. */
  async function membersOf (channel: string): Promise<string[]> {
    const members = await RealtimeManager.getInstance()?.connection().members(channel)
    return (members ?? []).map((member) => member.connectionId).sort()
  }

  /** The id the server gave the n-th socket that connected, as the connect handler saw it. */
  function connectedIds (): Array<string | undefined> {
    return seen.filter((entry) => entry.key === 'connect').map((entry) => entry.connection?.id)
  }

  describe('on a server that has just started', () => {
    it('counts the first socket that subscribes, then the second one too', async () => {
      const first = await connect()
      await vi.waitFor(() => { expect(connectedIds()).toHaveLength(1) })
      first.client.send(JSON.stringify({ type: 'subscribe', channel: 'room:1' }))
      await vi.waitFor(() => { expect(seen.filter((entry) => entry.key === 'subscribe')).toHaveLength(1) })

      const [firstId] = connectedIds() as string[]
      expect(await membersOf('room:1')).toEqual([firstId])

      const second = await connect(first.url)
      await vi.waitFor(() => { expect(connectedIds()).toHaveLength(2) })
      second.client.send(JSON.stringify({ type: 'subscribe', channel: 'room:1' }))
      await vi.waitFor(() => { expect(seen.filter((entry) => entry.key === 'subscribe')).toHaveLength(2) })

      const [, secondId] = connectedIds() as string[]
      expect(await membersOf('room:1')).toEqual([firstId, secondId].sort())
    })

    it('delivers a broadcast to the first socket that subscribed, as to every other one', async () => {
      const first = await connect()
      const heardByFirst = framesOf(first.client)
      first.client.send(JSON.stringify({ type: 'subscribe', channel: 'room:1' }))
      await vi.waitFor(() => { expect(seen.filter((entry) => entry.key === 'subscribe')).toHaveLength(1) })

      const second = await connect(first.url)
      const heardBySecond = framesOf(second.client)
      second.client.send(JSON.stringify({ type: 'subscribe', channel: 'room:1' }))
      await vi.waitFor(() => { expect(seen.filter((entry) => entry.key === 'subscribe')).toHaveLength(2) })

      await RealtimeManager.getInstance()?.connection().broadcast('room:1', 'news', { n: 1 })

      const expected = [{ channel: 'room:1', event: 'news', payload: { n: 1 } }]
      await vi.waitFor(() => { expect(heardBySecond).toEqual(expected) })
      expect(heardByFirst).toEqual(expected)
    })

    it('forgets the first socket when it leaves', async () => {
      const first = await connect()
      first.client.send(JSON.stringify({ type: 'subscribe', channel: 'room:1' }))
      await vi.waitFor(() => { expect(seen.filter((entry) => entry.key === 'subscribe')).toHaveLength(1) })
      expect(await membersOf('room:1')).toHaveLength(1)

      first.client.close()

      await vi.waitFor(async () => { expect(await membersOf('room:1')).toEqual([]) })
    })
  })
})

describe('an application the Node WebSocket adapter cannot initialize', () => {
  it('does not start, instead of failing on its first socket', async () => {
    await expect(stoneApp({ modules: [BrokenApplication, Lobby] }).run()).rejects.toThrow('Unknown realtime driver "nowhere"')
  })
})

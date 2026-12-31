import { once } from 'node:events'
import { type AddressInfo } from 'node:net'
import { Config } from '@stone-js/config'
import { StoneApp, getBlueprint, type IBlueprint, type IContainer } from '@stone-js/core'
import { WebSocketServer } from 'ws'
import { Realtime } from '../../src/decorators/Realtime'
import { RealtimeClient } from '../../src/RealtimeClient'
import { RealtimeClientServiceProvider } from '../../src/RealtimeClientServiceProvider'
import { RealtimeError } from '../../src/errors/RealtimeError'

/**
 * Which URL is which. `@Realtime` takes the endpoint of the CLIENT (`clientUrl`, and `url` under its
 * older name), keeps it out of the connection's own options, and the client provider connects to it.
 * Followed from the decorator to a socket on a real `ws` server.
 */
describe('the endpoint the realtime client connects to', () => {
  const servers: WebSocketServer[] = []
  const clients: RealtimeClient[] = []

  afterEach(async () => {
    for (const client of clients.splice(0)) { client.close() }
    for (const server of servers.splice(0)) {
      for (const socket of server.clients) { socket.terminate() }
      await new Promise<void>((resolve) => { server.close(() => { resolve() }) })
    }
  })

  /** A server, and what has connected to it. */
  async function listen (): Promise<{ url: string, connections: unknown[] }> {
    const server = new WebSocketServer({ port: 0, host: '127.0.0.1' })
    servers.push(server)
    if (server.address() === null) { await once(server, 'listening') }
    const connections: unknown[] = []
    server.on('connection', (socket) => { connections.push(socket) })
    return { url: `ws://127.0.0.1:${(server.address() as AddressInfo).port}`, connections }
  }

  /** The client the provider binds as `realtime`, for the `stone.realtime` an application declared. */
  function clientOf (application: new () => unknown): RealtimeClient {
    const blueprint = Config.create(getBlueprint(application) as object) as unknown as IBlueprint
    let bound: RealtimeClient | undefined
    const container = {
      make: () => blueprint,
      instanceIf: () => container,
      alias: () => container,
      singletonIf: (_key: string, factory: () => RealtimeClient) => { bound = factory(); return container }
    } as unknown as IContainer
    new RealtimeClientServiceProvider(container).register()
    clients.push(bound as RealtimeClient)
    return bound as RealtimeClient
  }

  it('is `clientUrl`: the client connects there, and Redis keeps its own settings', async () => {
    const { url, connections } = await listen()

    @Realtime({ driver: 'redis', clientUrl: url, options: { host: 'redis.internal', port: 6380 } })
    @StoneApp({ name: 'chat' })
    class Application {}

    const blueprint = getBlueprint(Application) as { stone: { realtime: Record<string, any> } }
    expect(blueprint.stone.realtime.connections).toEqual([{ name: 'redis', driver: 'redis', options: { host: 'redis.internal', port: 6380 } }])

    await clientOf(Application).connect()
    expect(connections).toHaveLength(1)
  })

  it('is still read from `url`, the name it had, as a client endpoint and never as the Redis server', async () => {
    const { url, connections } = await listen()

    @Realtime({ driver: 'redis', url })
    @StoneApp({ name: 'chat' })
    class Application {}

    const blueprint = getBlueprint(Application) as { stone: { realtime: Record<string, any> } }
    expect(blueprint.stone.realtime.connections[0]).not.toHaveProperty('url')

    await clientOf(Application).connect()
    expect(connections).toHaveLength(1)
  })

  it('prefers `clientUrl` when both are given', async () => {
    const wanted = await listen()
    const ignored = await listen()

    @Realtime({ driver: 'memory', url: ignored.url, clientUrl: wanted.url })
    @StoneApp({ name: 'chat' })
    class Application {}

    await clientOf(Application).connect()

    expect(wanted.connections).toHaveLength(1)
    expect(ignored.connections).toHaveLength(0)
  })

  it('is required by the client: without either, it says which setting is missing', () => {
    @Realtime({ driver: 'memory' })
    @StoneApp({ name: 'chat' })
    class Application {}

    expect(() => clientOf(Application)).toThrow(RealtimeError)
    expect(() => clientOf(Application)).toThrow('`stone.realtime.clientUrl`')
  })

  it('hands the client the `reconnect` setting of the configuration', async () => {
    const { url, connections } = await listen()
    const blueprint = Config.create({ stone: { realtime: { clientUrl: url, reconnect: false } } }) as unknown as IBlueprint
    const create = vi.spyOn(RealtimeClient, 'create')
    const container = { make: () => blueprint, instanceIf: () => container, alias: () => container, singletonIf: () => container } as unknown as IContainer

    new RealtimeClientServiceProvider(container).register()

    expect(create).toHaveBeenCalledWith({ url, reconnect: false })
    expect(connections).toHaveLength(0) // building the client connects to nothing yet
    create.mockRestore()
  })
})

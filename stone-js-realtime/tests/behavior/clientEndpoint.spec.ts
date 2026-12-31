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
 * Which URL is which. `@Realtime` takes the endpoint of the CLIENT (`clientUrl`), keeps it out of
 * the connection's own options, and the client provider connects to it. `url` is the address of the
 * backend of a connection, here as in every other module.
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

  it('keeps `url` for the backend of a connection, as in every other module, and never as a client endpoint', () => {
    @Realtime({ driver: 'redis', url: 'redis://redis.internal:6380' })
    @StoneApp({ name: 'chat' })
    class Application {}

    const blueprint = getBlueprint(Application) as { stone: { realtime: Record<string, any> } }
    expect(blueprint.stone.realtime.connections).toEqual([{ name: 'redis', driver: 'redis', url: 'redis://redis.internal:6380' }])
    expect(blueprint.stone.realtime).not.toHaveProperty('url')
    expect(() => clientOf(Application)).toThrow('`stone.realtime.clientUrl`')
  })

  it('no longer reads `stone.realtime.url` as the endpoint, and says it was renamed', () => {
    const blueprint = Config.create({ stone: { realtime: { url: 'wss://old.example.com/ws' } } }) as unknown as IBlueprint
    const container = { make: () => blueprint, instanceIf: () => container, alias: () => container, singletonIf: () => container } as unknown as IContainer

    expect(() => new RealtimeClientServiceProvider(container).register()).toThrow(RealtimeError)
    expect(() => new RealtimeClientServiceProvider(container).register()).toThrow('was renamed `stone.realtime.clientUrl`')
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

import { once } from 'node:events'
import { createServer, type AddressInfo } from 'node:net'
import { WebSocketServer, type WebSocket } from 'ws'
import { RealtimeClient } from '../../src/RealtimeClient'
import { RealtimeError } from '../../src/errors/RealtimeError'

/**
 * The isomorphic client against a real `ws` server, over a real socket. What is checked is what a user
 * sees: `connect()` settles, a dropped connection comes back, and what the client had asked for comes
 * back with it.
 */
describe('the realtime client against a server that comes and goes', () => {
  const servers: WebSocketServer[] = []
  const clients: RealtimeClient[] = []

  afterEach(async () => {
    for (const client of clients.splice(0)) { client.close() }
    for (const server of servers.splice(0)) {
      for (const socket of server.clients) { socket.terminate() }
      await new Promise<void>((resolve) => { server.close(() => { resolve() }) })
    }
  })

  /** A port nothing listens on: asked from the system, then given back. */
  async function unusedPort (): Promise<number> {
    const probe = createServer()
    probe.listen(0, '127.0.0.1')
    await once(probe, 'listening')
    const { port } = probe.address() as AddressInfo
    await new Promise<void>((resolve) => { probe.close(() => { resolve() }) })
    return port
  }

  /** A server that records what each socket that connects to it says. */
  async function listen (port: number = 0): Promise<{ server: WebSocketServer, port: number, sockets: WebSocket[], frames: Array<Record<string, unknown>> }> {
    const server = new WebSocketServer({ port, host: '127.0.0.1' })
    servers.push(server)
    if (server.address() === null) { await once(server, 'listening') }
    const sockets: WebSocket[] = []
    const frames: Array<Record<string, unknown>> = []
    server.on('connection', (socket) => {
      sockets.push(socket)
      socket.on('message', (data) => { frames.push(JSON.parse(String(data))) })
    })
    return { server, port: (server.address() as AddressInfo).port, sockets, frames }
  }

  /** A client with a backoff short enough for a test. */
  function clientFor (port: number, options: Partial<ConstructorParameters<typeof RealtimeClient>[0]> = {}): RealtimeClient {
    const client = RealtimeClient.create({
      url: `ws://127.0.0.1:${port}`,
      reconnect: { initialDelay: 10, maxDelay: 50 },
      ...options
    })
    clients.push(client)
    return client
  }

  describe('when it cannot connect', () => {
    it('rejects connect() with an error that names the endpoint, instead of never settling', async () => {
      const port = await unusedPort()
      const client = clientFor(port, { reconnect: false })

      const failure = await client.connect().then(() => undefined, (error: unknown) => error)

      expect(failure).toBeInstanceOf(RealtimeError)
      expect((failure as Error).message).toContain(`ws://127.0.0.1:${port}`)
      expect(client.connected).toBe(false)
    }, 2000)

    it('lets the next call try again, instead of handing back the failed attempt', async () => {
      const port = await unusedPort()
      const client = clientFor(port, { reconnect: false })
      await expect(client.connect()).rejects.toBeInstanceOf(RealtimeError)

      const { sockets } = await listen(port)
      await client.connect()

      expect(client.connected).toBe(true)
      expect(sockets).toHaveLength(1)
    }, 2000)

    it('keeps trying in the background and connects once the server is there', async () => {
      const port = await unusedPort()
      const client = clientFor(port)
      await expect(client.connect()).rejects.toBeInstanceOf(RealtimeError)

      const { sockets } = await listen(port)

      await vi.waitFor(() => { expect(sockets).toHaveLength(1) }, { timeout: 1500 })
      await vi.waitFor(() => { expect(client.connected).toBe(true) }, { timeout: 1500 })
    }, 4000)
  })

  describe('when an open connection drops', () => {
    it('reconnects and asks again for the channels it listens to, and delivers what comes next', async () => {
      const { port, sockets, frames } = await listen()
      const client = clientFor(port)
      const heard: unknown[] = []
      client.on('room:1', (message) => { heard.push(message.payload) })
      await client.connect()
      await vi.waitFor(() => { expect(frames).toEqual([{ type: 'subscribe', channel: 'room:1' }]) })

      sockets[0].terminate()

      await vi.waitFor(() => { expect(sockets).toHaveLength(2) }, { timeout: 1500 })
      await vi.waitFor(() => { expect(frames).toHaveLength(2) }, { timeout: 1500 })
      expect(frames[1]).toEqual({ type: 'subscribe', channel: 'room:1' })
      expect(client.connected).toBe(true)

      sockets[1].send(JSON.stringify({ channel: 'room:1', event: 'news', payload: 'after' }))
      await vi.waitFor(() => { expect(heard).toEqual(['after']) })
    }, 5000)

    it('does not reconnect when told not to', async () => {
      const { port, sockets } = await listen()
      const client = clientFor(port, { reconnect: false })
      await client.connect()

      sockets[0].terminate()
      await vi.waitFor(() => { expect(client.connected).toBe(false) })
      await new Promise((resolve) => setTimeout(resolve, 150))

      expect(sockets).toHaveLength(1)
      expect(client.connected).toBe(false)
    }, 3000)

    it('stops trying once close() is called', async () => {
      const { port, sockets, server } = await listen()
      const client = clientFor(port, { reconnect: { initialDelay: 300, maxDelay: 300, jitter: 0 } })
      await client.connect()
      sockets[0].terminate()
      await vi.waitFor(() => { expect(client.connected).toBe(false) }, { interval: 5 })

      // The retry is waiting for its turn, 300 ms away: closing now must cancel it.
      client.close()
      await new Promise((resolve) => setTimeout(resolve, 600))

      expect(sockets).toHaveLength(1)
      expect(server.clients.size).toBe(0)
      expect(client.connected).toBe(false)
    }, 3000)
  })
})

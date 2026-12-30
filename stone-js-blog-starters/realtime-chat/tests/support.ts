import { WebSocket } from 'ws'
import { vi } from 'vitest'
import { StoneFactory } from '@stone-js/core'
import { Application } from '../app/Application'
import { ChatGateway } from '../app/ChatGateway'
import { MemoryConnectionStore, RealtimeManager } from '@stone-js/realtime'

/** A frame the server pushed to a socket. */
export interface Frame {
  channel: string
  event: string
  payload: any
}

/** A WebSocket client that keeps every frame it receives. */
export class Client {
  readonly frames: Frame[] = []

  private constructor (private readonly socket: WebSocket) {
    socket.on('message', (data) => { this.frames.push(JSON.parse(String(data))) })
  }

  /** Open a connection and wait until it is open. */
  static async connect (url: string): Promise<Client> {
    const socket = new WebSocket(url)
    await new Promise<void>((resolve, reject) => { socket.once('open', resolve); socket.once('error', reject) })
    return new Client(socket)
  }

  /** Join a channel, and return the connection id the server gave this socket. */
  async join (channel: string): Promise<string> {
    this.socket.send(JSON.stringify({ type: 'subscribe', channel }))
    const presence = await this.waitFor((frame) => frame.channel === channel && frame.event === 'presence' && frame.payload.joined !== undefined)
    return presence.payload.joined
  }

  /** Send an event frame to the gateway. */
  send (channel: string, event: string, payload: unknown): void {
    this.socket.send(JSON.stringify({ channel, event, payload }))
  }

  /** Send any JSON frame, as is. */
  sendRaw (frame: unknown): void {
    this.socket.send(JSON.stringify(frame))
  }

  /** Wait for a frame this client has received, whatever it did before. */
  async waitFor (predicate: (frame: Frame) => boolean): Promise<Frame> {
    return await vi.waitFor(() => {
      const frame = this.frames.find(predicate)
      if (frame === undefined) throw new Error(`No matching frame yet, got ${JSON.stringify(this.frames)}`)
      return frame
    })
  }

  /** Leave: close the socket and wait until it is closed. */
  async close (): Promise<void> {
    const closed = new Promise<void>((resolve) => { this.socket.once('close', () => { resolve() }) })
    this.socket.close()
    await closed
  }
}

/** A running chat server. */
export interface ChatServer {
  url: string
  connect: () => Promise<Client>
  stop: () => Promise<void>
}

/**
 * Boot the real application (the real WebSocket adapter, the real kernel, the real gateway) on a
 * free port, the way `npm run dev` does, and return a way to reach it.
 *
 * Known on 0.8.20 (PR #344): the first socket a freshly started server accepts is not registered in
 * the connection store, so it would join channels and receive nothing. Every server here therefore
 * starts with a throwaway connection, kept open until `stop()`. Delete it when #344 is released.
 */
export async function startChat (): Promise<ChatServer> {
  const server: any = await StoneFactory.create({ modules: [Application, ChatGateway] })
    // Port 0: let the system pick a free port. The adapter reads its address from the blueprint.
    .configure((blueprint) => { blueprint.get<Array<{ url?: string }>>('stone.adapters', [])[0].url = 'ws://127.0.0.1:0' })
    .run()

  if (server.address() === null) await new Promise((resolve) => server.once('listening', resolve))

  const url = `ws://127.0.0.1:${String(server.address().port)}`
  const clients: Client[] = []

  const connect = async (): Promise<Client> => {
    const client = await Client.connect(url)
    clients.push(client)
    return client
  }

  // The throwaway connection: the server boots the realtime module on its first event, and a socket
  // accepted before that is never registered. Wait for the boot, then carry on.
  await connect()
  await vi.waitFor(() => { if (RealtimeManager.getInstance() === undefined) throw new Error('the server has not booted yet') })

  const stop = async (): Promise<void> => {
    server.clients.forEach((socket: WebSocket) => { socket.terminate() })
    await new Promise<void>((resolve) => server.close(() => { resolve() }))
    // Presence lives in a module-level store: leave nothing behind for the next test.
    MemoryConnectionStore.create().clear()
    RealtimeManager.setInstance(undefined)
  }

  return { url, connect, stop }
}

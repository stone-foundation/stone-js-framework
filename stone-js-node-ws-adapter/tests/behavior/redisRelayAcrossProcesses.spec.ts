import { spawn, type ChildProcess } from 'node:child_process'
import { once } from 'node:events'
import { connect } from 'node:net'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { WebSocket } from 'ws'
import { findRedis, type RealRedis } from '../helpers/redisServer'

/**
 * A fleet of two processes behind one Redis, and the sockets of their clients.
 *
 * Each process is a Stone.js application of its own (the Node WebSocket adapter, the realtime module
 * on its Redis connection), started with `node`, holding the sockets that connect to it. A message
 * published by one of them has to reach the sockets subscribed to the channel on both, the publisher's
 * own included, once. That is what "the Redis driver fans out" means to the application running it.
 *
 * It needs a real Redis: `STONE_TEST_REDIS_URL` points at one, or a `redis-server` on the PATH
 * (`STONE_REDIS_SERVER` names it) is started for the run. Without either the tests are skipped; the
 * driver's behaviour is also checked, against a stand-in for the wire, in `@stone-js/realtime`.
 */
const redis: RealRedis | undefined = await findRedis()
afterAll(async () => { await redis?.stop() })

const fixture = fileURLToPath(new URL('./fixtures/relayNode.mjs', import.meta.url))

interface Node {
  port: number
  /** Ask the node to do something, and wait for its answer. */
  ask: (command: Record<string, unknown>) => Promise<unknown>
  stop: () => Promise<void>
}

/** One inline command over a plain socket, and everything Redis answers: all this test needs from Redis itself. */
async function redisCommand (url: string, command: string): Promise<string> {
  const { hostname, port } = new URL(url)
  const socket = connect(Number(port), hostname)
  const replies: Buffer[] = []
  socket.on('data', (chunk: Buffer) => { replies.push(chunk) })
  socket.write(`${command}\r\nQUIT\r\n`)
  await once(socket, 'close')
  return Buffer.concat(replies).toString()
}

/** How many connections are subscribed to a pattern on the Redis: one for every node that joined a fan-out. */
async function subscribers (url: string): Promise<number> {
  return (await redisCommand(url, 'CLIENT LIST')).split('\n').filter((line) => /\bpsub=[1-9]/.test(line)).length
}

describe.skipIf(redis === undefined)('a message published by one process, on a Redis shared by two', () => {
  const children: ChildProcess[] = []
  const sockets: WebSocket[] = []
  let sequence = 0
  let prefix: string

  beforeEach(() => { prefix = `relay-${process.pid}-${++sequence}` })

  afterEach(async () => {
    for (const socket of sockets.splice(0)) { socket.terminate() }
    await Promise.all(children.splice(0).map(async (child) => {
      if (child.exitCode !== null) { return }
      const exited = once(child, 'exit')
      child.kill('SIGTERM')
      await exited
    }))
  })

  /** Start a node: a process of its own, which says on stdout when it accepts sockets. */
  async function start (name: string): Promise<Node> {
    const child = spawn(process.execPath, [fixture], {
      env: { ...process.env, REDIS_URL: redis?.url, REDIS_PREFIX: prefix, NODE_NAME: name },
      stdio: ['pipe', 'pipe', 'inherit']
    })
    children.push(child)

    const pending = new Map<number, (result: unknown) => void>()
    let ready: (port: number) => void
    const listening = new Promise<number>((resolve) => { ready = resolve })
    createInterface({ input: child.stdout as NodeJS.ReadableStream }).on('line', (line) => {
      const message = JSON.parse(line) as { ready?: number, id?: number, result?: unknown }
      if (message.ready !== undefined) { ready(message.ready) }
      if (message.id !== undefined) { pending.get(message.id)?.(message.result) }
    })

    let ids = 0
    return {
      port: await listening,
      ask: async (command) => await new Promise((resolve) => {
        const id = ++ids
        pending.set(id, resolve)
        child.stdin?.write(`${JSON.stringify({ id, ...command })}\n`)
      }),
      stop: async () => {
        const exited = once(child, 'exit')
        child.kill('SIGTERM')
        await exited
      }
    }
  }

  /** A client connected to a node, subscribed to the channels, collecting the frames it is sent. */
  async function client (node: Node, ...channels: string[]): Promise<Array<Record<string, unknown>>> {
    const frames: Array<Record<string, unknown>> = []
    const socket = new WebSocket(`ws://127.0.0.1:${node.port}`)
    sockets.push(socket)
    socket.on('message', (data) => { frames.push(JSON.parse(String(data))) })
    await once(socket, 'open')
    for (const channel of channels) { socket.send(JSON.stringify({ type: 'subscribe', channel })) }
    return frames
  }

  /** Wait until the node holds `count` members on the channel: the subscription has been processed. */
  async function holds (node: Node, channel: string, count: number): Promise<void> {
    await vi.waitFor(async () => { expect(await node.ask({ cmd: 'members', channel })).toBe(count) }, { timeout: 5000 })
  }

  const quiet = async (): Promise<void> => { await new Promise((resolve) => setTimeout(resolve, 300)) }

  /** Two nodes with one client each on `room:1`, both nodes subscribed to the Redis. */
  async function fleet (): Promise<{ first: Node, second: Node, heardByFirst: Array<Record<string, unknown>>, heardBySecond: Array<Record<string, unknown>> }> {
    const before = await subscribers(redis?.url as string)
    const first = await start('first')
    const second = await start('second')
    const heardByFirst = await client(first, 'room:1')
    const heardBySecond = await client(second, 'room:1')
    await holds(first, 'room:1', 1)
    await holds(second, 'room:1', 1)
    await vi.waitFor(async () => { expect(await subscribers(redis?.url as string)).toBe(before + 2) }, { timeout: 5000 })
    return { first, second, heardByFirst, heardBySecond }
  }

  it('reaches the sockets of the other process, and the sockets of its own once', async () => {
    const { first, heardByFirst, heardBySecond } = await fleet()

    expect(await first.ask({ cmd: 'broadcast', channel: 'room:1', event: 'news', payload: { n: 1 } })).toBe('sent')

    const expected = [{ channel: 'room:1', event: 'news', payload: { n: 1 } }]
    await vi.waitFor(() => { expect(heardBySecond).toEqual(expected) }, { timeout: 5000 })
    await vi.waitFor(() => { expect(heardByFirst).toEqual(expected) }, { timeout: 5000 })
    await quiet()
    expect(heardByFirst).toEqual(expected)
    expect(heardBySecond).toEqual(expected)
  }, 30000)

  it('works the same whichever process publishes', async () => {
    const { second, heardByFirst, heardBySecond } = await fleet()

    await second.ask({ cmd: 'broadcast', channel: 'room:1', event: 'from-second', payload: 2 })

    await vi.waitFor(() => { expect(heardByFirst).toHaveLength(1) }, { timeout: 5000 })
    await vi.waitFor(() => { expect(heardBySecond).toHaveLength(1) }, { timeout: 5000 })
    await quiet()
    expect(heardByFirst.map((frame) => frame.event)).toEqual(['from-second'])
    expect(heardBySecond.map((frame) => frame.event)).toEqual(['from-second'])
  }, 30000)

  it('does not reach a socket that is not a member of the channel, on either process', async () => {
    const { first, second, heardByFirst, heardBySecond } = await fleet()
    const elsewhereOnFirst = await client(first, 'room:2')
    const nowhereOnSecond = await client(second)
    await holds(first, 'room:2', 1)

    await first.ask({ cmd: 'broadcast', channel: 'room:1', event: 'news' })

    await vi.waitFor(() => { expect(heardByFirst).toHaveLength(1) }, { timeout: 5000 })
    await vi.waitFor(() => { expect(heardBySecond).toHaveLength(1) }, { timeout: 5000 })
    await quiet()
    expect(elsewhereOnFirst).toEqual([])
    expect(nowhereOnSecond).toEqual([])
  }, 30000)

  it('keeps one subscriber per process, however many sockets it holds', async () => {
    const before = await subscribers(redis?.url as string)
    const node = await start('crowded')
    for (let n = 0; n < 5; n++) { await client(node, 'room:1') }
    await holds(node, 'room:1', 5)
    await vi.waitFor(async () => { expect(await subscribers(redis?.url as string)).toBe(before + 1) }, { timeout: 5000 })

    await quiet()

    expect(await subscribers(redis?.url as string)).toBe(before + 1)
  }, 30000)
})

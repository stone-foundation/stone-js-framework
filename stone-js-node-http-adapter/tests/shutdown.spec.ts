import net from 'node:net'
import { RunningApp, serveHandler } from './helpers/serveApp'

/**
 * What SIGTERM does to a running server, with the real adapter, the real kernel and its real
 * `onStop` hooks. Only `process.exit` is replaced, since a real one would end the test runner, and it
 * records when the process would have exited.
 */
describe('a server told to stop', () => {
  let app: RunningApp | undefined
  let exited: Promise<number>
  let startedAt: number

  /** Boots the server with these `onStop` hooks and this grace period, then sends SIGTERM. */
  async function stopWith (hooks: Array<() => unknown>, gracePeriod: number): Promise<{ failures: string[] }> {
    const failures: string[] = []

    app = await serveHandler(() => ({ ok: true }), {
      configure: (blueprint) => {
        blueprint.set('stone.adapter.shutdownGracePeriod', gracePeriod)
        blueprint.set('stone.lifecycleHooks.onStop', hooks)
        blueprint.set<unknown>('stone.logger.resolver', () => ({ error: (message: string, context: any) => failures.push(`${message} ${String(context?.error?.message ?? '')}`), warn () {}, info () {}, debug () {}, trace () {} }))
      }
    })

    exited = new Promise((resolve) => {
      vi.spyOn(process, 'exit').mockImplementation(((code?: number) => { resolve(code ?? 0) }) as never)
    })

    startedAt = Date.now()
    process.emit('SIGTERM')

    return { failures }
  }

  afterEach(async () => {
    vi.restoreAllMocks()
    await app?.stop()
    app = undefined
  })

  it('exits, and says why a hook failed, when an onStop hook throws', async () => {
    const { failures } = await stopWith([async () => { throw new Error('the broker is gone') }], 1500)

    expect(await exited).toBe(0)
    expect(Date.now() - startedAt).toBeLessThan(1000)
    expect(failures.join('\n')).toContain('the broker is gone')
  })

  it('still runs the hooks that come after one that failed', async () => {
    const ran: string[] = []

    await stopWith([
      async () => { ran.push('first'); throw new Error('boom') },
      async () => { ran.push('second') }
    ], 1500)

    expect(await exited).toBe(0)
    expect(ran).toEqual(['first', 'second'])
  })

  it('exits once the grace period is over when an onStop hook never returns', async () => {
    let released = false
    await stopWith([async () => { await new Promise(() => {}); released = true }], 300)

    expect(await exited).toBe(0)

    const elapsed = Date.now() - startedAt
    expect(released).toBe(false)
    // The period is counted from the signal: a hook is part of the shutdown, not a delay before it.
    expect(elapsed).toBeGreaterThanOrEqual(250)
    expect(elapsed).toBeLessThan(1200)
  })

  it('does not wait for a hook longer than the grace period, whatever it is doing', async () => {
    await stopWith([async () => { await new Promise((resolve) => setTimeout(resolve, 3000)) }], 300)

    expect(await exited).toBe(0)
    expect(Date.now() - startedAt).toBeLessThan(1200)
  })

  it('cuts a connection that is still open when the grace period is over', async () => {
    await stopWith([async () => { await new Promise(() => {}) }], 300)

    const port = Number(new URL(app!.url).port)
    const socket = net.connect(port, '127.0.0.1')
    const closed = new Promise<void>((resolve) => socket.on('close', resolve))
    socket.on('error', () => {})

    expect(await exited).toBe(0)
    await closed
  })

  it('runs the hooks once when the signal arrives twice', async () => {
    const ran: string[] = []

    await stopWith([async () => { ran.push('hook'); await new Promise((resolve) => setTimeout(resolve, 100)) }], 1500)
    process.emit('SIGTERM')

    expect(await exited).toBe(0)
    expect(ran).toEqual(['hook'])
  })
})

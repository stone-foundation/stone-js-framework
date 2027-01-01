import { TelemetryManager } from '../src/TelemetryManager'
import { TelemetryMiddleware } from '../src/middleware/TelemetryMiddleware'
import type { TelemetryRecord } from '../src/declarations'

/** Every rejection nobody handled while the test ran: under Node, the first one ends the process. */
function watchUnhandledRejections (): { seen: unknown[], stop: () => void } {
  const seen: unknown[] = []
  const listener = (reason: unknown): void => { seen.push(reason) }
  process.on('unhandledRejection', listener)
  return { seen, stop: () => { process.off('unhandledRejection', listener) } }
}

/** Long enough for Node to report a rejection that nobody handled. */
const settle = async (): Promise<void> => { await new Promise((resolve) => setTimeout(resolve, 25)) }

describe('an exporter that fails', () => {
  it('does not end the process when its asynchronous export rejects', async () => {
    const watch = watchUnhandledRejections()
    const exporter = { export: async () => { throw new Error('collector is down') } }
    const telemetry = TelemetryManager.create({ exporter })

    telemetry.counter('orders')
    telemetry.gauge('queue.depth', 3)
    telemetry.startSpan('work').end()
    await settle()
    watch.stop()

    expect(watch.seen).toEqual([])
  })

  it('does not break the application when its export throws synchronously', () => {
    const telemetry = TelemetryManager.create({ exporter: { export: () => { throw new Error('sync failure') } } })

    expect(() => { telemetry.counter('orders') }).not.toThrow()
  })

  it('keeps exporting the records that follow a failure', async () => {
    const exported: TelemetryRecord[] = []
    let calls = 0
    const exporter = {
      export: async (record: TelemetryRecord) => {
        calls += 1
        if (calls === 1) { throw new Error('first one is lost') }
        exported.push(record)
      }
    }
    const watch = watchUnhandledRejections()
    const telemetry = TelemetryManager.create({ exporter })

    telemetry.counter('a')
    telemetry.counter('b')
    await settle()
    watch.stop()

    expect(exported.map((record) => record.name)).toEqual(['b'])
    expect(watch.seen).toEqual([])
  })

  it('does not fail an event the middleware is spanning', async () => {
    const watch = watchUnhandledRejections()
    const telemetry = TelemetryManager.create({ exporter: { export: async () => { throw new Error('collector is down') } } })
    const middleware = new TelemetryMiddleware({ telemetry })
    const response = { statusCode: 200 }

    const result = await middleware.handle({ type: 'http' } as any, async () => response as any)
    await settle()
    watch.stop()

    expect(result).toBe(response)
    expect(watch.seen).toEqual([])
  })

  it('lets flush() resolve when the exporter cannot flush, and still asks it to', async () => {
    const flush = vi.fn(async () => { throw new Error('cannot flush') })
    const telemetry = TelemetryManager.create({ exporter: { export: () => {}, flush } })

    await expect(telemetry.flush()).resolves.toBeUndefined()
    expect(flush).toHaveBeenCalledTimes(1)
  })

  it('flushes after an export that failed', async () => {
    const flushed = vi.fn()
    const watch = watchUnhandledRejections()
    const telemetry = TelemetryManager.create({
      exporter: { export: async () => { throw new Error('collector is down') }, flush: flushed }
    })

    telemetry.counter('a')
    await telemetry.flush()
    await settle()
    watch.stop()

    expect(flushed).toHaveBeenCalledTimes(1)
    expect(watch.seen).toEqual([])
  })

  it('lets flush() resolve when the exporter has no flush hook, or a synchronous one that throws', async () => {
    await expect(TelemetryManager.create({ exporter: { export: () => {} } }).flush()).resolves.toBeUndefined()

    const throwing = TelemetryManager.create({ exporter: { export: () => {}, flush: () => { throw new Error('sync flush failure') } } })
    await expect(throwing.flush()).resolves.toBeUndefined()
  })
})

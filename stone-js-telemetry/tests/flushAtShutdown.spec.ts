import { Config } from '@stone-js/config'
import { Adapter, defineStoneApp, getBlueprint } from '@stone-js/core'
import { Telemetry } from '../src/decorators/Telemetry'
import { telemetryBlueprint } from '../src/options/TelemetryBlueprint'

/**
 * What the exporter holds is shipped when the application stops.
 *
 * An exporter that batches (a collector client) keeps records in memory until it is flushed. `flush()`
 * existed on the exporter and on the manager and was called by nothing, so every record still in a batch
 * when the process stopped was lost, silently. The module now flushes from the adapter's `onStop` hook,
 * which the adapter runs when it is told to stop. The hook is bounded, so an exporter that cannot reach
 * its collector delays the shutdown by a fixed amount and no more.
 *
 * The hook is run by a real adapter, which is what runs it in production.
 */

/** The smallest real adapter: the base class machinery, and a way to stop it. */
class StoppableAdapter extends Adapter<any, any, any, any, any, any, any> {
  static create (blueprint: any): StoppableAdapter { return new this(blueprint) }
  async run (): Promise<any> { return undefined }
  async stop (): Promise<void> { await this.executeHooks('onStop') }
}

/** An exporter that batches: it keeps what it is given until it is flushed. */
function batchingExporter (flush: () => Promise<void> = async () => {}): { export: (r: any) => void, flush: () => Promise<void>, held: any[], shipped: any[] } {
  const exporter = {
    held: [] as any[],
    shipped: [] as any[],
    export: (record: any) => { exporter.held.push(record) },
    flush: async () => { await flush(); exporter.shipped.push(...exporter.held.splice(0)) }
  }
  return exporter
}

/** An adapter for an application that declared its telemetry the way a decorated application does. */
function adapterFor (exporter: object): StoppableAdapter {
  @Telemetry({ exporter: exporter as any })
  class Application {}

  return StoppableAdapter.create(Config.create(getBlueprint(Application, { stone: {} }) as any))
}

describe('telemetry at shutdown', () => {
  afterEach(() => { vi.useRealTimers() })

  it('ships what the exporter still holds when the adapter stops', async () => {
    const exporter = batchingExporter()
    exporter.export({ name: 'last.record' })
    const adapter = adapterFor(exporter)

    await adapter.stop()

    expect(exporter.held).toEqual([])
    expect(exporter.shipped).toEqual([{ name: 'last.record' }])
  })

  it('does the same for an application declared with the blueprint, not the decorator', async () => {
    const exporter = batchingExporter()
    exporter.export({ name: 'last.record' })
    const blueprint = defineStoneApp({}, [{ stone: { ...telemetryBlueprint.stone, telemetry: { exporter } } } as any]) as any

    await StoppableAdapter.create(Config.create(blueprint)).stop()

    expect(exporter.shipped).toEqual([{ name: 'last.record' }])
  })

  it('does not wait forever for an exporter that cannot reach its collector', async () => {
    vi.useFakeTimers()
    const exporter = batchingExporter(async () => await new Promise<void>(() => {}))
    const adapter = adapterFor(exporter)
    let stopped = false

    const stopping = adapter.stop().then(() => { stopped = true })
    await vi.advanceTimersByTimeAsync(1999)
    expect(stopped).toBe(false)

    await vi.advanceTimersByTimeAsync(1)
    await stopping

    expect(stopped).toBe(true)
  })

  it('does not fail the shutdown when the exporter fails to flush', async () => {
    const exporter = batchingExporter(async () => { throw new Error('collector is down') })

    await expect(adapterFor(exporter).stop()).resolves.toBeUndefined()
  })

  it('is quick when the exporter is quick: it does not sit out the delay', async () => {
    const exporter = batchingExporter()
    const started = Date.now()

    await adapterFor(exporter).stop()

    expect(Date.now() - started).toBeLessThan(1000)
  })

  it('is not there for an application that does not use the module', async () => {
    const adapter = StoppableAdapter.create(Config.create({ stone: {} } as any))

    await expect(adapter.stop()).resolves.toBeUndefined()
  })
})

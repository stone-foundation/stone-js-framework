import { Config } from '@stone-js/config'
import type { IBlueprint, IContainer } from '@stone-js/core'
import { TelemetryManager } from '../src/TelemetryManager'
import { telemetryBlueprint } from '../src/options/TelemetryBlueprint'
import { TelemetryServiceProvider } from '../src/TelemetryServiceProvider'
import type { TelemetryRecord } from '../src/declarations'

/**
 * The name stamped on the records, from the configuration of an application to the record itself.
 *
 * The blueprint of the module no longer puts a name of its own in `stone.telemetry.serviceName`, so an
 * application that sets none is measured under the name it already carries (`stone.name`, which is
 * also what `/version` answers), not under a second one.
 */
const recordsOf = (stone: Record<string, unknown>, telemetry: Record<string, unknown> = {}): TelemetryRecord[] => {
  const records: TelemetryRecord[] = []
  const exporter = { export: (record: TelemetryRecord) => { records.push(record) } }
  const blueprint = Config.create({
    stone: { ...stone, telemetry: { ...telemetryBlueprint.stone.telemetry, ...telemetry, exporter } }
  }) as unknown as IBlueprint

  let manager: TelemetryManager | undefined
  const container = {
    make: () => blueprint,
    alias: () => container,
    singletonIf: (_key: unknown, factory: () => TelemetryManager) => { manager = factory(); return container }
  } as unknown as IContainer

  void new TelemetryServiceProvider(container).register()
  manager?.counter('orders')
  return records
}

describe('the service name of the records', () => {
  it('is the name of the application when none is configured', () => {
    expect(recordsOf({ name: 'billing-api' }).map(({ service }) => service)).toEqual(['billing-api'])
  })

  it('is the name the application gave to telemetry when it gave one', () => {
    expect(recordsOf({ name: 'billing-api' }, { serviceName: 'billing-worker' }).map(({ service }) => service)).toEqual(['billing-worker'])
  })

  it('is the name of the framework when the application has none either', () => {
    expect(recordsOf({}).map(({ service }) => service)).toEqual(['Stone.js'])
  })

  it('is not decided by the blueprint of the module', () => {
    expect(telemetryBlueprint.stone.telemetry).not.toHaveProperty('serviceName')
  })
})

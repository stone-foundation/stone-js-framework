import { Config } from '@stone-js/config'
import { getBlueprint } from '@stone-js/core'
import { Container } from '@stone-js/service-container'
import { Realtime } from '../../src/decorators/Realtime'
import { realtimeBlueprint } from '../../src/options/RealtimeBlueprint'
import { RealtimeServiceProvider } from '../../src/RealtimeServiceProvider'

describe('@Realtime() with no arguments (zero configuration)', () => {
  it('enables the module with the defaults the blueprint has, like registering the blueprint', () => {
    @Realtime()
    class Application {}

    const blueprint: any = getBlueprint(Application, { stone: {} })

    expect(blueprint.stone.providers).toEqual([RealtimeServiceProvider])
    expect(blueprint.stone.realtime).toEqual(realtimeBlueprint.stone.realtime)
    expect(blueprint.stone.realtime.connections).toBeUndefined()
  })

  it('gives the application a working in-memory broadcaster', async () => {
    @Realtime()
    class Application {}

    const container = Container.create()
    container.instance('blueprint', Config.create(getBlueprint(Application, { stone: {} }) as any))
    for (const Provider of (getBlueprint(Application) as any).stone.providers) {
      await new Provider(container).register()
    }

    const realtime: any = container.make('realtime')
    expect(realtime.name).toBe('memory')
  })

  it('still takes a connection, and a bucket without a driver is the default connection', () => {
    @Realtime({ driver: 'custom', name: 'mine' })
    class WithDriver {}

    @Realtime({ name: 'rt' })
    class WithoutDriver {}

    const named: any = getBlueprint(WithDriver, { stone: {} })
    expect(named.stone.realtime.default).toBe('mine')
    expect(named.stone.realtime.connections).toEqual([expect.objectContaining({ name: 'mine', driver: 'custom' })])

    const bucket: any = getBlueprint(WithoutDriver, { stone: {} })
    expect(bucket.stone.realtime.default).toBe('rt')
    expect(bucket.stone.realtime.connections).toEqual([{ name: 'rt', driver: 'memory' }])
  })
})

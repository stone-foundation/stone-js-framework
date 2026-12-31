import { Config } from '@stone-js/config'
import { getBlueprint } from '@stone-js/core'
import { Container } from '@stone-js/service-container'
import { CloudFile } from '../../src/decorators/CloudFile'
import { cloudFileBlueprint } from '../../src/options/CloudFileBlueprint'
import { CloudFileServiceProvider } from '../../src/CloudFileServiceProvider'

describe('@CloudFile() with no arguments (zero configuration)', () => {
  it('enables the module with the defaults the blueprint has, like registering the blueprint', () => {
    @CloudFile()
    class Application {}

    const blueprint: any = getBlueprint(Application, { stone: {} })

    expect(blueprint.stone.providers).toEqual([CloudFileServiceProvider])
    expect(blueprint.stone.cloudFile).toEqual(cloudFileBlueprint.stone.cloudFile)
    expect(blueprint.stone.cloudFile.disks).toBeUndefined()
  })

  it('gives the application a working local disk', async () => {
    @CloudFile()
    class Application {}

    const container = Container.create()
    container.instance('blueprint', Config.create(getBlueprint(Application, { stone: {} }) as any))
    for (const Provider of (getBlueprint(Application) as any).stone.providers) {
      await new Provider(container).register()
    }

    const disk: any = container.make('cloudFile')
    expect(disk).toBeDefined()
    expect(container.make('cloudFileManager')).toBeDefined()
  })

  it('still takes a disk, and a bucket without a driver is the default disk', () => {
    @CloudFile({ driver: 'custom', name: 'mine' })
    class WithDriver {}

    @CloudFile({ root: '/tmp/x' } as any)
    class WithoutDriver {}

    const named: any = getBlueprint(WithDriver, { stone: {} })
    expect(named.stone.cloudFile.default).toBe('mine')
    expect(named.stone.cloudFile.disks).toEqual([expect.objectContaining({ name: 'mine', driver: 'custom' })])

    const bucket: any = getBlueprint(WithoutDriver, { stone: {} })
    expect(bucket.stone.cloudFile.default).toBe('local')
    expect(bucket.stone.cloudFile.disks).toEqual([{ name: 'local', driver: 'local', root: '/tmp/x' }])
  })
})

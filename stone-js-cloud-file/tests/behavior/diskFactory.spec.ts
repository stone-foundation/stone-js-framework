import { Config } from '@stone-js/config'
import { Container } from '@stone-js/service-container'
import { LocalFileSystem, type FileSystem, type StorageManager } from '@stone-js/filesystem'
import { CloudFileError } from '../../src/errors/CloudFileError'
import { CloudFileServiceProvider } from '../../src/CloudFileServiceProvider'

/** The real provider, the real container, the real manager: only the disks are the test's own. */
async function boot (config: Record<string, unknown>): Promise<Container> {
  const container = Container.create()
  container.instance('blueprint', Config.create({ stone: config } as any))
  await new CloudFileServiceProvider(container as any).register()
  return container
}

describe('stone.cloudFile', () => {
  it('is the key the disks are read from, and the old stone.filesystem key is not read any more', async () => {
    const container = await boot({
      filesystem: { default: 'media', disks: [{ name: 'media', driver: 'nope' }] },
      cloudFile: {}
    })

    // The old key named an unknown driver: if it were still read, this would have thrown above.
    expect(container.make<FileSystem>('cloudFile').name).toBe('local')
  })

  it('binds the manager as `cloudFileManager` and the default disk as `cloudFile`, and no other name', async () => {
    const container = await boot({ cloudFile: {} })

    expect(container.make<StorageManager>('cloudFileManager').disk()).toBe(container.make('cloudFile'))
    expect(container.has('storage')).toBe(false)
    expect(container.has('fileSystem')).toBe(false)
  })
})

describe('a disk the application builds itself', () => {
  it('is declared with a factory next to the others, and built on first use with its config and the container', async () => {
    const mine: FileSystem = LocalFileSystem.create({ root: '/tmp/stone-cloud-file-factory' })
    const factory = vi.fn((_config: unknown, _container: unknown) => mine)

    const container = await boot({ cloudFile: { default: 'mine', disks: [{ name: 'mine', bucket: 'b', factory }] } })

    // Lazy: nothing is built until the disk is asked for.
    expect(factory).not.toHaveBeenCalled()

    expect(container.make<FileSystem>('cloudFile')).toBe(mine)
    expect(factory).toHaveBeenCalledTimes(1)
    expect(factory.mock.calls[0][0]).toMatchObject({ name: 'mine', bucket: 'b' })
    expect(factory.mock.calls[0][1]).toBe(container)
  })

  it('wins over a driver name, so it needs no driver at all', async () => {
    const mine: FileSystem = LocalFileSystem.create()

    const container = await boot({ cloudFile: { disks: [{ name: 'a', driver: 's3', factory: () => mine }] } })

    expect(container.make<StorageManager>('cloudFileManager').disk('a')).toBe(mine)
  })

  it('reaches the application services through the container it is given', async () => {
    const mine: FileSystem = LocalFileSystem.create()
    const container = Container.create()
    container.instance('table', 'orders')
    container.instance('blueprint', Config.create({
      stone: { cloudFile: { default: 'db', disks: [{ name: 'db', factory: (_c: unknown, c: any) => { (mine as any).table = c.make('table'); return mine } }] } }
    } as any))
    await new CloudFileServiceProvider(container as any).register()

    expect((container.make<any>('cloudFile')).table).toBe('orders')
  })

  it('names the factory in the error when the driver is unknown and there is none', async () => {
    const error = await boot({ cloudFile: { disks: [{ name: 'x', driver: 'ftp' }] } }).catch((e: unknown) => e) as Error

    expect(error).toBeInstanceOf(CloudFileError)
    expect(error.message).toContain('"ftp"')
    expect(error.message).toContain('factory')
  })

  it('treats a disk with no driver as a local one', async () => {
    await expect(boot({ cloudFile: { disks: [{ name: 'local' }] } })).resolves.toBeDefined()
  })
})

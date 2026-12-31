import { StorageManager, type FileSystem } from '@stone-js/filesystem'
import { S3FileSystem } from './drivers/S3FileSystem'
import { CloudFileError } from './errors/CloudFileError'
import { GcsFileSystem } from './drivers/GcsFileSystem'
import { AzureBlobFileSystem } from './drivers/AzureBlobFileSystem'
import { IBlueprint, IContainer, IServiceProvider, Promiseable } from '@stone-js/core'
import { CloudFileConfig, DiskConfig, CloudFileDriverFactory } from './declarations'

/**
 * Built-in driver factories, keyed by driver name. `local` is provided by the StorageManager
 * itself. Each driver's cloud SDK is an optional peer dependency, imported lazily on first use.
 */
const DRIVERS: Record<string, CloudFileDriverFactory> = {
  s3: (config) => S3FileSystem.create(config as any),
  gcs: (config) => GcsFileSystem.create(config as any),
  azure: (config) => AzureBlobFileSystem.create(config as any)
}

/**
 * Wires cloud storage into the container.
 *
 * From `stone.cloudFile` it builds a {@link StorageManager} (the multi-disk manager of
 * `@stone-js/filesystem`), registers a lazy factory per configured disk (the driver, hence its SDK,
 * is only constructed on first access), and binds the manager as `cloudFileManager` and the default
 * disk as `cloudFile`, so a handler or service can inject either: `constructor ({ cloudFile })` or
 * `constructor ({ cloudFileManager })`.
 */
export class CloudFileServiceProvider implements IServiceProvider {
  /**
   * @param container - The service container.
   */
  constructor (private readonly container: IContainer) {}

  /**
   * Register the storage services.
   */
  register (): Promiseable<void> {
    const config = this.container.make<IBlueprint>('blueprint').get<CloudFileConfig>('stone.cloudFile', {})
    const storage = StorageManager.create(config.default ?? 'local')

    for (const disk of config.disks ?? []) {
      this.registerDisk(storage, disk)
    }

    this.container
      .instanceIf(StorageManager, storage)
      .alias(StorageManager, ['cloudFileManager'])
      // The default disk, injectable as `cloudFile` (built lazily on first resolution).
      .singletonIf('cloudFile', () => storage.disk())
  }

  /**
   * Register one disk's lazy factory on the manager.
   *
   * @param storage - The storage manager.
   * @param disk - The disk configuration.
   * @throws {CloudFileError} When the disk names an unknown driver and gives no `factory`.
   */
  private registerDisk (storage: StorageManager, disk: DiskConfig): void {
    // A disk the application builds itself, declared where the others are. The container is rebuilt
    // for every event, so a factory registered imperatively on the manager during one event is gone
    // for the next: it has to live in the configuration.
    if (typeof disk.factory === 'function') {
      storage.registerFactory(disk.name, () => disk.factory?.(disk, this.container) as FileSystem)
      return
    }

    const driver = disk.driver ?? 'local'

    // `local` is registered by the StorageManager out of the box.
    if (driver === 'local') { return }

    const factory = DRIVERS[driver]
    if (factory === undefined) {
      throw new CloudFileError(
        `Unknown cloud-file driver "${driver}" for disk "${disk.name}". Ships with "local", "s3", "gcs" ` +
        'and "azure". To use another store, declare the disk with a `factory` instead of a `driver`: ' +
        '`disks: [{ name: \'mine\', factory: () => myDisk }]`.'
      )
    }

    storage.registerFactory(disk.name, () => factory(disk, this.container))
  }
}

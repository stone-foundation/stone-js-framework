import { cloneValue } from '@stone-js/config'
import { DiskConfig } from '../declarations'
import { addBlueprint, classDecoratorLegacyWrapper, ClassType } from '@stone-js/core'
import { cloudFileBlueprint } from '../options/CloudFileBlueprint'

/**
 * Options for the `@CloudFile` decorator: a single disk's configuration. Every field is optional: the
 * `driver` defaults to `local`, the disk `@stone-js/filesystem` provides out of the box.
 */
export interface CloudFileOptions extends Partial<DiskConfig> {}

/**
 * Class decorator: enable cloud storage with a single disk, declaratively.
 *
 * `@CloudFile()` registers the {@link CloudFileServiceProvider} and nothing else: storage works with
 * its zero-configuration default (the `local` disk), exactly as registering `cloudFileBlueprint`
 * does. `@CloudFile({ driver: 's3', bucket, region })` also sets that disk as the default; without a
 * `driver` the disk is a `local` one. For multiple disks or richer setups, configure
 * `stone.filesystem` via `@Configuration()` (or the imperative `cloudFileBlueprint`) instead.
 *
 * @param options - The disk configuration, when the default local disk is not what you want.
 * @returns A class decorator.
 *
 * @example
 * ```typescript
 * import { CloudFile } from '@stone-js/cloud-file'
 *
 * @CloudFile({ driver: 's3', bucket: 'uploads', region: 'eu-west-3' })
 * @StoneApp({ name: 'app' })
 * export class Application {}
 * ```
 */
export const CloudFile = <T extends ClassType = ClassType>(options?: CloudFileOptions): ClassDecorator => {
  return classDecoratorLegacyWrapper<T>((target: T, context: ClassDecoratorContext<T>): undefined => {
    const blueprint = cloneValue(cloudFileBlueprint)

    if (options !== undefined) {
      const driver = options.driver ?? 'local'
      const name = options.name ?? String(driver)

      blueprint.stone.filesystem.default = name
      blueprint.stone.filesystem.disks = [{ ...options, driver, name }]
    }

    addBlueprint(target, context, blueprint)
  })
}

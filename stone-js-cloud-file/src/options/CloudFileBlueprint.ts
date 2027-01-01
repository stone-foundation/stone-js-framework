import { CloudFileConfig } from '../declarations'
import { AppConfig, StoneBlueprint } from '@stone-js/core'
import { CloudFileServiceProvider } from '../CloudFileServiceProvider'

/**
 * The `stone.cloudFile` configuration bucket.
 */
export interface CloudFileModuleConfig extends CloudFileConfig {}

/**
 * Application config augmented with the cloud-file bucket.
 */
export interface CloudFileAppConfig extends Partial<AppConfig> {
  cloudFile: CloudFileModuleConfig
}

/**
 * Blueprint for the cloud-file module.
 */
export interface CloudFileBlueprint extends StoneBlueprint {
  stone: CloudFileAppConfig
}

/**
 * Opt-in blueprint: import and register it to enable cloud storage.
 *
 * It contributes the {@link CloudFileServiceProvider}, which binds `cloudFileManager` (the multi-disk
 * manager) and `cloudFile` (the default disk) into the container. Configure disks under
 * `stone.cloudFile` (or use the `@CloudFile()` decorator for a single disk). `stone.providers` is
 * an array, so this merges with the rest of the app.
 */
export const cloudFileBlueprint: CloudFileBlueprint = {
  stone: {
    cloudFile: {},
    providers: [
      CloudFileServiceProvider
    ]
  }
}

import { existsSync } from 'node:fs'
import { RollupOptions } from 'rollup'
import { IBlueprint } from '@stone-js/core'
import { CliError } from '../errors/CliError'
import { RollupConfig } from '../options/BuilderConfig'
import { basePath, importModule } from '@stone-js/filesystem'

/**
 * Gets the Rollup configuration.
 *
 * @returns The Rollup configuration.
 */
export const getRollupConfig = async (
  blueprint: IBlueprint,
  command: 'build' | 'bundle' = 'build'
): Promise<RollupOptions> => {
  const filename = 'rollup.config'
  const config = blueprint.get<RollupConfig>('stone.builder.rollup', {} as any)
  let module: Record<'rollupBuildConfig' | 'rollupBundleConfig', RollupOptions> | undefined

  // The file is only imported when it exists, so a module that does not load is a broken override,
  // not an absent one: it is reported, naming the file, instead of quietly falling back to the
  // defaults it was written to replace.
  const file = [`${filename}.mjs`, `${filename}.js`].find((name) => existsSync(basePath(name)))

  if (file !== undefined) {
    try {
      module = await importModule(file)
    } catch (error) {
      throw new CliError(`Cannot load ${file}: ${error instanceof Error ? error.message : String(error)}`, { cause: error as Error })
    }
  }

  // Full override if the rollup config file exists.
  config.build = module?.rollupBuildConfig ?? config.build
  config.bundle = module?.rollupBundleConfig ?? config.bundle

  return config[command]
}

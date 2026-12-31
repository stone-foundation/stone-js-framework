import { BuilderConfig, builder } from './BuilderConfig'
import { ConsoleErrorHandler } from '../ConsoleErrorHandler'
import { CreateAppConfig, createApp } from './CreateAppConfig'
import { NODE_CONSOLE_PLATFORM } from '@stone-js/node-cli-adapter'
import { PrintBannerHook } from '../PrintBannerHook'
import { EnsureStoneProjectHook } from '../EnsureStoneProjectHook'
import { metaCLIBlueprintMiddleware } from '../middleware/BlueprintMiddleware'
import { AppConfig, IncomingEvent, OutgoingResponse, StoneBlueprint } from '@stone-js/core'

/**
 * App Config configuration for the Stone CLI application.
 */
export interface StoneCliAppConfig extends Partial<AppConfig<IncomingEvent, OutgoingResponse>> {
  /**
   * Stone application builder configuration.
   */
  builder: BuilderConfig

  /**
   * Create app configuration
   */
  createApp: CreateAppConfig
}

/**
 * Blueprint configuration for the Stone CLI application.
 */
export interface StoneCliBlueprint extends StoneBlueprint {
  stone: StoneCliAppConfig
}

/**
 * Default blueprint configuration for the Stone CLI.
 */
export const stoneCliBlueprint: StoneCliBlueprint = {
  stone: {
    builder,
    createApp,
    adapter: {
      platform: NODE_CONSOLE_PLATFORM
    },
    blueprint: {
      middleware: metaCLIBlueprintMiddleware
    },
    kernel: {
      errorHandlers: {
        // `default`, not `CliError`: an error that is not a CliError (a bundler's, a compiler's, a
        // defect) used to fall through to the adapter's handler, which prints it and sets an exit
        // code but leaves the process to end by itself. After a React build it never does.
        default: { module: ConsoleErrorHandler, isClass: true }
      }
    },
    lifecycleHooks: {
      // The banner (signature) runs first so every command shows it, even before the
      // not-a-Stone-project guard can reject.
      onExecutingEventHandler: [PrintBannerHook, EnsureStoneProjectHook]
    }
  }
}

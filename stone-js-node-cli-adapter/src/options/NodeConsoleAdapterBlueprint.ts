import { MetaCommandHandler } from '../declarations'
import { NODE_CONSOLE_PLATFORM } from '../constants'
import { nodeConsoleAdapterResolver } from '../resolvers'
import { NodeConsoleErrorHandler } from '../NodeConsoleErrorHandler'
import { CommandServiceProvider } from '../command/CommandServiceProvider'
import { MetaRawResponseMiddleware } from '../middleware/RawResponseMiddleware'
import { metaAdapterBlueprintMiddleware } from '../middleware/BlueprintMiddleware'
import { MetaIncomingEventMiddleware } from '../middleware/IncomingEventMiddleware'
import { AdapterConfig, AppConfig, defaultKernelResolver, StoneBlueprint } from '@stone-js/core'

/**
 * Configuration interface for the Node Console Adapter.
 *
 * Extends the `AdapterConfig` interface from the Stone.js framework and provides
 * customizable options specific to the Node Console platform. This includes
 * alias, resolver, middleware, hooks, and various adapter state flags.
 */
export interface NodeConsoleAdapterEntryConfig extends AdapterConfig {
  /**
   * The commands that the Node Console adapter will handle.
   */
  commands: MetaCommandHandler[]
}

/**
 * Represents the NodeConsole configuration options for the application.
 */
export interface NodeConsoleAdapterConfig extends Partial<AppConfig> {
  adapter?: Partial<NodeConsoleAdapterEntryConfig>
  adapters: NodeConsoleAdapterEntryConfig[]
}

/**
 * Blueprint interface for the Node Console Adapter.
 *
 * This interface extends `StoneBlueprint` and defines the structure of the
 * Node Console adapter blueprint used in the Stone.js framework. It includes
 * a `stone` object with an array of `NodeConsoleAdapterConfig` items.
 */
export interface NodeConsoleAdapterBlueprint extends StoneBlueprint {
  stone: Partial<NodeConsoleAdapterConfig>
}

/**
 * Default blueprint configuration for the Node Console Adapter.
 *
 * This blueprint defines the initial configuration for the Node Console adapter
 * within the Stone.js framework. It includes:
 * - An alias for the Node Console platform (`NODE_CONSOLE_PLATFORM`).
 * - A default resolver function (currently a placeholder).
 * - Middleware, hooks, and state flags (`current`, `default`, `preferred`).
 */
export const nodeConsoleAdapterBlueprint: NodeConsoleAdapterBlueprint = {
  stone: {
    blueprint: {
      middleware: metaAdapterBlueprintMiddleware
    },
    providers: [
      CommandServiceProvider
    ],
    adapters: [
      {
        commands: [],
        current: false,
        default: false,
        variant: 'console',
        platform: NODE_CONSOLE_PLATFORM,
        middleware: [
          MetaIncomingEventMiddleware,
          MetaRawResponseMiddleware
        ],
        resolver: nodeConsoleAdapterResolver,
        eventHandlerResolver: defaultKernelResolver,
        errorHandlers: {
          default: { module: NodeConsoleErrorHandler, isClass: true }
        }
      }
    ]
  }
}

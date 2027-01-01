import { NodeConsoleAdapterBlueprint } from '../../options/NodeConsoleAdapterBlueprint'

/**
 * Default blueprint configuration for the Node Console Adapter.
 *
 * This blueprint defines the initial configuration for the Node Console adapter
 * within the Stone.js framework. It includes:
 * - An alias for the Node Console platform (`NODE_CONSOLE_PLATFORM`).
 * - A default resolver function (currently a placeholder).
 * - Middleware, hooks, and state flags (`current`, `default`, `preferred`).
 */
export const nodeConsoleAdapterBlueprint: NodeConsoleAdapterBlueprint = { stone: { adapters: [] } }

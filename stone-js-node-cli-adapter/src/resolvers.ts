import { NodeConsoleAdapter } from './NodeConsoleAdapter'
import { IBlueprint, AdapterResolver } from '@stone-js/core'

/**
 * Adapter resolver for generic Node Console adapter.
 *
 * Creates and configures an `NodeConsoleAdapter` for handling generic events in Node Console.
 *
 * @param blueprint - The `IBlueprint` providing configuration and dependencies.
 * @returns An `NodeConsoleAdapter` instance.
 */
export const nodeConsoleAdapterResolver: AdapterResolver = (blueprint: IBlueprint) => {
  return NodeConsoleAdapter.create(blueprint)
}

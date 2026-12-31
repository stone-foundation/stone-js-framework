#!/usr/bin/env node

/**
 * Entry Point for the Stone.js CLI Application
 * 
 * This script serves as the main entry point for running a Stone.js application in a CLI environment.
 * It initializes the necessary configuration, resolves the current adapter, and executes the CLI application.
 * 
 * @see {@link https://stonejs.dev/docs Stone.js Documentation}
 */
import { stoneCliBlueprint, listenForShutdown } from '../dist/index.js'
import { stoneBlueprint, stoneApp } from '@stone-js/core'
import { MetaCommandRouterEventHandler, nodeConsoleAdapterBlueprint } from '@stone-js/node-cli-adapter'

try {
  // A signal ends the process with 128 + its number (130 for SIGINT, 143 for SIGTERM, 129 for SIGHUP): a
  // build that was interrupted did not finish, and a script waiting on it has to see that. A command that
  // keeps a server running takes this over and stops what it started first (see `ownShutdown`), so this
  // handler never exits underneath it.
  listenForShutdown()
  
  /**
   * Execute the CLI application.
   * 
   * Initializes the Stone.js application using the resolved blueprint and executes the CLI commands.
   */
  await stoneApp()
    .configure((blueprint) => {
      blueprint
        .set(stoneBlueprint)
        .set(nodeConsoleAdapterBlueprint)
        .set(stoneCliBlueprint)
        .set('stone.kernel.eventHandler', MetaCommandRouterEventHandler)
    })
    .run();
} catch (error) {
  console.error('Error running Stone commands:\n', error)
  process.exit(1)
}

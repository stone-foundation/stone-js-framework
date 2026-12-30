#!/usr/bin/env node

/**
 * Entry Point for the Stone.js CLI Application
 * 
 * This script serves as the main entry point for running a Stone.js application in a CLI environment.
 * It initializes the necessary configuration, resolves the current adapter, and executes the CLI application.
 * 
 * @see {@link https://stonejs.dev/docs Stone.js Documentation}
 */
import { stoneCliBlueprint } from '../dist/index.js'
import { stoneBlueprint, stoneApp } from '@stone-js/core'
import { MetaCommandRouterEventHandler, nodeConsoleAdapterBlueprint } from '@stone-js/node-cli-adapter'

/**
 * The mark `ProcessManager` puts on the handler that stops the process it supervises. The same
 * registry key, deliberately: this script runs before any command exists, and it is the only thing
 * the two have to agree on.
 */
const SHUTDOWN_OWNER = Symbol.for('@stone-js/cli.shutdownOwner')

/**
 * Leave on a signal, unless a command is shutting itself down.
 *
 * Listeners run in the order they were added, and this one is added first. Exiting here
 * unconditionally therefore ended the process before `stone dev`'s own handler could stop the
 * application it started: the parent was gone, the child was not, and its port stayed busy. A
 * command that supervises a process says so, and exits itself once that process is gone. A second
 * signal finds no such handler left (it ran once), so an impatient user still leaves at once.
 */
const exitOnSignal = (signal) => {
  process.on(signal, () => {
    if (process.listeners(signal).some((listener) => listener[SHUTDOWN_OWNER] === true)) { return }
    process.exit(0)
  })
}

try {
  // Handle exit signals gracefully
  exitOnSignal('SIGINT')
  exitOnSignal('SIGTERM')
  exitOnSignal('SIGHUP')
  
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

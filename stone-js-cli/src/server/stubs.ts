import { NODE_CONSOLE_PLATFORM } from '@stone-js/node-cli-adapter'

export const serverIndexFile = (printUrls: boolean | string = false): string => `
import { stoneApp } from '@stone-js/core'
import * as rawModules from './modules.mjs'

/**
 * Middleware to print the URLs of the server.
 */
const PrintUrlsMiddleware = (context, next) => {
  context.blueprint.setIf('stone.adapter.printUrls', ${String(printUrls)})
  return next(context)
}

const modules = Object.values(rawModules)
  // %concat%

/**
 * Build and run the Stone app.
 */
export const stone = await stoneApp({
  modules,
})
.configure((blueprint) => {
  blueprint.add('stone.blueprint.middleware', [{ module: PrintUrlsMiddleware }])
  // %blueprint%
})
.run()
`

export const consoleIndexFile = (platform: string = NODE_CONSOLE_PLATFORM): string => `
import { writeSync } from 'node:fs'
import { stoneApp } from '@stone-js/core'
import * as rawModules from './modules.mjs'

/**
 * Run the application's commands, or say plainly that it has none.
 *
 * This entry asks for the '${platform}' platform, but the kernel keeps an application's only adapter
 * (or its default one) when none matches, so an application that declares just an HTTP adapter was
 * started as an HTTP server here, and \`stone list\` or a mistyped command never returned. An
 * application without a console adapter defines no commands: answer as an empty console would.
 */
const RequireConsoleAdapterMiddleware = (context, next) => {
  const selected = context.blueprint.get('stone.adapter.platform')

  if (selected === '${platform}') { return next(context) }

  const runsOn = selected === undefined ? 'it declares no adapter at all' : 'it runs on the ' + selected + ' platform'
  const args = process.argv.slice(2)
  const asksForHelp = args.includes('--help')
  const reason = 'This application has no console adapter (' + runsOn + '), so it defines no commands.\\n' +
    'Add @NodeConsole() or nodeConsoleAdapterBlueprint from @stone-js/node-cli-adapter to run your handlers as commands.\\n'

  writeSync(asksForHelp ? 1 : 2, asksForHelp ? reason : 'Cannot run "' + args.join(' ') + '". ' + reason)
  process.exit(asksForHelp ? 0 : 1)
}

const modules = Object.values(rawModules)
  // %concat%

/**
 * Build and run the Stone app.
 */
await stoneApp({
  modules,
})
.configure((blueprint) => {
  blueprint.set('stone.adapter.platform', '${platform}')
  blueprint.add('stone.blueprint.middleware', [{ module: RequireConsoleAdapterMiddleware, priority: 0.2 }])
  // %blueprint%
})
.run()
`

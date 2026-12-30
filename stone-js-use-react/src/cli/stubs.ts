import { NODE_CONSOLE_PLATFORM } from '@stone-js/node-cli-adapter'

/**
 * What the generated entry points glob for: modules, not everything under `app/`.
 *
 * An entry eagerly imports what it globs and spreads each module's exports into
 * `stoneApp({ modules })`, so a data file swept in here is both dead weight in the entry chunk and
 * junk in the module list. The previous catch-all pattern took images, stylesheets and JSON with it, and
 * i18n catalogues above all: they live at the conventional `app/i18n`, they are meant to load one
 * locale at a time, and a static import always wins over a dynamic one. A French reader downloaded
 * every English catalogue, and the only sign was a wall of Rollup warnings inside a build log.
 *
 * `EAGER` is used when pages are bundled with everything else; `LAZY` is the narrower set for when
 * pages come through their own module and must not be pulled in twice.
 */
export const APP_MODULES_GLOB_EAGER: string = 'app/**/*.{ts,tsx,js,jsx,mjs}'

/** The same, for a build whose pages are loaded separately. */
export const APP_MODULES_GLOB_LAZY: string = 'app/**/*.{ts,js,mjs}'

/**
 * The React client template.
 * This template is used to create the client entry point for a React application.
 * Note: This file is embedded in the index.html file.
 */
export const reactClientEntryPointTemplate = (
  path = `./${APP_MODULES_GLOB_EAGER}`
): string => `
import { stoneApp } from '@stone-js/core'

/**
 * Import application modules.
 */
// @ts-ignore
const rawModules = import.meta.glob('${path}', { eager: true })
const modules = Object
  .values(rawModules)
  // @ts-ignore
  .flatMap(Object.values)
  // %concat%

/**
 * Create and run the Stone app.
 * Note: no top-level await here. TLA requires ES2022 (Safari 16.4+) and
 * esbuild cannot lower it. Nothing awaits this entry point in a browser anyway.
 */
export const stone = stoneApp({ modules }).run().catch((error) => {
  console.error('[Stone.js] Failed to start the application.', error)
})
`

/**
 * The React server template.
 * This template is used to create the server entry point for a React application.
 * Note: This file is used to create th SSR server to run the application.
 */
export const reactServerEntryPointTemplate = (
  path = './app/**/*',
  printUrls: boolean | string = true
): string => `
import { stoneApp } from '@stone-js/core'

/**
 * Import application modules.
 */
// @ts-ignore
const rawModules = import.meta.glob('${path}', { eager: true })
const modules = Object
  .values(rawModules)
  // @ts-ignore
  .flatMap(Object.values)
  // %concat%

/**
 * Create and run the Stone app.
 */
export const stone = await stoneApp({
  modules
})
.configure({
  afterConfigure (blueprint) {
    blueprint.setIf('stone.adapter.printUrls', ${String(printUrls)})
    // %blueprint%
  }
})
.run()
`

/**
 * The React console template.
 * This template is used to create the console entry point for a React application.
 * Note: This file is used to create the console server to run the application.
 */
export const reactConsoleEntryPointTemplate = (
  path = './app/**/*',
  platform: string = NODE_CONSOLE_PLATFORM
): string => `
import { writeSync } from 'node:fs'
import { stoneApp } from '@stone-js/core'

/**
 * Run the application's commands, or say plainly that it has none.
 *
 * This entry asks for the '${platform}' platform, but the kernel keeps an application's default adapter
 * when none matches, so an application that declares only a browser and an HTTP adapter was started as
 * an HTTP server here, and \`stone list\` or a mistyped command never returned. An application without a
 * console adapter defines no commands: answer as an empty console would.
 */
// @ts-ignore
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

/**
 * Import application modules.
 */
// @ts-expect-error
const rawModules = import.meta.glob('${path}', { eager: true })
const modules = Object
  .values(rawModules)
  // @ts-ignore
  .flatMap(Object.values)
  // %concat%

/**
 * Create and run the Stone app.
 */
export const stone = await stoneApp({
  modules
})
.configure((blueprint) => {
  blueprint.set('stone.adapter.platform', '${platform}')
  blueprint.add('stone.blueprint.middleware', [{ module: RequireConsoleAdapterMiddleware, priority: 0.2 }])
  // %blueprint%
})
.run()
`

/**
 * The React template.
 * This template is used to create the entry point for a React application.
 */
export const reactHtmlEntryPointTemplate = (
  mainScript = '<script type="module" src="/.stone/index.mjs"></script>',
  mainCSS = '<link rel="stylesheet" href="/assets/css/index.css" />'
): string => `
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Stone.js + React</title>
    ${mainCSS}
    <!--env-js-->
    <!--app-head-->
  </head>
  <body>
    <div id="root"><!--app-html--></div>
    ${mainScript}
  </body>
</html>
`

/**
 * The Vite server template.
 * This template is used to create the server entry point for a Vite application.
 *
 * The import is `@stone-js/use-react/cli`, not `@stone-js/cli`. Both runners moved here when this
 * package took over the React build, and the template kept naming the package it had left: every
 * `stone dev` of a React application died on
 * `SyntaxError: The requested module '@stone-js/cli' does not provide an export named 'runDevServer'`
 * before a single line of the application ran. Nothing caught it, because no test starts a dev
 * server and the generated file is only ever executed by one.
 */
export const viteDevServerTemplate = (serverName: string = 'runDevServer'): string => `
import { ${serverName} } from '@stone-js/use-react/cli'

const server = await ${serverName}()

const shutdown = async (signal) => {
  await server.close()
  process.exit(0)
}

process.on("SIGINT", shutdown)
process.on("SIGTERM", shutdown)
`

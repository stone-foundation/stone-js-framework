import {
  viteDevServerTemplate,
  reactHtmlEntryPointTemplate,
  reactConsoleEntryPointTemplate,
  reactServerEntryPointTemplate,
  APP_MODULES_GLOB_EAGER,
  reactClientEntryPointTemplate
} from './stubs'
import { applyPluginInjections, ConsoleContext, generatePublicEnvironmentsFile, isSSR, isTypescriptApp, setCache } from '@stone-js/cli'
import { injectEnvScript, stylesheetLink } from './ReactBuildMiddleware'
import { SSR_DEV_PRINT_URLS_ENV } from './ssr-dev'
import fsExtra from 'fs-extra'
import { relative } from 'node:path'
import { build, mergeConfig } from 'vite'
import { IBlueprint } from '@stone-js/core'
import { getViteConfig } from './react-utils'
import { MetaPipe, NextPipe } from '@stone-js/pipeline'
import { basePath, buildPath } from '@stone-js/filesystem'

const { outputFileSync, existsSync, readFileSync, removeSync } = fsExtra

/**
 * Generates an index file for all modules in the application.
 * This index file is used for SSR and in development mode.
 * Note: This entry point will be embedded in the index.html file.
 *
 * @param context The console context.
 * @param next The next pipe function.
 * @returns The updated blueprint object.
 */
export const GenerateEntryPointFileMiddleware = async (
  context: ConsoleContext,
  next: NextPipe<ConsoleContext, IBlueprint>
): Promise<IBlueprint> => {
  const pattern = relative(
    buildPath(),
    basePath(context.blueprint.get('stone.builder.input.all', APP_MODULES_GLOB_EAGER))
  )

  const isTypescript = isTypescriptApp(context.blueprint, context.event)

  const filename = isTypescript ? 'index.ts' : 'index.mjs'
  const userFilename = isTypescript ? 'client.ts' : 'client.mjs'

  let content = existsSync(basePath(userFilename))
    ? readFileSync(basePath(userFilename), 'utf-8')
    : reactClientEntryPointTemplate(pattern)

  content = applyPluginInjections(content, context.blueprint, buildPath()).replace('%pattern%', pattern)

  outputFileSync(buildPath(filename), content, 'utf-8')

  return await next(context)
}

/**
 * Generates an index HTML file for the application.
 *
 * @param context The console context.
 * @param next The next pipe function.
 * @returns The updated blueprint object.
 */
export const GenerateDevHtmlTemplateFileMiddleware = async (
  context: ConsoleContext,
  next: NextPipe<ConsoleContext, IBlueprint>
): Promise<IBlueprint> => {
  const jsEntryPoint = isTypescriptApp(context.blueprint, context.event) ? 'index.ts' : 'index.mjs'

  // From the root, not relative: the same document is served at any path of a server-rendered
  // application (`/tasks/12`), and a relative script would be looked for under `/tasks/`.
  const mainjs = `<script type="module" src="/${jsEntryPoint}"></script>`
  const mainCSS = stylesheetLink(context.blueprint)

  let content = existsSync(basePath('index.html'))
    ? readFileSync(basePath('index.html'), 'utf-8')
    : reactHtmlEntryPointTemplate(mainjs, mainCSS)

  content = content
    .replace('<!--main-js-->', mainjs)
    .replace('<!--main-css-->', mainCSS)

  outputFileSync(buildPath('index.html'), content, 'utf-8')

  return await next(context)
}

/**
 * Generates a development server for the application.
 *
 * @param context The console context.
 * @param next The next pipe function.
 * @returns The updated blueprint object.
 */
export const GenerateDevServerMiddleware = async (
  context: ConsoleContext,
  next: NextPipe<ConsoleContext, IBlueprint>
): Promise<IBlueprint> => {
  outputFileSync(
    buildPath('server.mjs'),
    viteDevServerTemplate(isSSR(context.blueprint, context.event) ? 'runSsrDevServer' : 'runDevServer'),
    'utf-8'
  )
  return await next(context)
}

/**
 * Generates the server entry the development server loads, when the application has a server side.
 *
 * It is the entry `stone build` generates for a server-rendered application, read from the same
 * places (the project's own `server.ts` or `server.mjs` when there is one, the plugins' modules and
 * statements), with two differences that belong to a session and not to a deployment. The HTML
 * template comes from the development server (it carries Vite's client and its refresh runtime),
 * and the static files are the project's `public/` folder, not the working directory: the
 * development server answers for the rest.
 *
 * An application that is client-only (`--rendering csr`, or a configuration that says so) has no
 * server side to start, and keeps the client-only development server.
 *
 * @param context The console context.
 * @param next The next pipe function.
 * @returns The updated blueprint object.
 */
export const GenerateSsrDevEntryFileMiddleware = async (
  context: ConsoleContext,
  next: NextPipe<ConsoleContext, IBlueprint>
): Promise<IBlueprint> => {
  if (!isSSR(context.blueprint, context.event)) { return await next(context) }

  const pattern = relative(
    buildPath(),
    basePath(context.blueprint.get('stone.builder.input.all', APP_MODULES_GLOB_EAGER))
  )
  const isTypescript = isTypescriptApp(context.blueprint, context.event)
  const userFilename = isTypescript ? 'server.ts' : 'server.mjs'
  const printUrls = `process.env.${SSR_DEV_PRINT_URLS_ENV} !== 'false'`

  let content = existsSync(basePath(userFilename))
    ? readFileSync(basePath(userFilename), 'utf-8')
    : reactServerEntryPointTemplate(pattern, printUrls)

  content = applyPluginInjections(content, context.blueprint, buildPath())
    .replace('%pattern%', pattern)
    .replace("'%printUrls%'", printUrls)

  content = `import { indexHtmlTemplate } from './template.dev.mjs';\n ${content}`.replace(
    '// %blueprint%',
    "blueprint.setIf('stone.useReact.htmlTemplateContent', indexHtmlTemplate);\n    " +
    `blueprint.setIf('stone.http.files.rootDir', ${JSON.stringify(basePath(context.blueprint.get('stone.builder.public', 'public')))});`
  )

  // One entry at a time: the runner takes whichever exists, so a stale one from the other language
  // must not be the one it finds.
  removeSync(buildPath(isTypescript ? 'server.dev.mjs' : 'server.dev.ts'))
  outputFileSync(buildPath(isTypescript ? 'server.dev.ts' : 'server.dev.mjs'), content, 'utf-8')

  return await next(context)
}

/**
 * Generates the public environment files.
 *
 * @param context The console context.
 * @param next The next pipe function.
 * @returns The updated blueprint object.
 */
export const GeneratePublicEnvFileDevMiddleware = async (
  context: ConsoleContext,
  next: NextPipe<ConsoleContext, IBlueprint>
): Promise<IBlueprint> => {
  const content = readFileSync(buildPath('index.html'), 'utf-8')
  // Where the build puts the script (`dist/env/environments.js`) and the address it names in the page
  // (`/env/environments.js`). The development server serves `.stone/` as its root, so the same folder
  // and the same address make the page that works built work here: a page that names the script
  // itself (a `head()` that adds it, a hand-written template) names the build's address, and the
  // copy that used to sit at `.stone/environments.js` answered that address with a 500.
  const hasEnvFile = generatePublicEnvironmentsFile(
    context.blueprint,
    buildPath('env')
  )

  outputFileSync(
    buildPath('index.html'),
    // The same injection the build does, through the same function: three places wrote this by hand
    // and one of them was wrong for the life of a release.
    // From the root, not relative: the same document is now served at any path (a server-rendered
    // `/tasks/12`), and a relative script would be looked for under `/tasks/`.
    injectEnvScript(content, hasEnvFile ? '/env/environments.js' : undefined),
    'utf-8'
  )

  return await next(context)
}

/**
 * Generates console index file for all modules in the application.
 *
 * @param context The console context.
 * @param next The next pipe function.
 * @returns The updated blueprint object.
 */
export const GenerateReactConsoleFileMiddleware = async (
  context: ConsoleContext,
  next: NextPipe<ConsoleContext, IBlueprint>
): Promise<IBlueprint> => {
  const pattern = relative(
    buildPath(),
    basePath(context.blueprint.get('stone.builder.input.all', APP_MODULES_GLOB_EAGER))
  )

  const isTypescript = isTypescriptApp(context.blueprint, context.event)
  const userFilename = isTypescript ? 'console.ts' : 'console.mjs'
  const filename = isTypescript ? 'index.console.ts' : 'index.console.mjs'

  let content = existsSync(basePath(userFilename))
    ? readFileSync(basePath(userFilename), 'utf-8')
    : reactConsoleEntryPointTemplate(pattern)

  content = applyPluginInjections(content, context.blueprint, buildPath()).replace('%pattern%', pattern)

  outputFileSync(buildPath(filename), content, 'utf-8')

  outputFileSync(
    buildPath('template.mjs'),
    'export const template = ""',
    'utf-8'
  )

  return await next(context)
}

/**
 * Builds the console application using Vite.
 *
 * @param context The console context.
 * @param next The next pipe function.
 * @returns The updated blueprint object.
 */
export const BuildConsoleAppMiddleware = async (
  context: ConsoleContext,
  next: NextPipe<ConsoleContext, IBlueprint>
): Promise<IBlueprint> => {
  const userConfig = await getViteConfig('build', 'production')
  const pattern = context.blueprint.get('stone.builder.input.all', APP_MODULES_GLOB_EAGER)
  const filename = isTypescriptApp(context.blueprint, context.event) ? 'index.console.ts' : 'index.console.mjs'
  const customInput = {
    build: {
      target: 'node20', // Override the browser target: SSR bundle runs on Node, TLA allowed.
      ssr: buildPath(filename),
      emptyOutDir: false,
      outDir: buildPath(),
      rollupOptions: {
        output: {
          entryFileNames: 'console.mjs',
          chunkFileNames: 'console-[name].mjs'
        }
      }
    }
  }
  const viteConfig = mergeConfig(userConfig, customInput)

  await build(viteConfig)

  setCache(pattern)

  return await next(context)
}

/**
 * Middleware for building React applications.
 */
export const ReactDevMiddleware: Array<MetaPipe<ConsoleContext, IBlueprint>> = [
  { module: GenerateEntryPointFileMiddleware, priority: 0 },
  { module: GenerateDevHtmlTemplateFileMiddleware, priority: 1 },
  { module: GeneratePublicEnvFileDevMiddleware, priority: 2 },
  { module: GenerateSsrDevEntryFileMiddleware, priority: 3 },
  { module: GenerateDevServerMiddleware, priority: 4 }
]

/**
 * Middleware for building server applications.
 */
export const ReactConsoleMiddleware: Array<MetaPipe<ConsoleContext, IBlueprint>> = [
  { module: GenerateReactConsoleFileMiddleware, priority: 0 },
  { module: BuildConsoleAppMiddleware, priority: 2 }
]

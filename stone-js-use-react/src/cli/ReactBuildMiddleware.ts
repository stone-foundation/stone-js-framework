import { glob } from 'glob'
import fsExtra from 'fs-extra'
import { runSsg, collectStaticTargets, RouteDefinitionLike, SsgParams, SkippedTargets } from './ssg'
import { CliError, ConsoleContext, generatePublicEnvironmentsFile, isDeclarative, isLazyViews, isTypescriptApp, checkAppLevelDecoratorsInTsx, applyPluginInjections, RunStonePluginsBundleMiddleware } from '@stone-js/cli'
import { relative } from 'node:path'
import { existsSync } from 'node:fs'
import { build, mergeConfig } from 'vite'
import { spawn, ChildProcess } from 'node:child_process'
import { PageRouteDefinition } from '@stone-js/router'
import { MetaPipe, NextPipe } from '@stone-js/pipeline'
import { removeImportsVitePlugin } from './RemoveImportsVitePlugin'
import { basePath, buildPath, distPath } from '@stone-js/filesystem'
import { isNotEmpty, IBlueprint, ClassType, isStoneBlueprint } from '@stone-js/core'
import { generateDeclarativeLazyPages, generateImperativeLazyPages, getViteConfig } from './react-utils'
import { APP_MODULES_GLOB_EAGER, APP_MODULES_GLOB_LAZY, reactHtmlEntryPointTemplate, reactClientEntryPointTemplate, reactServerEntryPointTemplate } from './stubs'
import { MetaAdapterErrorPage, MetaErrorPage, MetaPageLayout, ReactIncomingEvent, UseReactBlueprint } from '@stone-js/use-react-core'

const { outputFileSync, moveSync, removeSync, readFileSync } = fsExtra

/**
 * Write the index that imports every view of the application, for the build that reads them.
 *
 * @param context The console context.
 */
function writeViewsIndex (context: ConsoleContext): void {
  let imports = ''
  let exportsMap = ''
  const path = buildPath('tmp/viewsIndex.mjs')
  const files = glob.sync(basePath(context.blueprint.get(
    'stone.builder.input.views', 'app/**/*.{tsx,jsx,mjsx}'
  )))

  files.forEach((filePath, index) => {
    const relFilePath = relative(buildPath('tmp'), filePath)
    const importName = `View${index}`
    imports += `import * as ${importName} from '${relFilePath}';\n`
    exportsMap += `  '${relFilePath}': ${importName},\n`
  })

  const value = `
    ${imports}
    export const views = {
      ${exportsMap}
    };
  `

  outputFileSync(path, value, 'utf-8')
}

/**
 * Build the views index with Vite, so Node can load the views the way the build reads them.
 */
async function buildViews (): Promise<void> {
  const userConfig = await getViteConfig('build', 'production')

  const viteConfig = mergeConfig(userConfig, {
    build: {
      minify: false,
      target: 'esnext',
      sourcemap: false,
      lib: {
        formats: ['es'],
        entry: buildPath('tmp/viewsIndex.mjs')
      },
      rollupOptions: {
        output: {
          format: 'es',
          dir: buildPath('/tmp'),
          entryFileNames: '[name].mjs'
        }
      },
      emptyOutDir: false
    }
  })

  await build(viteConfig)
}

/**
 * What the views declare, read from the views index the build produced.
 */
interface ScannedViews {
  definitions: PageRouteDefinition[]
  layouts: Record<string, MetaPageLayout>
  errorPages: Record<string, MetaErrorPage<ReactIncomingEvent>>
  adapterErrorPages: Record<string, MetaAdapterErrorPage<unknown, unknown, unknown>>
}

/**
 * Load the built views and read what they declare: pages (as route definitions), layouts and error pages.
 *
 * @param context The console context.
 * @returns The page route definitions, the layouts and the error pages.
 */
async function scanViews (context: ConsoleContext): Promise<ScannedViews> {
  const definitions: PageRouteDefinition[] = []
  const layouts: Record<string, MetaPageLayout> = {}
  const errorPages: Record<string, MetaErrorPage<ReactIncomingEvent>> = {}
  const adapterErrorPages: Record<string, MetaAdapterErrorPage<unknown, unknown, unknown>> = {}

  const { views } = await import(buildPath('tmp/viewsIndex.mjs'))

  // One verdict for the whole project: it depends on the application and not on the view or the export,
  // and the CLI reads and parses the files of the application to give it. It is asked the first time
  // there is a view to read, so a project without any is never parsed.
  let declarative: boolean | undefined
  const isDeclarativeProject = (): boolean => {
    declarative ??= isDeclarative(context.blueprint, context.event)
    return declarative
  }

  for (const [path, view] of Object.entries<Record<string, ClassType>>(views)) {
    for (const [key, module] of Object.entries(view)) {
      let result = {}
      type resultType = ReturnType<typeof generateDeclarativeLazyPages | typeof generateImperativeLazyPages>

      if (isDeclarativeProject()) {
        result = generateDeclarativeLazyPages(module, path, key)
      } else if (isStoneBlueprint<UseReactBlueprint>(module)) {
        result = generateImperativeLazyPages(module, path, key)
      }

      if (isNotEmpty<resultType>(result)) {
        definitions.push(...result.definitions)
        Object.assign(layouts, result.layouts)
        Object.assign(errorPages, result.errorPages)
        Object.assign(adapterErrorPages, result.adapterErrorPages)
      }
    }
  }

  return { definitions, layouts, errorPages, adapterErrorPages }
}

/**
 * Lazy: Generates an index file for all views in the application.
 *
 * @param context The console context.
 * @param next The next pipe function.
 * @returns The updated blueprint object.
 */
export const GenerateViewsIndexMiddleware = async (
  context: ConsoleContext,
  next: NextPipe<ConsoleContext, IBlueprint>
): Promise<IBlueprint> => {
  if (!isLazyViews(context.blueprint, context.event)) {
    return await next(context)
  }

  context.commandOutput.info('Generating lazy pages...')

  writeViewsIndex(context)

  return await next(context)
}

/**
 * Lazy: Builds the views using Vite.
 *
 * @param context The console context.
 * @param next The next pipe function.
 * @returns The updated blueprint object.
*/
export const BuildViewsMiddleware = async (
  context: ConsoleContext,
  next: NextPipe<ConsoleContext, IBlueprint>
): Promise<IBlueprint> => {
  if (!isLazyViews(context.blueprint, context.event)) {
    return await next(context)
  }

  await buildViews()

  return await next(context)
}

/**
 * Lazy: Generates a lazy pages file.
 *
 * @param context The console context.
 * @param next The next pipe function.
 * @returns The updated blueprint object.
 */
export const GenerateLazyPageMiddleware = async (
  context: ConsoleContext,
  next: NextPipe<ConsoleContext, IBlueprint>
): Promise<IBlueprint> => {
  if (!isLazyViews(context.blueprint, context.event)) {
    return await next(context)
  }

  const { definitions, layouts, errorPages, adapterErrorPages } = await scanViews(context)
  const viewsPattern = relative(
    buildPath('tmp'),
    basePath(context.blueprint.get('stone.builder.input.views', 'app/**/*.{tsx,jsx,mjsx}'))
  )

  const dynamicBlueprint = {
    stone: {
      router: {
        definitions
      },
      useReact: {
        // The runtime reads each layout at `stone.useReact.layouts.<name>`
        // (SetReactPageLayoutMiddleware / buildLayoutComponent), mirroring the
        // errorPages/adapterErrorPages maps. Writing the record here registers
        // lazily code-split layouts client-side exactly like eager ones.
        layouts,
        errorPages,
        adapterErrorPages
      }
    }
  }
  // Expose the scanned page routes so the SSG step can derive its pre-render set
  // from them (zero-config): the same definitions that drive lazy loading also
  // decide what gets pre-rendered, so the user never restates the route list.
  context.blueprint.set('stone.builder.ssg.definitions', definitions)

  const replacePattern = /"(\(\) => modules\[[^)]+\]\(\)\.then\(v => v\.[^)]+\))"/g
  const pagesContent = `
  // @ts-ignore
  const modules = import.meta.glob('${viewsPattern}')
  export const dynamicBlueprint = ${JSON.stringify(dynamicBlueprint, null, 2).replace(replacePattern, '$1')};
  `

  outputFileSync(
    buildPath(isTypescriptApp(context.blueprint, context.event) ? 'tmp/pages.ts' : 'tmp/pages.mjs'),
    pagesContent,
    'utf-8'
  )

  return await next(context)
}

/**
 * Eager views: reads the pages the application declares, so a static site can pre-render them.
 *
 * Only the lazy build reads the views (it needs them to split the bundle), and the pre-render set
 * is derived from what it read. An application with eager views (`--lazy false`, or one that
 * declares itself in a `.tsx` file) got no set at all, and a site of any size pre-rendered its home
 * page and nothing else. The views are read the same way here, but only for their routes: nothing is
 * generated, and the client file stays what an eager build makes of it.
 *
 * A project whose views cannot be loaded by the build (a module that reaches for `window` when it is
 * imported) is told so and keeps the routes it names in `stone.builder.ssg.routes`, as it always has.
 *
 * @param context The console context.
 * @param next The next pipe function.
 * @returns The updated blueprint object.
 */
const DeriveStaticRoutesMiddleware = async (
  context: ConsoleContext,
  next: NextPipe<ConsoleContext, IBlueprint>
): Promise<IBlueprint> => {
  // The lazy build reads the views itself, a step later in this same pipeline.
  if (isLazyViews(context.blueprint, context.event)) {
    return await next(context)
  }

  try {
    writeViewsIndex(context)
    await buildViews()
    const { definitions } = await scanViews(context)

    context.blueprint.set('stone.builder.ssg.definitions', definitions)
  } catch (error) {
    context.commandOutput.warn(
      'SSG could not read the pages of the application to find its routes, so only `/` and the ' +
      `routes named in \`stone.builder.ssg.routes\` are pre-rendered. Cause: ${error instanceof Error ? error.message : String(error)}`
    )
  }

  return await next(context)
}

/**
 * Generates the client file for the application.
 *
 * @param context The console context.
 * @param next The next pipe function.
 * @returns The updated blueprint object.
 */
export const GenerateClientFileMiddleware = async (
  context: ConsoleContext,
  next: NextPipe<ConsoleContext, IBlueprint>
): Promise<IBlueprint> => {
  const isLazy = isLazyViews(context.blueprint, context.event)

  if (isLazy) {
    const offendingFiles = checkAppLevelDecoratorsInTsx(context.blueprint)
    if (offendingFiles.length > 0) {
      const fileList = offendingFiles.map(f => `  ${relative(basePath(), f)}`).join('\n')
      throw new CliError(
        'App-level configuration must live in a .ts file, not a .tsx file.\n' +
        'Lazy views are on (detected from router usage). The following .tsx file(s) contain ' +
        'app-level decorators (e.g. @StoneApp, @Browser, @UseReact):\n' +
        `${fileList}\n` +
        'Move the app-level configuration to a .ts file so it is eagerly loaded.\n' +
        'You can also set lazy: false in your configuration to disable lazy views entirely.'
      )
    }
  }

  const basePattern = basePath(!isLazy
    ? context.blueprint.get('stone.builder.input.all', APP_MODULES_GLOB_EAGER)
    : context.blueprint.get('stone.builder.input.app', APP_MODULES_GLOB_LAZY))
  const pattern = relative(buildPath('tmp'), basePattern)

  const isTypescript = isTypescriptApp(context.blueprint, context.event)
  const userFilename = isTypescript ? 'client.ts' : 'client.mjs'
  const filename = isTypescript ? 'tmp/index.ts' : 'tmp/index.mjs'

  let content = existsSync(basePath(userFilename))
    ? readFileSync(basePath(userFilename), 'utf-8')
    : reactClientEntryPointTemplate(pattern)

  // Weave in plugin-contributed modules before the lazy pages consume the concat marker.
  content = applyPluginInjections(content, context.blueprint)

  // Add the lazy pages to the client file.
  const pagesExt = isTypescript ? '' : '.mjs'
  content = !isLazy
    ? content.replace('%pattern%', pattern)
    : `import * as pages from './pages${pagesExt}';\n`
      .concat(content)
      .replace('%pattern%', pattern)
      .replace('// %concat%', '.concat(Object.values(pages))')

  outputFileSync(buildPath(filename), content, 'utf-8')

  return await next(context)
}

/**
 * Put the public environment script where the marker says, or take the marker out.
 *
 * Written once because it is now needed in three places, and because the one place that did not do
 * it is the whole defect: an SSR document served `<!--env-js-->` verbatim to every visitor while the
 * built `index.html` next to it carried the script. `window.process.env` was therefore empty in a
 * server-rendered page, and nothing said so.
 *
 * @param html - The document to inject into.
 * @param src - Where the generated script lives, or nothing when there is no public environment.
 * @returns The document.
 */
export function injectEnvScript (html: string, src?: string): string {
  return html.replace('<!--env-js-->', src === undefined ? '' : `<script src="${src}"></script>`)
}

/**
 * What the server build writes, as patterns relative to the folder it writes to: the entry, the
 * chunks it loads, and their source maps. The names are the ones `BuildReactServerAppMiddleware`
 * gives them.
 */
const SERVER_BUNDLE_PATTERNS: readonly string[] = ['server.mjs*', 'assets/server-*.mjs*']

/**
 * The link to the application's entry stylesheet, or nothing when the application has none.
 *
 * The template used to link `stone.builder.input.mainCSS` unconditionally, as an absolute path on the
 * disk of whoever ran the build. Vite rewrites that to the hashed asset when the file exists, and
 * leaves it exactly as written when it does not: an application without `assets/css/index.css`
 * (the conventional place, not a required one) shipped a `<link href="/Users/…/index.css">` in its
 * `index.html` and in the server's template, which no browser can load and which names the
 * developer's directories. The entry stylesheet is optional; a link to nothing is not.
 *
 * @param blueprint - The blueprint.
 * @returns The `<link>` tag, or an empty string.
 */
export function stylesheetLink (blueprint: IBlueprint): string {
  const path = basePath(blueprint.get('stone.builder.input.mainCSS', '/assets/css/index.css'))

  return existsSync(path) ? `<link rel="stylesheet" href="${path}" />` : ''
}

/**
 * Generates a server file for all modules in the application.
 *
 * @param context The console context.
 * @param next The next pipe function.
 * @returns The updated blueprint object.
 */
export const GenerateReactServerFileMiddleware = async (
  context: ConsoleContext,
  next: NextPipe<ConsoleContext, IBlueprint>
): Promise<IBlueprint> => {
  const pattern = relative(
    buildPath('tmp'),
    basePath(context.blueprint.get('stone.builder.input.all', APP_MODULES_GLOB_EAGER))
  )
  const printUrls = context.blueprint.get('stone.builder.server.printUrls', true)

  const isTypescript = isTypescriptApp(context.blueprint, context.event)
  const userFilename = isTypescript ? 'server.ts' : 'server.mjs'
  const filename = isTypescript ? 'tmp/server.ts' : 'tmp/server.mjs'

  let content = existsSync(basePath(userFilename))
    ? readFileSync(basePath(userFilename), 'utf-8')
    : reactServerEntryPointTemplate(pattern, printUrls)

  // Weave in plugin-contributed modules and blueprint statements before the html-template
  // injection consumes the blueprint marker.
  content = applyPluginInjections(content, context.blueprint)

  content = content
    .replace('%pattern%', pattern)
    .replace("'%printUrls%'", String(printUrls))

  // The template is frozen into the server bundle here, so the environment script has to be in it
  // BEFORE that happens. `GeneratePublicEnvFileMiddleware` runs three steps later and rewrites
  // `dist/index.html`, which the client loads and the server never reads again: the server carried
  // the raw marker for the life of the build.
  const hasEnvFile = generatePublicEnvironmentsFile(context.blueprint, distPath('env'))

  // The document is DATA, so it is written as a string literal and not pasted between two backticks:
  // as a template literal it was code. A backtick or a backslash in the page (a code sample, a
  // Windows path in a help text) made `template.mjs` a syntax error and the built server died at
  // start, and a `${...}` in it was evaluated, in silence, and served as its result.
  // `JSON.stringify` escapes all of them, and a JSON string is a JavaScript string.
  outputFileSync(
    buildPath('tmp/template.mjs'),
    `export const indexHtmlTemplate = ${JSON.stringify(injectEnvScript(
      readFileSync(distPath('.stone/tmp/index.html'), 'utf-8'),
      hasEnvFile ? '/env/environments.js' : undefined
    ))};`,
    'utf-8'
  )

  // Each pattern is written as a call of the entry's own `join`, so it is resolved at start.
  const ignoredBundleFiles = SERVER_BUNDLE_PATTERNS.map((pattern) => `__stoneJoin(__stoneHere, '${pattern}')`).join(', ')

  // Where the static files are is a fact about the build, not about where the server is started
  // from, so it is written into the entry: the directory this very file ends up in, which is the
  // client output (`index.html`, `assets/`) next to it. `import.meta.url` is read when the server
  // starts, so the value follows `dist/` wherever it is copied to (an image, another machine) and
  // never depends on the working directory. `setIf`, so an application's own
  // `stone.http.files.rootDir` still wins. The aliased imports cannot collide with the entry's own.
  //
  // The bundle is beside the assets too: the client and the server are written to the same folder, so
  // the server also served `server.mjs`, the chunks it loads and their source maps. The server build
  // names its output (`entryFileNames` and `chunkFileNames` in `BuildReactServerAppMiddleware`) and
  // writes nothing else, so these patterns are all of it, and never a client asset. They are added,
  // not set: what the application configures stays, and an `ignore` of its own adds to them.
  content = `import { dirname as __stoneDirname, join as __stoneJoin } from 'node:path';
import { fileURLToPath as __stoneFileURLToPath } from 'node:url';
import { indexHtmlTemplate } from './template.mjs';\n ${content}`.replace(
    '// %blueprint%',
    [
      "blueprint.setIf('stone.useReact.htmlTemplateContent', indexHtmlTemplate);",
      'const __stoneHere = __stoneDirname(__stoneFileURLToPath(import.meta.url));',
      "blueprint.setIf('stone.http.files.rootDir', __stoneHere);",
      `blueprint.add('stone.http.files.ignore', [${ignoredBundleFiles}]);`
    ].join('\n    ')
  )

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
export const GenerateIndexHtmlFileMiddleware = async (
  context: ConsoleContext,
  next: NextPipe<ConsoleContext, IBlueprint>
): Promise<IBlueprint> => {
  const jsEntryPoint = isTypescriptApp(context.blueprint, context.event) ? 'index.ts' : 'index.mjs'

  const mainjs = `<script type="module" src="${jsEntryPoint}"></script>`
  const mainCSS = stylesheetLink(context.blueprint)

  let content = existsSync(basePath('index.html'))
    ? readFileSync(basePath('index.html'), 'utf-8')
    : reactHtmlEntryPointTemplate(mainjs, mainCSS)

  content = content
    .replace('<!--main-js-->', mainjs)
    .replace('<!--main-css-->', mainCSS)

  outputFileSync(buildPath('tmp/index.html'), content, 'utf-8')

  return await next(context)
}

/**
 * Builds the client application using Vite.
 *
 * @param context The console context.
 * @param next The next pipe function.
 * @returns The updated blueprint object.
 */
export const BuildClientAppMiddleware = async (
  context: ConsoleContext,
  next: NextPipe<ConsoleContext, IBlueprint>
): Promise<IBlueprint> => {
  context.commandOutput.info('Building client application...')
  const userConfig = await getViteConfig('build', 'production')
  const excludedModules = context.blueprint.get('stone.builder.browser.excludedModules', [])
  const customInput = {
    plugins: [
      removeImportsVitePlugin(excludedModules)
    ],
    build: {
      emptyOutDir: true,
      outDir: distPath(),
      rollupOptions: {
        input: buildPath('tmp/index.html')
      }
    }
  }
  const viteConfig = mergeConfig(userConfig, customInput)

  await build(viteConfig)

  return await next(context)
}

/**
 * Builds the server application using Vite.
 *
 * @param context The console context.
 * @param next The next pipe function.
 * @returns The updated blueprint object.
 */
export const BuildReactServerAppMiddleware = async (
  context: ConsoleContext,
  next: NextPipe<ConsoleContext, IBlueprint>
): Promise<IBlueprint> => {
  console.info('Building server application...')
  const userConfig = await getViteConfig('build', 'production')
  const customInput = {
    build: {
      target: 'node20', // Override the browser target: SSR bundle runs on Node, TLA allowed.
      emptyOutDir: false,
      outDir: distPath(),
      ssr: buildPath(isTypescriptApp(context.blueprint, context.event) ? 'tmp/server.ts' : 'tmp/server.mjs'),
      rollupOptions: {
        output: {
          entryFileNames: 'server.mjs',
          chunkFileNames: 'assets/server-[name]-[hash].mjs'
        }
      }
    },
    ssr: {
      noExternal: true,
      external: undefined
    }
  }
  const viteConfig = mergeConfig(userConfig, customInput)

  await build(viteConfig)

  return await next(context)
}

/**
 * Build terminating middleware.
 *
 * @param context The console context.
 * @param next The next pipe function.
 * @returns The updated blueprint object.
 */
export const BuildReactCleaningMiddleware = async (
  context: ConsoleContext,
  next: NextPipe<ConsoleContext, IBlueprint>
): Promise<IBlueprint> => {
  moveSync(distPath('.stone/tmp/index.html'), distPath('index.html'))

  removeSync(buildPath('tmp'))
  removeSync(distPath('.stone'))

  return await next(context)
}

/**
 * Generates the public environment files.
 *
 * @param context The console context.
 * @param next The next pipe function.
 * @returns The updated blueprint object.
 */
export const GeneratePublicEnvFileMiddleware = async (
  context: ConsoleContext,
  next: NextPipe<ConsoleContext, IBlueprint>
): Promise<IBlueprint> => {
  const content = readFileSync(distPath('index.html'), 'utf-8')
  const hasEnvFile = generatePublicEnvironmentsFile(
    context.blueprint,
    distPath('env')
  )

  outputFileSync(
    distPath('index.html'),
    injectEnvScript(content, hasEnvFile ? '/env/environments.js' : undefined),
    'utf-8'
  )

  return await next(context)
}

/**
 * Middleware for building CSR React applications.
 */
export const ReactCSRBuildMiddleware: Array<MetaPipe<ConsoleContext, IBlueprint>> = [
  { module: RunStonePluginsBundleMiddleware, priority: -1 },
  { module: GenerateViewsIndexMiddleware, priority: 0 },
  { module: BuildViewsMiddleware, priority: 1 },
  { module: GenerateLazyPageMiddleware, priority: 2 },
  { module: GenerateClientFileMiddleware, priority: 3 },
  { module: GenerateIndexHtmlFileMiddleware, priority: 4 },
  { module: BuildClientAppMiddleware, priority: 5 },
  { module: BuildReactCleaningMiddleware, priority: 6 },
  { module: GeneratePublicEnvFileMiddleware, priority: 7 }
]

/**
 * Middleware for building SSR React applications.
 */
export const ReactSSRBuildMiddleware: Array<MetaPipe<ConsoleContext, IBlueprint>> = [
  { module: RunStonePluginsBundleMiddleware, priority: -1 },
  { module: GenerateViewsIndexMiddleware, priority: 0 },
  { module: BuildViewsMiddleware, priority: 1 },
  { module: GenerateLazyPageMiddleware, priority: 2 },
  { module: GenerateClientFileMiddleware, priority: 3 },
  { module: GenerateIndexHtmlFileMiddleware, priority: 4 },
  { module: BuildClientAppMiddleware, priority: 5 },
  { module: GenerateReactServerFileMiddleware, priority: 6 },
  { module: BuildReactServerAppMiddleware, priority: 7 },
  { module: BuildReactCleaningMiddleware, priority: 8 },
  { module: GeneratePublicEnvFileMiddleware, priority: 9 }
]

/**
 * The environment variable that asks a server to announce where it listens, whatever its
 * application declared for `printUrls`. The Node HTTP adapter reads it.
 */
const PRINT_URLS_ENV = 'STONE_PRINT_URLS'

/**
 * Read the address a server announced, out of what it printed.
 *
 * The adapter announces where it really listens, once it is bound: `Local:    http://127.0.0.1:8123/`.
 * That line is the only place the declared address exists on this side of the build, because the CLI
 * never evaluates the application. It reads the announcement whole (scheme, host and port), because a
 * crawl that keeps the port and guesses the rest fails on exactly the applications that declared an
 * address: a server bound to `127.0.0.1` does not answer `localhost` where that is `::1` first.
 *
 * The `Local:` line is preferred; any `scheme://host:port` is accepted from a server that announces
 * itself some other way.
 *
 * @param output - What the server printed.
 * @returns The origin the server announced, or nothing when it has not announced one.
 */
function announcedOrigin (output: string): string | undefined {
  // `FORCE_COLOR` wraps the URL in escape sequences even on a pipe.
  const text = output.replace(new RegExp(String.raw`${String.fromCodePoint(27)}\[[0-9;]*m`, 'g'), '')
  const candidate = /Local:\s+(https?:\/\/\S+)/.exec(text)?.[1] ?? /https?:\/\/(?:\[[0-9a-f:.]+\]|[^\s:/]+):\d+\S*/i.exec(text)?.[0]

  if (candidate === undefined) { return undefined }

  try {
    return new URL(candidate).origin
  } catch {
    return undefined
  }
}

/**
 * Wait for the spawned SSR server to be ready and return its base URL.
 *
 * Reads the address the server announces on stdout or stderr, and crawls exactly that: the address
 * it is bound to, as the adapter reports it.
 * Falls back to `fallbackUrl` after a short delay, when the server announces nothing (a server whose
 * adapter does not print where it listens, whatever it is asked).
 *
 * @param child - The spawned server process.
 * @param fallbackUrl - The URL to assume if no announcement is detected.
 * @returns The base URL to crawl.
 */
async function waitForServer (child: ChildProcess, fallbackUrl: string, timeoutMs = 8000): Promise<string> {
  return await new Promise<string>((resolve, reject) => {
    let settled = false
    let stderr = ''

    const cleanup = (): void => {
      clearTimeout(timer)
      child.stdout?.off('data', onData)
      child.stderr?.off('data', onStderr)
      child.off('exit', onExit)
    }
    const done = (url: string): void => { if (!settled) { settled = true; cleanup(); resolve(url) } }
    const fail = (error: Error): void => { if (!settled) { settled = true; cleanup(); reject(error) } }

    const onData = (chunk: Buffer): void => {
      // Crawl what the server announced, host included. The host used to come from `fallbackUrl`,
      // which is the CLI's own default and never the application's declaration, so a server bound to
      // `127.0.0.1` was crawled at `localhost`: `::1` first on an IPv6-first machine, where nothing
      // listens, and the build failed with "fetch failed" against a healthy server.
      const origin = announcedOrigin(chunk.toString())
      if (origin !== undefined) { done(origin) }
    }
    const onStderr = (chunk: Buffer): void => { stderr += chunk.toString(); onData(chunk) }
    // If the server exits before ever announcing a URL, it has no HTTP endpoint to crawl:
    // fail fast with a clear message instead of waiting out the timeout and hitting ECONNREFUSED.
    const onExit = (code: number | null): void => {
      const stderrTail = stderr.length > 0 ? `\n${stderr.trim()}` : ''
      fail(new CliError(
        'SSG requires an HTTP server adapter (e.g. @stone-js/node-http-adapter): the built server ' +
        `exited (code ${code ?? 'null'}) without exposing an HTTP endpoint.${stderrTail}`
      ))
    }

    const timer = setTimeout(() => done(fallbackUrl), timeoutMs)
    child.stdout?.on('data', onData)
    child.stderr?.on('data', onStderr)
    child.on('exit', onExit)
  })
}

/**
 * Pre-render routes to static HTML (SSG).
 *
 * SSG is SSR executed at build time: this starts the freshly-built SSR server, crawls the
 * routes, writes each response to `dist/<route>/index.html` via the SSG orchestrator, then
 * stops the server. Pages render identically whether pre-rendered or server-rendered.
 *
 * The route set is zero-config: it is derived from the app's own scanned page routes
 * (`stone.builder.ssg.definitions`). Anything the user lists in `stone.builder.ssg.routes`
 * is merged in as an additive escape hatch (e.g. expanded parameterized routes, extras),
 * never a replacement. If nothing is known, it falls back to the root.
 *
 * @param context - The console context.
 * @param next - The next middleware.
 * @returns The blueprint.
 */
export const GenerateStaticSiteMiddleware = async (
  context: ConsoleContext,
  next: NextPipe<ConsoleContext, IBlueprint>
): Promise<IBlueprint> => {
  const output = context.blueprint.get<string>('stone.builder.output', 'server.mjs')
  const definitions = context.blueprint.get<RouteDefinitionLike[]>('stone.builder.ssg.definitions', [])
  const configured = context.blueprint.get<string[]>('stone.builder.ssg.routes', [])
  const params = context.blueprint.get<SsgParams>('stone.builder.ssg.params', {})
  const adapterUrl = context.blueprint.get<string>('stone.adapter.url', 'http://localhost:8080')

  // A path nobody can expand is not an error, but staying silent about it is how a site quietly
  // pre-renders a fraction of itself. Reported once, with what it would take to fix.
  const onSkipped = (skipped: SkippedTargets): void => {
    const segments = skipped.segments.map((name) => '`:' + name + '`').join(', ')
    context.commandOutput.info(
      `SSG skipped ${skipped.paths.length} parameterized route(s). Declare values for ` +
      `${segments} under \`ssg.params\` to pre-render them.`
    )
  }

  // Derived (auto) + configured (opt-in). Fall back to the root only when neither
  // the app nor the user named a single route to pre-render.
  const derived = collectStaticTargets(definitions, { params })
  const extraTargets = configured.map((path) => ({ path }))
  if (derived.length === 0 && extraTargets.length === 0) extraTargets.push({ path: '/' })

  // `process.execPath`, not `'node'`: the SSR server has to run on the same Node that is building,
  // and a bare command name is resolved through `PATH`, which decides neither of those things.
  //
  // The announcement is what tells the crawl where the server is, and an application is free to keep
  // it off (`printUrls: false`). It is asked for here, in the environment of this one process, so a
  // silent application can be pre-rendered and still prints nothing anywhere else. The variable is the
  // adapter's own (`STONE_PRINT_URLS`), and is read by the adapter that prints the line.
  const child = spawn(process.execPath, [distPath(output)], {
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, [PRINT_URLS_ENV]: 'true' }
  })

  try {
    const baseUrl = await waitForServer(child, adapterUrl)

    const written = await runSsg({
      definitions,
      extraTargets,
      params,
      onSkipped,
      outDir: distPath(),
      render: async (target) => {
        try {
          const response = await fetch(new URL(target.path, baseUrl))
          return { path: target.path, html: await response.text(), statusCode: response.status }
        } catch (error: any) {
          throw new CliError(
            `SSG failed to reach the SSR server at ${baseUrl}${target.path}. SSG needs an HTTP ` +
            'server adapter (e.g. @stone-js/node-http-adapter) listening at that address.\n' +
            `Cause: ${String(error?.message ?? error)}`
          )
        }
      }
    })

    context.commandOutput.info(`Pre-rendered ${written.length} route(s) to static HTML.`)
  } finally {
    await stopServer(child)
  }

  return await next(context)
}

/**
 * Stop the pre-render server, and be certain it stopped.
 *
 * `SIGTERM` is a request, not a guarantee: an application is free to shut down gracefully, and a
 * graceful shutdown that waits on a socket the crawler left open never finishes. The child then
 * outlives the build and its open pipes keep the CLI alive, so a build that has already printed its
 * result hangs instead of exiting. Waiting for the exit, and forcing it when it does not come, is what
 * makes `stone build --ssg` always return.
 *
 * @param child - The server started to render against.
 */
async function stopServer (child: ChildProcess, killTimeout = 3000): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) { return }

  await new Promise<void>((resolve) => {
    const timer = setTimeout(() => { child.kill('SIGKILL'); resolve() }, killTimeout)
    child.once('exit', () => { clearTimeout(timer); resolve() })
    child.kill('SIGTERM')
  })

  // The build is done reading them, and a live pipe is itself a reason the process would not exit.
  child.stdout?.destroy()
  child.stderr?.destroy()
}

/**
 * Middleware for building SSG React applications (SSR build + static pre-render).
 */
export const ReactSSGBuildMiddleware: Array<MetaPipe<ConsoleContext, IBlueprint>> = [
  ...ReactSSRBuildMiddleware,
  { module: DeriveStaticRoutesMiddleware, priority: 0.5 },
  { module: GenerateStaticSiteMiddleware, priority: 10 }
]

import fsExtra from 'fs-extra'
import deepmerge from 'deepmerge'
import process from 'node:process'
import { glob, globSync } from 'glob'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import DotenvExpand from 'dotenv-expand'
import { ChildProcess } from 'node:child_process'
import { basename, dirname, join } from 'node:path'
import Dotenv, { DotenvPopulateInput } from 'dotenv'
import { isPlainObject } from '@stone-js/config'
import { CliError } from './errors/CliError'
import { findClassDecoratorNames } from './source-scan'
import { readSourceDeclarations, SourceDeclarations } from './class-scan'
import { builder, BuilderConfig } from './options/BuilderConfig'
import { IBlueprint, IncomingEvent, isNotEmpty } from '@stone-js/core'
import { basePath, buildPath, importModule, appModuleFiles, DEFAULT_APP_MODULES_PATTERN } from '@stone-js/filesystem'
import { DotenvConfig, DotenvFiles, DotenvOptions } from './options/DotenvConfig'

const { readJsonSync, pathExistsSync, outputJsonSync, outputFileSync } = fsExtra

/**
 * Resolve path from file directory.
 *
 * @param   {...string} paths
 * @returns {string}
 */
export function dirPath (...paths: string[]): string {
  return join(dirname(fileURLToPath(import.meta.url)), ...paths)
}

/**
 * The CLI's own version, read from the package manifest shipped next to the bundle.
 *
 * Used as the banner's fallback: `stone init` runs before any project exists, so there is no
 * application version to display, and every `@stone-js/*` package shares one version (lockstep),
 * so the CLI's version IS the framework version the user is scaffolding with.
 *
 * @returns The version, or an empty string when the manifest cannot be read.
 */
export function cliVersion (): string {
  try {
    return readJsonSync(dirPath('../package.json'))?.version ?? ''
  } catch {
    return ''
  }
}

/**
 * Get File Hash.
 * Creates a file hash for caching purposes.
 *
 * @param filename - The path to the file.
 * @returns The SHA-256 hash of the file content.
 */
export function getFileHash (filename: string): string {
  return createHash('sha256').update(readFileSync(filename)).digest('hex')
}

/**
 * Get cache.
 * Application files' cache memory.
 *
 * @returns The cache object.
 */
export function getCache (): Record<string, string> {
  return pathExistsSync(buildPath('.cache'))
    ? (readJsonSync(buildPath('.cache'), { throws: false }) ?? {})
    : {}
}

/**
 * Set cache.
 * Stores application files' hash in the cache.
 *
 * @param pattern - The glob pattern to match files.
 */
export function setCache (pattern: string): void {
  const cache = getCache()

  globSync(basePath(pattern)).forEach((filePath) => {
    cache[filePath] = getFileHash(filePath)
  })

  outputJsonSync(buildPath('.cache'), cache)
}

/**
 * Should build application.
 * Determines whether the application should be rebuilt.
 *
 * @param pattern - The glob pattern to match files.
 * @returns True if the application should be rebuilt; otherwise, false.
 */
export function shouldBuild (pattern: string): boolean {
  const cache = getCache()

  return globSync(basePath(pattern)).some((filePath, _, paths) => {
    return !Object.keys(cache).every(v => paths.includes(v)) || cache[filePath] === undefined || cache[filePath] !== getFileHash(filePath)
  })
}

/**
 * Get the env variables in .env file using the Dotenv package.
 *
 * @param options - The options for loading environment variables.
 * @returns The parsed environment variables.
 */
export function getEnvVariables (options: Partial<DotenvOptions>): Record<string, string> | undefined {
  const processEnv = (options.ignoreProcessEnv === true ? {} : process.env) as DotenvPopulateInput
  const output = Dotenv.config({ ...options, processEnv })

  if (options.expand === true) {
    return DotenvExpand.expand({ ...output, processEnv }).parsed
  }

  return output.parsed
}

/**
 * Get the public env options.
 *
 * @returns The public environment options.
 */
export function getDefaultPublicEnvOptions (): Record<string, DotenvFiles> {
  return glob.sync(
    [basePath('.env.public'), basePath('.env.public.*')]
  ).reduce((prev, file) => {
    const name = basename(file).replace(/\.env\.public\.?/, '').trim()
    const env = name.length > 0 ? name : 'default'

    return {
      ...prev,
      [env]: {
        path: file,
        override: false,
        default: env === 'default'
      }
    }
  }, {})
}

/**
 * Generates environment files for the browser environment.
 *
 * @param blueprint - The blueprint object.
 * @param baseOutputPath - The base output path.
 * @returns True if the environment files were generated; otherwise, false.
 */
export function generatePublicEnvironmentsFile (blueprint: IBlueprint, baseOutputPath: string): boolean {
  let generated: boolean = false

  const dotenv = blueprint.get<DotenvConfig>('stone.builder.dotenv', {})
  const options = dotenv.options ?? {}

  Object.entries(dotenv.public ?? getDefaultPublicEnvOptions()).forEach(([env, value]) => {
    options.ignoreProcessEnv = true
    options.path = value.path ?? '.env.public'
    options.override = value.override ?? options.override ?? false

    // The JSON text goes into the file as a JavaScript string literal of its own: `JSON.stringify` a
    // second time, so that an apostrophe, a backslash or a line break in a value cannot end it early.
    const variables = JSON.stringify(JSON.stringify(getEnvVariables(options) ?? {}))
    const content = `window.process = window.process || {}
window.process.env = {
  ...window.process.env,
  ...JSON.parse(${variables})
}`

    outputFileSync(join(baseOutputPath, `environments.${env}.js`), content, 'utf-8')

    if (value.default === true) {
      generated = true
      outputFileSync(join(baseOutputPath, 'environments.js'), content, 'utf-8')
    }
  })

  return generated
}

/**
 * Setup process signal handlers that terminate the current child process on shutdown.
 *
 * Accepts a **getter** rather than a process value: the child is usually spawned after this is
 * wired (in a command constructor), so capturing the value here would capture `undefined` and
 * never kill the real child (leaving orphaned servers on Ctrl+C). The getter is read at signal
 * time, so it always sees the current child.
 *
 * @param getServerProcess - Returns the child process to terminate (or undefined if none yet).
 */
export function setupProcessSignalHandlers (getServerProcess: () => ChildProcess | undefined): void {
  const terminate = (): void => {
    getServerProcess()?.kill('SIGTERM') // Gracefully terminate the current child process
  }

  process
    .on('exit', terminate)
    .on('SIGINT', terminate)
    .on('SIGTERM', terminate)
}

/**
 * Define user configuration.
 *
 * @param config - The user configuration.
 * @returns The user configuration.
 */
export const defineBuilderConfig = (config: Partial<BuilderConfig>): Partial<BuilderConfig> => config

/**
 * Whether the merge of `stone.config` into the builder defaults may rebuild a value: plain objects
 * and arrays, which are data. Anything else (an instance of a class, a Date, a Map) is something
 * that is what it is by its prototype, and a rebuilt copy is a plain object that has lost it.
 *
 * @param value - The value the merge is about to copy.
 * @returns True for plain objects and arrays.
 */
const isMergeable = (value: unknown): boolean => Array.isArray(value) || isPlainObject(value)

/**
 * Get the Stone.js builder configuration.
 *
 * A project with no `stone.config` gets the defaults. A `stone.config` that is there but cannot be
 * loaded (a syntax error, an exception while it runs, an import inside it that is missing) is an
 * error, and it names the file: the defaults would run a build the developer did not ask for.
 *
 * `stone.config` is merged into the defaults, plain objects recursively and arrays by concatenation.
 * What is not plain data is handed over as it is, so a Zod schema, a validator or any other object a
 * setting carries reaches the code that reads it still being what it was.
 *
 * @returns The Stone.js builder configuration.
 * @throws {CliError} When a `stone.config` file exists and cannot be loaded.
 */
export const getStoneBuilderConfig = async (): Promise<BuilderConfig> => {
  const configPaths = ['./stone.config.mjs', './stone.config.js']

  for (const path of configPaths) {
    let module: Record<string, BuilderConfig> | undefined

    try {
      module = await importModule<Record<string, BuilderConfig>>(path)
    } catch (error) {
      throw new CliError(`Cannot load ${path}: ${error instanceof Error ? error.message : String(error)}`, { cause: error as Error })
    }

    const config = Object.values(module ?? {}).shift()
    if (isNotEmpty<BuilderConfig>(config)) {
      return deepmerge<BuilderConfig>(builder, config, { isMergeableObject: isMergeable })
    }
  }

  return builder
}

/**
 * Determines if the application is using TypeScript.
 *
 * @param blueprint The blueprint object.
 * @param event The incoming event.
 * @returns True if the application is using TypeScript.
 */
export const isTypescriptApp = (blueprint: IBlueprint, event: IncomingEvent): boolean => {
  const files = glob.sync(basePath(blueprint.get('stone.builder.input.all', 'app/**/*.{tsx,ts}')))
  if (!event.is('language', undefined)) return event.is('language', 'typescript')
  if (!blueprint.is('stone.builder.language', undefined)) return blueprint.is('stone.builder.language', 'typescript')
  return files.length > 0
}

/**
 * Determines if the application is using React.
 *
 * @param blueprint The blueprint object.
 * @param event The incoming event.
 * @returns True if the application is using React.
 */
export const isReactApp = (blueprint: IBlueprint, event: IncomingEvent): boolean => {
  const files = glob.sync(basePath(blueprint.get('stone.builder.input.views', 'app/**/*.{tsx,jsx,mjsx}')))
  if (!event.is('target', undefined)) return event.is('target', 'react')
  if (!blueprint.is('stone.builder.target', undefined)) return blueprint.is('stone.builder.target', 'react')
  return files.length > 0
}

/**
 * The module a project imports to route events.
 */
const ROUTER_MODULE = '@stone-js/router'

/**
 * The module that provides `@StoneApp`.
 */
const CORE_MODULE = '@stone-js/core'

/**
 * The module that provides the browser adapter, the one that makes an application run in a page.
 */
const BROWSER_ADAPTER_MODULE = '@stone-js/browser-adapter'

/**
 * The most files whose declarations are remembered at once.
 */
const DECLARATIONS_CACHE_LIMIT = 500

/**
 * What a file was last found to declare, with the text it was found in.
 *
 * Deciding how a project builds asks the same question of every file several times, and one of the
 * build steps asks it again for each page it generates. Reading a file's declarations is a parse, and
 * a project whose documentation pages are full of samples has dozens of files worth parsing. What a
 * file declares depends on its name and its text and on nothing else, so the answer is kept next to
 * the text it came from and used only while the text is the same: a file that has changed is read
 * again. The memory is bounded: it starts over when it is full.
 */
const declarationsCache = new Map<string, { content: string, found: SourceDeclarations | undefined }>()

/**
 * Reads what a file declares, once for each version of the file.
 *
 * @param content - The file's source.
 * @param fileName - The file's name, which tells the parser TypeScript from JavaScript and JSX.
 * @returns What the file declares, or undefined when it does not parse cleanly.
 */
const declarationsOf = (content: string, fileName: string): SourceDeclarations | undefined => {
  const cached = declarationsCache.get(fileName)

  if (cached?.content === content) return cached.found

  const found = readSourceDeclarations(content, fileName)

  if (cached === undefined && declarationsCache.size >= DECLARATIONS_CACHE_LIMIT) declarationsCache.clear()
  declarationsCache.set(fileName, { content, found })

  return found
}

/**
 * Whether a file uses the router, the signal that turns lazy views on: it imports `@stone-js/router`
 * and puts it to work, with the `@Routing()` decorator on a class (declarative) or with
 * `routerBlueprint` (imperative).
 *
 * The question is what the file declares, not which words it contains. A documentation page that
 * shows `@Routing()` in a code sample has every one of those words and uses no router, and turning
 * lazy views on for it changes how the whole project builds. The file is parsed. The text test it
 * used to be judged by is kept for a file that does not parse, where there is no tree to read.
 *
 * @param content - The file's source.
 * @param fileName - The file's name, which tells the parser TypeScript from JavaScript and JSX.
 * @returns Whether the file uses the router.
 */
const usesRouter = (content: string, fileName: string): boolean => {
  // A declaration needs its words. Most files have none of them, and those are not worth a parse.
  if (!content.includes(ROUTER_MODULE) || !(content.includes('Routing') || content.includes('routerBlueprint'))) return false

  const found = declarationsOf(content, fileName)

  if (found === undefined) return content.includes('@Routing') || content.includes('routerBlueprint')

  return found.moduleSpecifiers.some((module) => module.includes(ROUTER_MODULE)) &&
    (found.classDecorators.includes('Routing') || found.identifiers.has('routerBlueprint'))
}

/**
 * Whether a file declares the application with the `@StoneApp()` decorator.
 *
 * It imports `@stone-js/core` and a class carries `@StoneApp`. A documentation page that shows the
 * decorator in a code sample has both words and declares nothing, and reading it as the application
 * flips the whole project to the declarative build. See {@link usesRouter} for how the file is read.
 *
 * @param content - The file's source.
 * @param fileName - The file's name, which tells the parser TypeScript from JavaScript and JSX.
 * @returns Whether the file declares the application with a decorator.
 */
const declaresStoneApp = (content: string, fileName: string): boolean => {
  // A declaration needs its words. Most files have none of them, and those are not worth a parse.
  if (!content.includes(CORE_MODULE) || !content.includes('StoneApp')) return false

  const found = declarationsOf(content, fileName)

  if (found === undefined) return content.includes('@StoneApp')

  return found.moduleSpecifiers.some((module) => module.includes(CORE_MODULE)) && found.classDecorators.includes('StoneApp')
}

/**
 * Determines if the application is using lazy loading.
 *
 * Unless the event or the blueprint says so, it is on when the application's files use the router.
 *
 * @param blueprint The blueprint object.
 * @param event The incoming event.
 * @returns True if the application is using lazy loading.
 */
export const isLazyViews = (blueprint: IBlueprint, event: IncomingEvent): boolean => {
  const files = appModuleFiles({ pattern: blueprint.get('stone.builder.input.all', DEFAULT_APP_MODULES_PATTERN) })
  if (!event.is('lazy', undefined)) return event.is('lazy', true)
  if (!blueprint.is('stone.builder.lazy', undefined)) return blueprint.is('stone.builder.lazy', true)
  return files.some((filePath) => usesRouter(readFileSync(filePath, 'utf-8'), filePath))
}

/**
 * Determines if the application is using declarative API.
 *
 * Unless the event or the blueprint says so, it is declarative when one of the application's files
 * declares the application with the `@StoneApp()` decorator.
 *
 * @param blueprint The blueprint object.
 * @param event The incoming event.
 * @returns True if the application is using declarative API.
 */
export const isDeclarative = (blueprint: IBlueprint, event: IncomingEvent): boolean => {
  const files = appModuleFiles({ pattern: blueprint.get('stone.builder.input.all', DEFAULT_APP_MODULES_PATTERN) })
  if (!event.is('imperative', undefined)) return event.is('imperative', false)
  if (!blueprint.is('stone.builder.imperative', undefined)) return blueprint.is('stone.builder.imperative', false)
  return files.some((filePath) => declaresStoneApp(readFileSync(filePath, 'utf-8'), filePath))
}

/**
 * App-level decorator names whose presence in a .tsx/.jsx file makes the file require eager loading.
 * These configure the application itself, not individual pages.
 */
const APP_LEVEL_DECORATORS = ['StoneApp', 'Browser', 'UseReact', 'Configuration', 'Provider']

/**
 * Matches an app-level decorator where one can actually appear: at the start of a line, before a
 * class or an export, allowing indentation.
 *
 * This is the text approach. It is only the fallback now, for a file that cannot be parsed: a
 * decorator is a declaration when it is attached to a class, and that is read from the syntax tree.
 */
const APP_LEVEL_DECORATOR_RE = new RegExp(
  String.raw`^[ \t]*@[ \t]*(?:${APP_LEVEL_DECORATORS.join('|')})\b`,
  'm'
)

/**
 * Remove the parts of a source file where a decorator name is only ever *mentioned*.
 *
 * Template literals, block comments and line comments all carry decorator names in perfectly normal
 * code: a page that documents Stone.js renders `@StoneApp` inside a fenced sample, and a JSDoc block
 * refers to `@Configuration` in prose. Scanning raw text flags all of them. This repository's own
 * documentation site is the proof: 51 of its `.tsx` files mention one of these names, and none of
 * them declares one.
 *
 * It does not know JSX text or ordinary strings, because a text scan cannot tell them from code.
 * {@link declaresAppLevelDecorator} reads the syntax tree instead and only comes back here for a file
 * that does not parse.
 *
 * @param content - The file's source.
 * @returns The source with mentions blanked out, line structure preserved.
 */
export const stripNonDeclarations = (content: string): string => {
  return content
    .replace(/`(?:\\.|[^`\\])*`/g, (match) => match.replace(/[^\n]/g, ' '))
    .replace(/\/\*[\s\S]*?\*\//g, (match) => match.replace(/[^\n]/g, ' '))
    .replace(/\/\/[^\n]*/g, (match) => ' '.repeat(match.length))
}

/**
 * Whether a source file actually *declares* an app-level decorator.
 *
 * A declaration is an app-level decorator attached to a class. The file is parsed and the decorators
 * of its classes are read, so the same words in a comment, a string, a template, a JSX attribute or
 * JSX text are never mistaken for one, whatever their position on the line. A file that does not parse
 * keeps the text scan it was always judged by, rather than being read from a tree that cannot be
 * trusted.
 *
 * @param content - The file's source.
 * @param fileName - The file's name, which tells the parser TypeScript from JavaScript and whether
 * the file holds JSX. Defaults to a TSX file.
 * @returns Whether the file carries an app-level declaration.
 */
export const declaresAppLevelDecorator = (content: string, fileName: string = 'source.tsx'): boolean => {
  const decorators = findClassDecoratorNames(content, fileName)

  if (decorators === undefined) return APP_LEVEL_DECORATOR_RE.test(stripNonDeclarations(content))

  return decorators.some((name) => APP_LEVEL_DECORATORS.includes(name))
}

/**
 * Scans .tsx and .jsx app source files for app-level decorators when lazy views are on.
 *
 * Returns the files that need eager loading because they carry application configuration rather than
 * page-level declarations. A file that merely mentions one of the names, in a comment, a JSDoc block,
 * a string, or a code sample rendered inside JSX, is not one of them.
 *
 * @param blueprint The blueprint object.
 * @returns The list of .tsx/.jsx files that declare app-level decorators.
 */
export const checkAppLevelDecoratorsInTsx = (blueprint: IBlueprint): string[] => {
  const tsxFiles = glob.sync(basePath(
    blueprint.get('stone.builder.input.views', 'app/**/*.{tsx,jsx,mjsx}')
  ))

  return tsxFiles.filter((filePath) => declaresAppLevelDecorator(readFileSync(filePath, 'utf-8'), filePath))
}

/**
 * Determines if the application is using client-side rendering.
 *
 * @param blueprint The blueprint object.
 * @param event The incoming event.
 * @returns True if the application is using client-side rendering.
 */
export const isCSR = (blueprint: IBlueprint, event: IncomingEvent): boolean => {
  const files = appModuleFiles({ pattern: blueprint.get('stone.builder.input.all', DEFAULT_APP_MODULES_PATTERN) })
  if (!event.is('rendering', undefined)) return event.is('rendering', 'csr')
  if (!blueprint.is('stone.builder.rendering', undefined)) return blueprint.is('stone.builder.rendering', 'csr')
  return files.some((filePath) => {
    return inferRenderingStrategy(readFileSync(filePath, 'utf-8'), filePath) === 'csr'
  })
}

/**
 * Determines if the application is using server-side rendering.
 *
 * @param blueprint The blueprint object.
 * @param event The incoming event.
 * @returns True if the application is using server-side rendering.
 */
export const isSSR = (blueprint: IBlueprint, event: IncomingEvent): boolean => {
  const files = appModuleFiles({ pattern: blueprint.get('stone.builder.input.all', DEFAULT_APP_MODULES_PATTERN) })
  if (!event.is('rendering', undefined)) return event.is('rendering', 'ssr')
  if (!blueprint.is('stone.builder.rendering', undefined)) return blueprint.is('stone.builder.rendering', 'ssr')
  return files.some((filePath) => {
    return inferRenderingStrategy(readFileSync(filePath, 'utf-8'), filePath) === 'ssr'
  })
}

/**
 * Determines if the application is using static site generation (SSG).
 *
 * SSG is opt-in via the `--ssg` flag or `stone.builder.rendering = 'ssg'`. It is never
 * inferred from file contents (it is a deliberate deployment choice).
 *
 * @param blueprint The blueprint object.
 * @param event The incoming event.
 * @returns True if the application is using static site generation.
 */
export const isSSG = (blueprint: IBlueprint, event: IncomingEvent): boolean => {
  if (event.get('ssg') === true) return true
  if (!event.is('rendering', undefined)) return event.is('rendering', 'ssg')
  return blueprint.is('stone.builder.rendering', 'ssg')
}

/**
 * Matches the name of an adapter module: `@stone-js/node-http-adapter`, `some-custom-adapter`.
 */
const ADAPTER_MODULE_RE = /^@?[\w\-\\/]+-adapter$/i

/**
 * The rendering strategy of a file that names the browser adapter but cannot be parsed, from its text.
 *
 * This is the test the strategy was always judged by, kept for the one case where there is no
 * syntax tree to read: any quoted name that ends in `-adapter`, other than the browser's, makes the
 * file server-side rendered.
 *
 * @param content - The content of the file, which names the browser adapter.
 * @returns The rendering strategy: 'csr' or 'ssr'.
 */
const inferRenderingStrategyFromText = (content: string): 'csr' | 'ssr' => {
  const allAdapters = content.match(/['"]@?[\w\-\\/]+-adapter['"]/ig)
  const hasNonBrowserAdapter = allAdapters?.some(v => !v.includes(BROWSER_ADAPTER_MODULE))

  return hasNonBrowserAdapter === true ? 'ssr' : 'csr'
}

/**
 * Determines the rendering strategy based on the content of the file.
 *
 * A file that imports the browser adapter alone is client-side rendered. One that imports it next
 * to another adapter (the server's) is server-side rendered. The imports are read from the syntax
 * tree: an adapter named in a string, a template, a comment or JSX text, as a documentation page
 * does when it shows how to wire one, is not an import and says nothing about how the project runs.
 * A file that does not parse is read as text, as it always was.
 *
 * @param content - The content of the file.
 * @param fileName - The file's name, which tells the parser TypeScript from JavaScript and JSX.
 * Defaults to a TSX file.
 * @returns The rendering strategy: 'csr' or 'ssr', or undefined when the file does not say.
 */
export function inferRenderingStrategy (content: string, fileName: string = 'source.tsx'): 'csr' | 'ssr' | undefined {
  // Without the browser adapter's name the file cannot say anything: no need to parse it.
  if (!content.includes(BROWSER_ADAPTER_MODULE)) return

  const found = declarationsOf(content, fileName)

  if (found === undefined) return inferRenderingStrategyFromText(content)

  const adapters = found.moduleSpecifiers.filter((module) => ADAPTER_MODULE_RE.test(module))
  const hasBrowser = found.moduleSpecifiers.some((module) => module.includes(BROWSER_ADAPTER_MODULE))
  const hasNonBrowserAdapter = adapters.some((module) => !module.includes(BROWSER_ADAPTER_MODULE))

  if (hasBrowser && hasNonBrowserAdapter) return 'ssr'
  if (hasBrowser) return 'csr'
}

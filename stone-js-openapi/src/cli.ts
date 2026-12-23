import { readFileSync } from 'node:fs'
import path from 'node:path'
import type { StoneCliPlugin, StonePluginContext } from '@stone-js/cli'

/**
 * Where the plugin writes its generated types, relative to the build directory (`.stone`).
 *
 * The file carries only type declarations, and it is deliberately not contributed to the application
 * with `context.addModule`. A contributed module is imported by the generated entry and bundled with
 * it, and a server bundle only parses JavaScript: a TypeScript file of pure declarations stopped every
 * backend build with `Expected '{', got 'interface'`. It also gained nothing, because types are erased
 * before anything runs, so the entry had nothing to take from it. The developer imports the types from
 * their own code (`import type { paths } from '../.stone/plugins/openapi-types'`), where the bundler or
 * the type checker removes the import.
 */
export const GENERATED_MODULE = 'plugins/openapi-types.ts'

/**
 * Options for the OpenAPI CLI plugin.
 */
export interface OpenapiCliPluginOptions {
  /**
   * A path or URL to an OpenAPI 3.x or Swagger 2.x document.
   *
   * - A URL starting with `https://` is fetched at build time.
   * - An absolute or relative path is read from disk.
   *
   * When omitted the plugin looks for a file at `.stone/openapi.json`.
   * That is the convention for a build script that already produces the
   * contract before the type-generation step.
   * Without that file there is nothing to generate and the plugin says nothing.
   */
  source?: string
}

/**
 * Read a declared source: a URL is fetched, a path is read from disk.
 *
 * @param source - A URL, an absolute path, or a path relative to the project.
 * @returns The parsed document.
 */
async function readSource (source: string): Promise<unknown> {
  if (/^https?:\/\//.test(source)) { return await fetchJson(source) }

  return readJsonFile(path.isAbsolute(source) ? source : path.resolve(process.cwd(), source))
}

/**
 * The convention file, relative to the project, as the messages name it.
 */
const CONVENTION_FILE = '.stone/openapi.json'

/**
 * Read the convention file.
 *
 * Its absence is the normal case: the plugin is auto-discovered whenever `@stone-js/openapi` is
 * installed, and an application that only serves its contract has no document to read. Anything
 * else that goes wrong with a file that is there (unreadable, not JSON) is a real problem, and is
 * reported with its cause.
 *
 * @param specPath - The absolute path of the convention file.
 * @param warn - Reports a problem to the developer.
 * @returns The parsed document, or `undefined` when there is none to use.
 */
function readConventionFile (specPath: string, warn: (message: string) => void): unknown {
  let raw: string

  try {
    raw = readFileSync(specPath, 'utf-8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') { return undefined }
    warn(`@stone-js/openapi: cannot read ${CONVENTION_FILE} (${(error as Error).message}). No types were generated.`)
    return undefined
  }

  try {
    return JSON.parse(raw)
  } catch (error) {
    warn(`@stone-js/openapi: ${CONVENTION_FILE} is not valid JSON (${(error as Error).message}). No types were generated.`)
    return undefined
  }
}

/**
 * Generate TypeScript type definitions from an OpenAPI schema object.
 *
 * This is build-time code only. It pulls in `openapi-typescript` dynamically so
 * the runtime bundle never carries it.
 *
 * @param schema - The parsed OpenAPI document.
 * @returns The TypeScript source.
 */
async function generateTypes (schema: unknown): Promise<string> {
  const { default: openapiTS, astToString } = await import('openapi-typescript')
  const ast = await openapiTS(schema as Parameters<typeof openapiTS>[0])
  return astToString(ast)
}

/**
 * Read and parse a JSON file from disk.
 *
 * @param filePath - The absolute path.
 * @returns The parsed object.
 */
function readJsonFile (filePath: string): unknown {
  return JSON.parse(readFileSync(filePath, 'utf-8'))
}

/**
 * Fetch and parse a JSON document from a URL.
 *
 * @param url - The URL.
 * @returns The parsed object.
 */
async function fetchJson (url: string): Promise<unknown> {
  const res = await fetch(url)
  if (!res.ok) {
    throw new Error(`@stone-js/openapi: fetch ${url} returned ${res.status} ${res.statusText}`)
  }
  return await res.json()
}

/**
 * The OpenAPI Stone CLI plugin: typed frontend from the API contract.
 *
 * At build time (and in dev) it reads an OpenAPI or Swagger document from a
 * path or URL, generates TypeScript type definitions with `openapi-typescript`,
 * and writes them into `.stone/plugins/`. The types describe every request body,
 * response, and parameter the API exposes, so the frontend never hand-writes a
 * shape its own backend already defined.
 *
 * The plugin covers two sources:
 *
 * 1. **The app's own contract** (the common case). Generate the OpenAPI JSON
 *    before this plugin runs (an earlier build step), write it to
 *    `.stone/openapi.json`, and omit the `source` option. The plugin
 *    reads the file at build time, nothing leaves the repository. With no
 *    such file it has nothing to do and does not warn.
 * 2. **An external contract**. Pass a path or URL as `source`. The plugin
 *    reads the document and generates types for it.
 *
 * The package entry (`@stone-js/openapi`) stays free of Node-only code. Every
 * filesystem and network call lives inside this plugin or the `./cli` export,
 * so a frontend bundle never pulls build-time dependencies in.
 *
 * @param options - The plugin options.
 * @returns The Stone CLI plugin.
 */
export function openapiCliPlugin (options: OpenapiCliPluginOptions = {}): StoneCliPlugin {
  const { source } = options

  return {
    name: '@stone-js/openapi',
    description: source !== undefined
      ? `Generates TypeScript types from ${source} at build time.`
      : 'Generates TypeScript types from the app\'s own OpenAPI contract at build time.',
    async onPrepare (context: StonePluginContext): Promise<void> {
      const schema = source !== undefined
        ? await readSource(source)
        : readConventionFile(context.buildPath('openapi.json'), (message) => context.reporter.warn(message))

      if (schema === undefined) { return }

      context.writeFile(GENERATED_MODULE, await generateTypes(schema))
    }
  }
}

/**
 * A ready-to-use plugin instance, used by first-party `package.json` auto-discovery.
 */
const plugin: StoneCliPlugin = openapiCliPlugin()
export default plugin

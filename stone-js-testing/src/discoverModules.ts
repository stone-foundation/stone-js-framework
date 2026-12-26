import { pathToFileURL } from 'node:url'
import { appModuleFiles, DEFAULT_APP_MODULES_PATTERN } from '@stone-js/filesystem'

/**
 * Set by `stone test`, which resolves the app's files from `stone.config.mjs` and hands the answer to
 * the test process. Honouring it is what makes one config file enough: run through the CLI and a suite
 * discovers exactly what the build builds; run bare `vitest` and the default below still applies.
 */
export const APP_MODULES_PATTERN_ENV = 'STONE_APP_MODULES_PATTERN'

/**
 * Options for {@link discoverAppModules}.
 */
export interface DiscoverModulesOptions {
  /** The application directory to scan. Defaults to `app`. */
  appDir?: string
  /** The glob to match, overriding `appDir` entirely. */
  pattern?: string
}

/**
 * Drop trailing slashes from a directory.
 *
 * Written as a scan rather than a regular expression: `/\/+$/` is super-linear on a long run of
 * slashes, and a pattern that can be defeated by its own input has no business in a path helper.
 *
 * @param dir - The directory.
 * @returns The directory without its trailing slashes.
 */
function withoutTrailingSlash (dir: string): string {
  let end = dir.length
  while (end > 0 && dir[end - 1] === '/') { end-- }
  return dir.slice(0, end)
}

/**
 * Find every module an application exports.
 *
 * This is what production does, expressed for a test runner. A built app imports one bundle of all
 * its source files and boots `Object.values(bundle)`; a test has no bundler, so the same files are
 * imported directly and their exports collected the same way. Same files, same modules, same order.
 *
 * Which files count is decided by `@stone-js/filesystem`, the definition the CLI uses too, so a test
 * suite cannot end up booting a different application than the one that ships.
 *
 * @param options - Where to look.
 * @returns Every exported value, in file order.
 */
export async function discoverAppModules (options: DiscoverModulesOptions = {}): Promise<unknown[]> {
  // Explicit before ambient: a test that names its own directory means it, and an env variable set
  // for the whole run must not quietly redirect it.
  const pattern = options.pattern ??
    (options.appDir !== undefined
      ? `${withoutTrailingSlash(options.appDir)}/**/*.{ts,tsx,js,jsx,mjsx}`
      : process.env[APP_MODULES_PATTERN_ENV] ?? DEFAULT_APP_MODULES_PATTERN)
  const files = appModuleFiles({ pattern })
  const modules: unknown[] = []

  for (const file of files) {
    const imported = await importAppFile(file)
    modules.push(...Object.values(imported).filter((module) => module !== undefined))
  }

  return modules
}

/**
 * Import one application file, and say which one when Node cannot read it.
 *
 * Under a test runner the import goes through the runner's transform, which is what lets an
 * application written in TypeScript, JSX or decorators be loaded. When this package is installed in
 * `node_modules` the runner leaves it as an external dependency, so its `import()` is Node's own, and
 * Node's answer to a file it cannot parse is a bare `SyntaxError: Invalid or unexpected token`: no
 * file, no stack, no hint. A project meets it on its first test and has nothing to search for.
 *
 * Only a `SyntaxError` is wrapped. Any other failure is the application's own (a module that throws
 * while it loads, a missing dependency) and reaches the caller as it is.
 *
 * @param file - The absolute path of the file to import.
 * @returns What the file exports.
 */
async function importAppFile (file: string): Promise<Record<string, unknown>> {
  try {
    // A file URL, not a path: on Windows an absolute path is not a valid import specifier.
    return await import(pathToFileURL(file).href) as Record<string, unknown>
  } catch (error) {
    // By name, not `instanceof`: a runner that loads modules in another realm has its own `SyntaxError`.
    if ((error as Error | undefined)?.name !== 'SyntaxError') { throw error }

    throw new Error(
      `Could not load the application file ${file}: ${(error as Error).message}.\n\n` +
      'This is what Node reports for a file it cannot read as it is (TypeScript, JSX, decorators). ' +
      'It happens when @stone-js/testing is loaded as an external dependency: the test runner then ' +
      'never transforms the application files it imports. Add the package to the runner\'s inline ' +
      'list: `test.server.deps.inline: [\'@stone-js/testing\']` in the Vitest config (`stone test` ' +
      'does it for you). The original error is attached as the `cause` of this one.',
      { cause: error }
    )
  }
}

/** The default pattern, re-exported so a caller can narrow it rather than restate it. */
export { DEFAULT_APP_MODULES_PATTERN }

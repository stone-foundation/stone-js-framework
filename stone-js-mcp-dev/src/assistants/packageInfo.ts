import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { existsSync, readFileSync } from 'node:fs'
import { McpDevError } from '../errors/McpDevError'

/** The name this package publishes under. */
const PACKAGE_NAME = '@stone-js/mcp-dev'

/**
 * Find the folder of this package, whether the code runs from `src/` (tests) or from the bundle in
 * `dist/` (an installed package): the closest `package.json` above the file that is this package's.
 *
 * @param from - The file to start from (defaults to this module).
 * @returns The package folder.
 * @throws {McpDevError} If no `package.json` of this package is found above `from`.
 */
export function findPackageRoot (from: string = fileURLToPath(import.meta.url)): string {
  let dir = dirname(from)
  for (;;) {
    const file = join(dir, 'package.json')
    if (existsSync(file) && (JSON.parse(readFileSync(file, 'utf-8')) as { name?: string }).name === PACKAGE_NAME) { return dir }
    const parent = dirname(dir)
    if (parent === dir) { throw new McpDevError(`Cannot find the ${PACKAGE_NAME} package folder from ${from}.`) }
    dir = parent
  }
}

/**
 * The installed version of this package, which stamps what `--init` writes.
 *
 * @param root - The package folder.
 * @returns The version from the package's `package.json`.
 */
export function packageVersion (root: string = findPackageRoot()): string {
  return (JSON.parse(readFileSync(join(root, 'package.json'), 'utf-8')) as { version: string }).version
}

/**
 * Where the skills this package ships are, read at run time: whatever the installed version holds.
 *
 * @param root - The package folder.
 * @returns The `skills/` folder.
 */
export function packageSkillsDir (root: string = findPackageRoot()): string {
  return join(root, 'skills')
}

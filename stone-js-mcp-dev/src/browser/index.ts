import type { IBlueprint } from '@stone-js/core'

/**
 * The browser half of `publishAppContext`: it does nothing.
 *
 * `stone dev` joins a module to every entry the build generates, and that module imports the package
 * to publish the running application's configuration for `stone mcp`. The entry a browser loads is one
 * of them. The package is a development tool for Node, and a page has no project to write to, so a
 * bundler that resolves the `browser` export condition lands here instead of in the Node build, and
 * nothing of that build enters the page.
 *
 * It takes what the real one takes and answers what the real one answers when there is no file: an empty
 * path.
 *
 * @param _blueprint - The application's blueprint. Never read.
 * @param _cwd - The project directory. Never used.
 * @returns An empty string, because no file was written.
 */
export function publishAppContext (_blueprint: IBlueprint, _cwd?: string): string {
  return ''
}

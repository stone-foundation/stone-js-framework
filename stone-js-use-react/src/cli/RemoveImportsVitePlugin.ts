import { Plugin } from 'vite'
import { existsSync, readFileSync } from 'node:fs'
import { removeModuleImports } from '@stone-js/cli'
import { SCRIPT_ADDRESS } from './UnknownScriptVitePlugin'

/**
 * Tells whether a module, given by the specifier of an import, is one to remove.
 *
 * A string names one module exactly. A regular expression has to match the whole specifier.
 *
 * @param module - The module to remove.
 * @returns The test.
 */
const matcherOf = (module: string | RegExp): ((specifier: string) => boolean) => {
  if (!(module instanceof RegExp)) return specifier => specifier === module

  const whole = new RegExp(`^(?:${module.source})$`, module.flags.replace(/[gy]/g, ''))

  return specifier => whole.test(specifier)
}

/**
 * Tells whether a file may import a module to remove. It is a cheap test that never says no to a file
 * that does: it is what lets the plugin skip parsing the files that cannot be concerned.
 *
 * @param module - The module to remove.
 * @returns The test.
 */
const mentionOf = (module: string | RegExp): ((code: string) => boolean) => {
  if (!(module instanceof RegExp)) return code => code.includes(module)

  // An anchor holds for the specifier, not for the file: a pattern that has one cannot be tried on the file.
  if (/[\^$]/.test(module.source)) return () => true

  const mention = new RegExp(module.source, module.flags.replace(/[gy]/g, ''))

  return code => mention.test(code)
}

/**
 * Prepares the tests that tell a file, and an import, that concern the modules to remove.
 *
 * @param modules - The modules to remove.
 * @returns The test that tells a file that may import one, and the one that tells a removed module.
 */
const compile = (modules: Array<string | RegExp>): { mentionsAny: (code: string) => boolean, isRemoved: (specifier: string) => boolean } => {
  const matchers = modules.map(matcherOf)
  const mentions = modules.map(mentionOf)

  return {
    mentionsAny: code => mentions.some(mentions => mentions(code)),
    isRemoved: specifier => matchers.some(matches => matches(specifier))
  }
}

/**
 * What the plugin says about a file it cannot read.
 *
 * @param id - The file.
 * @returns The warning.
 */
const unparsed = (id: string): string => `vite-plugin-remove-imports: ${id} could not be parsed, so its imports of the excluded modules were left in place.`

/**
 * A Vite plugin that removes imports and related code from the source files.
 *
 * Every form of import is removed: default, named, aliased, namespace, side-effect, and the dynamic
 * `import('module')` with whatever is chained to it. An `import type` is left as it is, erased with the
 * types before the bundler sees it. Re-exports of a removed module, and the export of a name that one
 * brought in, are replaced by stubs so what imports them still finds them. A string names a module
 * exactly, and a regular expression has to match the whole name of a module.
 *
 * What a file does with what it imported is rewritten by reading the file's syntax tree, see
 * `removeModuleImports` in `@stone-js/cli`: only what refers to the import is touched, so a method or
 * a property that happens to carry its name, or a variable that shadows it, is left alone. The text of
 * strings, templates and regular expressions, comments and JSX text come through byte for byte: a
 * documentation page that shows `Http.get()` as a sample must still show it. A file that cannot be
 * parsed is left as it is, with a warning, rather than rewritten from a guess about what is code.
*/
export function removeImportsVitePlugin (modulesToRemove: Array<string | RegExp>): Plugin {
  // Read on the first file, not here: the plugin is built while the build is configured.
  let compiled: ReturnType<typeof compile> | undefined

  return {
    name: 'vite-plugin-remove-imports',
    enforce: 'pre',
    load (id) {
      // Skip Vite virtual modules like '\0vite/modulepreload-polyfill.js'
      // Skip node_modules files
      if (id.startsWith('\0') || id.includes('node_modules')) return

      // Skip non-JS/TS files
      if (!SCRIPT_ADDRESS.test(id)) return

      // An address that is not a file is not this plugin's to answer: it reads what exists and leaves
      // the rest to Vite. `load` runs for every address the server is asked for, a script nobody wrote
      // (`/nonexistent.js`, a mistyped `<script src>`) included, and the read of a missing file threw
      // `ENOENT` straight into a 500 and Vite's error overlay.
      if (!existsSync(id)) return

      const code = readFileSync(id, 'utf-8')

      const { mentionsAny, isRemoved } = (compiled ??= compile(modulesToRemove))

      // Most files import nothing that is removed: they are not parsed at all.
      if (!mentionsAny(code)) return

      const rewritten = removeModuleImports(code, id, isRemoved)

      if (rewritten === undefined) {
        this.warn(unparsed(id))
        return
      }

      // The file mentions a module that it does not import.
      if (rewritten === code) return

      this.addWatchFile(id)

      return { code: rewritten, map: null }
    }
  }
}

import { dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import multi from '@rollup/plugin-multi-entry'
import commonjs from '@rollup/plugin-commonjs'
import typescript from '@rollup/plugin-typescript'
import nodeResolve from '@rollup/plugin-node-resolve'
import nodeExternals from 'rollup-plugin-node-externals'
import { createRollupConfig } from '../rollup.config.base.mjs'

const root = dirname(fileURLToPath(import.meta.url))
const renderer = join(root, 'dist', 'index.js')

/**
 * Make the navigator reach the renderer's own modules instead of carrying a copy of them.
 *
 * `./navigation` is a bundle of its own, so that `@react-navigation/native` stays optional, and a
 * bundle of its own inlines every module it imports: the hooks, and with them the module variable
 * `currentStack` the build phase publishes the screen stack in. That left two copies of the state in
 * one process. The build phase filled the one inside `dist/index.js`, the navigator read the other,
 * which nothing ever fills, and the first navigation example of the README stopped at "No screen
 * stack yet". A copy of the hooks also meant a copy of `UseReactNativeError`, which no `instanceof`
 * on the renderer's side recognised.
 *
 * Everything the navigator imports from outside its own folder is therefore left as an import of
 * `./index.js`, the file `.` resolves to. Both entry points then share one module, in a bundler that
 * resolves the package's `exports` and in one that does not, because the specifier is a path next to
 * the importer and not the package's name. The folder `src/navigation` is the only code that is
 * bundled into `./navigation`, and it is the only code that needs the optional dependencies.
 *
 * @returns A Rollup plugin.
 */
function sharesTheRenderer () {
  const src = join(root, 'src') + sep
  const own = join(root, 'src', 'navigation') + sep

  return {
    name: 'stone-share-the-renderer',
    resolveId (source, importer) {
      if (importer === undefined || !source.startsWith('.')) { return null }

      const target = resolve(dirname(importer), source) + sep

      return target.startsWith(src) && !target.startsWith(own)
        ? { id: renderer, external: 'absolute' }
        : null
    }
  }
}

const configs = createRollupConfig({
  multi,
  commonjs,
  typescript,
  nodeResolve,
  nodeExternals,
  extensions: ['.js', '.jsx', '.ts', '.tsx', '.mjs'],
  builds: [
    // The renderer (`.`). It never includes the build-time code, which reads the filesystem: a
    // single `node:fs` import here and a native bundler could not load this package at all.
    {
      input: [
        'src/**/*.{ts,tsx}',
        '!src/cli/**/*',
        '!src/metro/**/*',
        '!src/build/**/*',
        '!src/navigation/**/*'
      ],
      file: 'dist/index.js',
      // `currentStack` is a seam between the blueprint middleware and the hook, not API: publishing
      // `setCurrentScreenStack` would invite an application to move the stack behind the framework's
      // back. A root component reaches the same object through `useScreens()`.
      barrel: { exclude: ['cli/', 'metro/', 'build/', 'navigation/', 'currentStack'] }
    },
    // The native navigator (`./navigation`). Kept out of the main bundle so that
    // `@react-navigation/native` and its native dependencies stay optional: an application happy
    // with `StoneNativeApp` installs none of them, and a bundler never looks for them.
    { input: ['src/navigation/index.ts'], file: 'dist/navigation.js', multiEntry: false },
    // The CLI plugin (`./cli`). `multiEntry: false` because auto-discovery reads this bundle's
    // default export, and multi-entry re-exports named exports only.
    { input: ['src/cli/index.ts'], file: 'dist/cli.js', multiEntry: false },
    // The Metro integration (`./metro`), loaded from a project's `metro.config.js`.
    { input: ['src/metro/index.ts'], file: 'dist/metro.js', multiEntry: false }
  ]
})

// First among the plugins, ahead of the TypeScript one that would resolve `../hooks` to its source. The
// import is written as a path next to the file that holds it, whichever folder it was found from.
for (const config of configs.filter(({ output }) => output.some(({ file }) => file === 'dist/navigation.js'))) {
  config.plugins.unshift(sharesTheRenderer())
  config.output = config.output.map((output) => ({ ...output, paths: (id) => id === renderer ? './index.js' : id }))
}

export default configs

/**
 * What a test runner has to be told to run a Stone.js application.
 *
 * Its own entry point, `@stone-js/testing/vitest`, because a runner config is loaded before anything
 * else and has no business pulling the test client, the adapter and their platform peers with it.
 */

/**
 * The decorator semantics the framework runs on, as a Vitest `esbuild` option.
 *
 * Stone.js decorators are TC39 2023-11, and the runtime is 2023-11 throughout. A project's
 * `tsconfig.json` nonetheless sets `experimentalDecorators: true`, because the published decorator
 * signatures are legacy-shaped and that is what TypeScript's checker wants. esbuild reads the same
 * file, honours the flag, and emits the **legacy** form, so the first decorated class a test imports
 * fails with `SetupError: Class decorators must be used with the 2023-11 decorators proposal`.
 *
 * Turning the flag off for the runner alone is the whole fix, and it is what `stone test` writes
 * into the config it generates. This is the same value, published, for a project that keeps its own:
 *
 * ```ts
 * import { defineConfig } from 'vitest/config'
 * import { decoratorSemantics } from '@stone-js/testing/vitest'
 *
 * export default defineConfig({
 *   esbuild: decoratorSemantics,
 *   test: { globals: true, include: ['tests/**\/*.spec.ts'] }
 * })
 * ```
 *
 * Everything else esbuild keeps reading from the project's own `tsconfig.json`, so JSX, target and
 * paths behave exactly as they do everywhere else: only the two options that decide which decorator
 * form is emitted are stated here.
 *
 * `useDefineForClassFields` travels with it because 2023-11 decorators and standard class fields are
 * one semantic: a field initialised the legacy way is assigned, not defined, and a decorated field
 * would see the wrong thing.
 *
 * This option is read by esbuild, which Vite 6 and 7 use. Vite 8 transpiles with Oxc instead and does
 * not read it, and Oxc cannot emit 2023-11 decorators at all: it either emits the legacy form or
 * leaves the decorator for the runtime, which cannot parse it. On Vite 8 use {@link decoratorsPlugin},
 * which works on every Vite version.
 *
 * A toolchain that reads neither needs Babel instead, with `@babel/plugin-proposal-decorators` at
 * `version: '2023-11'`.
 */
export const decoratorSemantics = {
  tsconfigRaw: {
    compilerOptions: {
      experimentalDecorators: false,
      useDefineForClassFields: true
    }
  }
}

/**
 * The files whose decorators the plugin lowers: TypeScript, with or without JSX.
 */
const TYPESCRIPT_MODULE = /\.(?:[cm]?ts|tsx)$/

/**
 * What a bundler needs to know about the plugin {@link decoratorsPlugin} returns: a name, the
 * moment it must run, and the one hook it implements.
 *
 * Declared here instead of imported from Vite, because this entry point is loaded by a runner
 * config before anything else, and a project has no reason to hand this package the bundler's types.
 * The shape is what Vite, Vitest and Rollup call a plugin.
 */
export interface DecoratorsPlugin {
  name: string
  enforce: 'pre'
  transform: (code: string, id: string) => Promise<{ code: string, map: string } | null>
}

/**
 * A plugin that lowers decorators to the form the framework runs on, on every Vite version.
 *
 * Vite 6 and 7 hand TypeScript to esbuild, which reads {@link decoratorSemantics}. Vite 8 hands it to
 * Oxc, which ignores that option and has no 2023-11 transform: a project whose `tsconfig.json` says
 * `experimentalDecorators: true` (the starters do, for the checker) gets the legacy form, and the
 * first decorated class fails with `SetupError: Class decorators must be used with the 2023-11
 * decorators proposal`. Oxc given `decorator: { legacy: false }` instead leaves the `@` in the
 * output, which Node cannot parse.
 *
 * This plugin runs before the bundler's own transform and lowers a decorated module with esbuild,
 * the same transformer and the same {@link decoratorSemantics} Vite 6 and 7 use, so the output is
 * identical whichever Vite the project has. The bundler then sees plain JavaScript and has nothing
 * left to decide about decorators.
 *
 * ```ts
 * import { defineConfig } from 'vitest/config'
 * import { decoratorsPlugin } from '@stone-js/testing/vitest'
 *
 * export default defineConfig({
 *   plugins: [decoratorsPlugin()],
 *   test: { globals: true, include: ['tests/**\/*.spec.ts'] }
 * })
 * ```
 *
 * It touches only a TypeScript module that contains an `@`, and leaves JSX as written, so the
 * bundler still compiles it the way the project configured. A dependency is never touched: a package
 * ships JavaScript.
 *
 * @returns The plugin, to list in the runner config's `plugins`.
 */
export function decoratorsPlugin (): DecoratorsPlugin {
  return {
    name: 'stone:decorators',
    // Before the bundler's own TypeScript transform: once that has run, the decorator is already
    // in the wrong form.
    enforce: 'pre',
    async transform (code, id) {
      // A runner appends a query to a module it reloads, and a virtual module's id starts with NUL.
      const query = id.indexOf('?')
      const file = query === -1 ? id : id.slice(0, query)

      if (!TYPESCRIPT_MODULE.test(file) || file.includes('/node_modules/') || file.startsWith('\0') || !code.includes('@')) {
        return null
      }

      // Loaded on first use: a project on Vite 6 or 7 that lists the plugin and never meets a
      // decorator in a transformed file pays nothing for it.
      const { transform } = await import('esbuild')

      const result = await transform(code, {
        loader: file.endsWith('x') ? 'tsx' : 'ts',
        sourcefile: file,
        sourcemap: 'external',
        format: 'esm',
        // Below `esnext` on purpose: esbuild passes a decorator through untouched when asked for the
        // latest syntax, and the runtime cannot parse it. ES2022 keeps class fields and static
        // blocks as written and lowers the one thing Node does not yet run.
        target: 'es2022',
        // JSX is not this plugin's business: the bundler compiles it, and knows the project's runtime.
        jsx: 'preserve',
        ...decoratorSemantics
      })

      return { code: result.code, map: result.map }
    }
  }
}

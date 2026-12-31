import builtins from 'node:module'
import { defineConfig, type UserConfigFnObject } from 'vite'
import babel from 'vite-plugin-babel'
import browserslist from 'browserslist'
import react from '@vitejs/plugin-react'
import { onwarnSkipVendorCycles } from '@stone-js/cli'

/**
 * The default browser targets.
 *
 * Used when the application does not define a browserslist configuration.
 * Covers all browsers supporting native ES modules (Safari 11+, iOS 11+, etc.),
 * which is the minimum required by Vite anyway.
 */
export const DEFAULT_BROWSER_TARGETS = 'defaults and fully supports es6-module'

/**
 * The default esbuild output target for client bundles.
 *
 * ES2018 guarantees no static class blocks, no optional chaining,
 * no nullish coalescing and no class fields in the final output.
 * Server (SSR) builds override this with a Node target.
 */
export const DEFAULT_CLIENT_BUILD_TARGET = 'es2018'

/**
 * The server renderer of React, as it sits in `node_modules` (`react-dom/server.browser.js` and the
 * `react-dom/cjs/react-dom-server*` files it loads).
 */
const SERVER_RENDERER = /react-dom[\\/](?:server|cjs[\\/]react-dom-server)/

/**
 * Resolves the browser targets for Babel.
 *
 * Reads the application's browserslist configuration (.browserslistrc
 * or the "browserslist" field in package.json) when present,
 * and falls back to safe defaults otherwise.
 *
 * @returns The browser targets.
 */
export const resolveBrowserTargets = (): string | string[] => {
  return browserslist.loadConfig({ path: process.cwd() }) ?? DEFAULT_BROWSER_TARGETS
}

/**
 * The Vite configuration.
 */
export const viteConfig: UserConfigFnObject = defineConfig(() => {
  const targets = resolveBrowserTargets()

  return {
    plugins: [
      react({
        babel: {
          presets: [
            ['@babel/preset-env', {
              targets,
              bugfixes: true,
              modules: false,
              useBuiltIns: false
            }],
            '@babel/preset-typescript'
          ],
          plugins: [
            ['@babel/plugin-proposal-decorators', { version: '2023-11' }],
            '@babel/plugin-transform-class-static-block',
            '@babel/plugin-transform-class-properties',
            '@babel/plugin-transform-private-methods'
          ]
        }
      }),
      babel({
        // `include`/`exclude` replace the deprecated `filter` option (vite-plugin-babel >= 1.7).
        include: /\.[tj]sx?$/,
        exclude: /node_modules/,
        babelConfig: {
          babelrc: false,
          configFile: false,
          presets: [
            ['@babel/preset-env', {
              targets,
              bugfixes: true,
              modules: false,
              useBuiltIns: false
            }],
            '@babel/preset-typescript'
          ],
          plugins: [
            ['@babel/plugin-proposal-decorators', { version: '2023-11' }],
            '@babel/plugin-transform-class-static-block',
            '@babel/plugin-transform-class-properties',
            '@babel/plugin-transform-private-methods'
          ]
        }
      })
    ],

    build: {
      target: DEFAULT_CLIENT_BUILD_TARGET,
      // React + the framework's browser runtime legitimately land around ~170 kB gzip in one
      // vendor chunk, which trips Vite's default 500 kB (pre-gzip) warning without being a real
      // problem. Raise the threshold rather than over-splitting a bundle the browser caches once.
      chunkSizeWarningLimit: 900,
      rollupOptions: {
        external: [...builtins.builtinModules, /node:/],
        // `ssr.noExternal` bundles every dependency into the server build, so a dependency's own
        // cycles surface here as warnings the user cannot act on (the MCP SDK pulls zod and
        // zod-to-json-schema, which alone emit around twenty lines). Silence those, keep the rest.
        onwarn: onwarnSkipVendorCycles,
        output: {
          manualChunks: (id) => {
            // The server renderer of React is loaded on demand, when a page is rendered to a string,
            // which a browser never does. Left out of `vendor` it stays a chunk of its own, that the page
            // does not load; put in `vendor` it would be in the first file every visitor downloads.
            if (id.includes('node_modules') && !SERVER_RENDERER.test(id)) {
              return 'vendor'
            }
          }
        }
      }
    },

    ssr: {
      noExternal: true,
      external: undefined
    },

    resolve: {
      conditions: ['browser', 'import', 'default'],
      extensions: ['.js', '.mjs', '.ts', '.jsx', '.mjsx', '.tsx', '.json']
    }
  }
})

/**
 * The default export, so the same module is a complete Vite configuration file: `stone export vite`
 * writes the built module as `vite.config.*`, and Vite reads the default export of that file.
 */
export default viteConfig

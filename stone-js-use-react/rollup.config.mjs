import multi from '@rollup/plugin-multi-entry'
import commonjs from '@rollup/plugin-commonjs'
import typescript from '@rollup/plugin-typescript'
import nodeResolve from '@rollup/plugin-node-resolve'
import nodeExternals from 'rollup-plugin-node-externals'
import { createRollupConfig } from '../rollup.config.base.mjs'

export default createRollupConfig({
  multi,
  commonjs,
  typescript,
  nodeResolve,
  nodeExternals,
  extensions: ['.js', '.jsx', '.ts', '.tsx', '.mjs'],
  builds: [
    // `options/InternalUseReactBlueprint` is the object the browser and the server variants complete
    // and hand out as `useReactBlueprint`: shared by both, owned by neither entry point, public in none.
    {
      input: ['src/**/*.{ts,tsx}', '!src/server/**/*', '!src/cli/**/*', '!src/testing/**/*', '!src/options/InternalUseReactBlueprint.ts'],
      file: 'dist/browser.js'
    },
    {
      input: ['src/**/*.{ts,tsx}', '!src/browser/**/*', '!src/cli/**/*', '!src/testing/**/*', '!src/options/InternalUseReactBlueprint.ts'],
      file: 'dist/index.js',
      barrel: { exclude: ['server/', 'cli/', 'testing/', 'options/InternalUseReactBlueprint'] }
    },
    // The build-time plugin (`./cli`). Never part of the runtime bundles: it reads the filesystem
    // and drives Vite, and a browser has no business seeing either. `multiEntry: false` because
    // auto-discovery reads this bundle's default export.
    { input: ['src/cli/index.ts'], file: 'dist/cli.js', multiEntry: false },
    // The Vite configuration, on its own and with a default export: `stone export vite` writes this
    // file into the application as `vite.config.*`. It is read from disk, never imported, so no
    // `exports` entry names it.
    { input: ['src/cli/vite-config.ts'], file: 'dist/vite.config.js', multiEntry: false },
    // The test entry (`./testing`). Never part of the runtime bundles either: it imports Testing Library
    // and the test harness, which an application has no business shipping.
    { input: ['src/testing/index.ts'], file: 'dist/testing.js', multiEntry: false }
  ]
})

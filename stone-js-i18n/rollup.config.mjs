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
  builds: [
    // The agnostic runtime (`.`): never includes the build-time CLI plugin, nor the React hook.
    { input: ['src/**/*.ts', '!src/cli.ts', '!src/react.ts'], file: 'dist/index.js', barrel: { exclude: ['cli', 'react'] } },
    // The build-time CLI plugin (`./cli`) — build-only, kept out of the runtime bundle.
    // `multiEntry: false` because auto-discovery reads this bundle's DEFAULT export, and
    // multi-entry re-exports named exports only, which silently disabled the whole plugin.
    { input: ['src/cli.ts'], file: 'dist/cli.js', multiEntry: false },
    // The React hook (`./react`): its own entry so the runtime never loads React. It reaches the
    // service through the container of the render, so it needs no code from the runtime bundle (its
    // only import from the module is a type) and the two bundles share no state.
    { input: ['src/react.ts'], file: 'dist/react.js', multiEntry: false }
  ]
})

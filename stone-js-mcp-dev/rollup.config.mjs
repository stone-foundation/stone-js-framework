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
    // Node build: the full module (CLI command, MCP server, introspection, fs). Excludes the
    // browser stubs; the public `dist/index.d.ts` barrel is emitted here.
    // `src/assistants` is the machinery behind `stone mcp --init <assistant>`: the command bundles
    // it, and nothing else is meant to call it, so it is neither an entry nor on the barrel.
    {
      input: ['src/**/*.ts', '!src/cli.ts', '!src/assistants/**', '!src/browser/**/*'],
      file: 'dist/index.js',
      barrel: { exclude: ['cli', 'assistants/', 'browser/'] }
    },
    // The browser entry (`browser` condition of `.`): inert stand-ins for the few names an application's
    // own modules can reach, so no Node code of this package enters a page. It is its own build and its
    // own input on purpose. Excluding files from the input of the Node build does not keep them out of a
    // bundle: Rollup follows the imports, so a stub that imported a Node file would carry it along.
    { input: ['src/browser/**/*.ts'], file: 'dist/browser.js' },
    // The build-time CLI plugin (`./cli`): it participates in the build, so it never belongs to the
    // runtime bundle an application ships.
    // `multiEntry: false` because auto-discovery reads this bundle's DEFAULT export, and
    // multi-entry re-exports named exports only, which silently disables the whole plugin.
    { input: ['src/cli.ts'], file: 'dist/cli.js', multiEntry: false }
  ]
})

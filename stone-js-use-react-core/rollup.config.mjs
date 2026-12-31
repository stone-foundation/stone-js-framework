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
  // `.tsx` as well as `.ts`: the default input is `src/**/*.ts`, which left `StoneClient`, `StonePage`
  // and `StoneServer` in the declarations and out of the bundle (types, but `undefined` at run time).
  builds: [{ input: 'src/**/*.{ts,tsx}', file: 'dist/index.js', barrel: {} }]
})

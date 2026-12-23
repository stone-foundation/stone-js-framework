import { createVitestConfig } from '../vitest.config.base.mjs'

const base = createVitestConfig(import.meta.url)

/**
 * The tests boot real Stone.js applications, which are decorated classes, and the project's own
 * checker settings do not reach this runner: esbuild has to be told to emit the decorator form the
 * framework runs on (TC39 2023-11), the same two options `stone test` and `@stone-js/testing/vitest`
 * write.
 */
export default {
  ...base,
  esbuild: { tsconfigRaw: { compilerOptions: { experimentalDecorators: false, useDefineForClassFields: true } } }
}

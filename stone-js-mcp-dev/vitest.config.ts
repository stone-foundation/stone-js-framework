import { configDefaults } from 'vitest/config'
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
  // The recipes that show test files are written here while the suite runs; they are imported by it, not run on their own.
  test: { ...base.test, exclude: [...configDefaults.exclude, '**/.skill-recipes/**'] },
  esbuild: { tsconfigRaw: { compilerOptions: { experimentalDecorators: false, useDefineForClassFields: true } } }
}

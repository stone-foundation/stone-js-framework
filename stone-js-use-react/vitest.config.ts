import { mergeConfig } from 'vitest/config'
import { decoratorSemantics } from '@stone-js/testing/vitest'
import { createVitestConfig } from '../vitest.config.base.mjs'

// `tsconfig.json` sets `experimentalDecorators` because the published decorator signatures are
// legacy-shaped, which is what the type checker wants. The tests that boot a decorated fixture
// application run on the real 2023-11 semantics, so the runner is told so.
export default mergeConfig(
  createVitestConfig(import.meta.url, { environment: 'jsdom', coverageInclude: ['src/**/*.ts', 'src/**/*.tsx'], thresholds: { statements: 97, branches: 97, functions: 97, lines: 97 } }),
  { esbuild: decoratorSemantics }
)

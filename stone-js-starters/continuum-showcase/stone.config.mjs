import { fileURLToPath } from 'node:url'
import { defineBuilderConfig } from '@stone-js/cli'

/**
 * The static-asset import aliases of the showcase, stated once.
 *
 * The build reads them as `assets` and turns each one into a Vite `resolve.alias`. The test runner
 * is a separate Vite instance that does not read `assets`, so the same table is handed to it below.
 * Without that, `import logo from '@img/logo.svg'` resolves in `stone build` and fails in `stone test`
 * with "Cannot find package '@img/logo.svg'".
 */
const assets = {
  dir: 'assets',
  aliases: {
    '@assets': '',
    '@img': 'images',
    '@css': 'css'
  }
}

/**
 * Each alias as an absolute path under `assets.dir`, the way the build resolves it.
 */
const testAliases = Object.fromEntries(
  Object.entries(assets.aliases).map(([alias, folder]) => [
    alias,
    fileURLToPath(new URL(`./${assets.dir}${folder === '' ? '' : `/${folder}`}`, import.meta.url))
  ])
)

/**
 * Build and test configuration for the showcase.
 *
 * - `target: 'react'` + `rendering: 'ssr'` exercises the server-rendered head pipeline.
 * - `assets` enables the `@img` / `@css` / `@assets` import aliases used in components.
 * - `test.vitest.alias` gives `stone test` the same aliases, so the suite boots the real pages.
 */
export default defineBuilderConfig({
  target: 'react',
  rendering: 'ssr',
  assets,
  test: {
    vitest: { alias: testAliases }
  }
})

// @vitest-environment node
import builtins from 'module'
import { viteConfig as getViteConfig } from '../../src/cli/vite-config'

vi.mock('vite-plugin-babel', () => ({
  default: vi.fn(v => v)
}))

describe('viteConfig', () => {
  let viteConfig: any

  beforeEach(() => {
    viteConfig = getViteConfig({ command: 'build', mode: 'development' })
  })

  it('should export a valid Vite config object', () => {
    expect(viteConfig).toBeDefined()
    expect(viteConfig.plugins).toBeInstanceOf(Array)
    expect(viteConfig.plugins.length).toBe(2)

    // Plugin 1: @vitejs/plugin-react
    const reactPlugin = viteConfig.plugins[0][0]
    expect(typeof reactPlugin).toBe('object')
    expect(reactPlugin).toHaveProperty('name')

    // Plugin 2: vite-plugin-babel (include/exclude replace the deprecated filter option)
    const babelPlugin = viteConfig.plugins[1]
    expect(typeof babelPlugin).toBe('object')
    expect(babelPlugin.include.test('/src/file.js')).toBe(true)
    expect(babelPlugin.include.test('/src/file.tsx')).toBe(true)
    expect(babelPlugin.include.test('/src/style.css')).toBe(false)
    expect(babelPlugin.exclude.test('/node_modules/react/index.js')).toBe(true)

    // Build config
    expect(viteConfig.build?.target).toBe('es2018')
    expect(viteConfig.build?.rollupOptions?.external).toContain('fs') // from builtins
    expect(viteConfig.build?.rollupOptions?.output?.manualChunks?.('node_modules/react')).toBe('vendor')
    expect(viteConfig.build?.rollupOptions?.output?.manualChunks?.('src/main.ts')).toBeUndefined()
    // The server renderer is not part of the chunk every page loads.
    const chunkOf = viteConfig.build?.rollupOptions?.output?.manualChunks as (id: string) => string | undefined
    expect(chunkOf('/p/node_modules/.pnpm/react-dom@19.3.1/node_modules/react-dom/server.browser.js')).toBeUndefined()
    expect(chunkOf('\0/p/node_modules/react-dom/cjs/react-dom-server.browser.production.js?commonjs-module')).toBeUndefined()
    expect(chunkOf('/p/node_modules/react-dom/client.js')).toBe('vendor')

    // SSR config
    expect(viteConfig.ssr).toEqual({
      noExternal: true,
      external: undefined
    })

    // Resolve config
    expect(viteConfig.resolve?.extensions).toContain('.tsx')
    expect(viteConfig.resolve?.extensions).toContain('.mjsx')

    // Esbuild config
    // expect(viteConfig.esbuild?.jsxInject).toBe('import React from \'react\'')
  })

  it('should match all expected extensions', () => {
    const expected = ['.js', '.mjs', '.ts', '.jsx', '.mjsx', '.tsx', '.json']
    expect(viteConfig.resolve?.extensions).toEqual(expected)
  })

  it('should contain all Node.js built-ins and node: regex in external', () => {
    const external = viteConfig.build?.rollupOptions?.external
    for (const mod of builtins.builtinModules) {
      expect(external).toContain(mod)
    }
    expect(external.some((e: unknown) => e instanceof RegExp && e.toString() === '/node:/')).toBe(true)
  })
})

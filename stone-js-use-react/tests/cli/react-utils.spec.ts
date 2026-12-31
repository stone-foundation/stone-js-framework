// @vitest-environment node
import {
  getViteConfig,
  globDirectory,
  runDevServer,
  runPreviewServer,
  generateImperativeLazyPages,
  generateDeclarativeLazyPages
} from '../../src/cli/react-utils'
import { existsSync } from 'fs'
import { getMetadata } from '@stone-js/core'
import { getStoneBuilderConfig } from '@stone-js/cli'
import { loadConfigFromFile, preview, createServer } from 'vite'

/* eslint-disable @typescript-eslint/no-extraneous-class */

vi.mock('fs', async () => ({
  existsSync: vi.fn()
}))

vi.mock('vite', async () => ({
  preview: vi.fn(),
  defineBuilderConfig: vi.fn(),
  mergeConfig: vi.fn((a, b) => ({ ...a, ...b })),
  createServer: vi.fn(),
  loadConfigFromFile: vi.fn()
}))

vi.mock('../../src/cli/vite-config', async () => ({
  viteConfig: vi.fn().mockImplementation(({ command, mode }) => ({
    command,
    mode
  }))
}))

vi.mock('../../src/cli/RemoveImportsVitePlugin', async () => ({
  removeImportsVitePlugin: vi.fn().mockImplementation(() => 'plugin')
}))

// A partial mock: only the build configuration is stubbed, the rest of the CLI stays real.
vi.mock('@stone-js/cli', async (mod) => ({
  ...(await mod<Record<string, unknown>>()),
  getStoneBuilderConfig: vi.fn().mockResolvedValue({
    server: { printUrls: true },
    browser: { excludedModules: ['a'] },
    vite: { foo: 'bar' }
  })
}))

vi.mock('@stone-js/filesystem', async () => ({
  basePath: vi.fn((...args) => args.join('/')),
  buildPath: vi.fn(() => '/build'),
  distPath: vi.fn(() => '/dist')
}))

vi.mock('@stone-js/core', async () => {
  const actual = await vi.importActual<any>('@stone-js/core')
  return {
    ...actual,
    getMetadata: vi.fn(() => ({})),
    isNotEmpty: vi.fn((val) => Object.keys(val ?? {}).length > 0),
    isObjectLikeModule: vi.fn((val) => typeof val === 'object' && !Array.isArray(val))
  }
})

describe('getViteConfig', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('loads config.ts if exists', async () => {
    vi.mocked(existsSync).mockImplementation((path: any) => path.includes('.ts'))
    vi.mocked(loadConfigFromFile).mockResolvedValueOnce({ config: { loaded: true } } as any)

    const result = await getViteConfig('serve', 'development')
    expect(result).toEqual(expect.objectContaining({ loaded: true, foo: 'bar' }))
  })

  it('loads config.js if .ts not exists', async () => {
    vi.mocked(existsSync).mockImplementation((path: any) => path.includes('.js'))
    vi.mocked(loadConfigFromFile).mockResolvedValueOnce({ config: { js: true } } as any)

    const result = await getViteConfig('build', 'production')
    expect(result).toEqual(expect.objectContaining({ js: true, foo: 'bar' }))
  })

  it('loads config.mjs as fallback', async () => {
    vi.mocked(existsSync).mockImplementation((path: any) => path.includes('.mjs'))
    vi.mocked(loadConfigFromFile).mockResolvedValueOnce({ config: { mjs: true } } as any)

    const result = await getViteConfig('serve', 'production')
    expect(result).toEqual(expect.objectContaining({ mjs: true, foo: 'bar' }))
  })

  it('falls back to default viteConfig', async () => {
    vi.mocked(existsSync).mockReturnValue(false)
    vi.mocked(getStoneBuilderConfig).mockResolvedValue({
      server: {},
      browser: { excludedModules: ['a'] }
    } as any)
    const result = await getViteConfig('serve', 'development')
    expect(result).toEqual(expect.objectContaining({ command: 'serve', mode: 'development' }))
  })
})

describe('runDevServer', () => {
  it('starts dev server with printUrls', async () => {
    const listen = vi.fn()
    const printUrls = vi.fn()
    const bindCLIShortcuts = vi.fn()
    vi.mocked(createServer).mockResolvedValueOnce({ listen, printUrls, bindCLIShortcuts, watcher: { add: vi.fn() } } as any)

    const server = await runDevServer()
    expect(listen).toHaveBeenCalled()
    expect(printUrls).toHaveBeenCalled()
    expect(bindCLIShortcuts).toHaveBeenCalledWith({ print: true })
    expect(server).toEqual(expect.objectContaining({ listen }))
  })

  it('starts dev server with printUrls when excludedModules is empty', async () => {
    const listen = vi.fn()
    const printUrls = vi.fn()
    const bindCLIShortcuts = vi.fn()
    vi.mocked(createServer).mockResolvedValueOnce({ listen, printUrls, bindCLIShortcuts, watcher: { add: vi.fn() } } as any)
    vi.mocked(getStoneBuilderConfig).mockResolvedValue({
      server: {},
      browser: {}
    } as any)

    const server = await runDevServer()
    expect(listen).toHaveBeenCalled()
    expect(printUrls).toHaveBeenCalled()
    expect(bindCLIShortcuts).toHaveBeenCalledWith({ print: true })
    expect(server).toEqual(expect.objectContaining({ listen }))
  })
})

describe('runPreviewServer', () => {
  it('starts preview server with printUrls', async () => {
    const printUrls = vi.fn()
    const bindCLIShortcuts = vi.fn()
    vi.mocked(preview).mockResolvedValueOnce({ printUrls, bindCLIShortcuts } as any)
    vi.mocked(getStoneBuilderConfig).mockResolvedValue({
      server: {},
      browser: { excludedModules: ['a'] },
      vite: { foo: 'bar' }
    } as any)

    const server = await runPreviewServer()
    expect(printUrls).toHaveBeenCalled()
    expect(bindCLIShortcuts).toHaveBeenCalledWith({ print: true })
    expect(server).toEqual(expect.objectContaining({ printUrls }))
  })

  it('starts preview server with no printUrls', async () => {
    const printUrls = vi.fn()
    const bindCLIShortcuts = vi.fn()
    vi.mocked(preview).mockResolvedValueOnce({ printUrls, bindCLIShortcuts } as any)
    vi.mocked(getStoneBuilderConfig).mockResolvedValue({
      server: { printUrls: false },
      browser: { excludedModules: ['a'] },
      vite: { foo: 'bar' }
    } as any)

    const server = await runPreviewServer()
    expect(printUrls).not.toHaveBeenCalled()
    expect(bindCLIShortcuts).not.toHaveBeenCalled()
    expect(server).toEqual(expect.objectContaining({ printUrls }))
  })
})

describe('globDirectory', () => {
  it('is the folder a glob pattern starts from', () => {
    expect(globDirectory('app/**/*.{ts,tsx,js,jsx,mjs}')).toBe('app')
    expect(globDirectory('app/*.ts')).toBe('app')
    expect(globDirectory('src/modules/**/*.ts')).toBe('src/modules')
    expect(globDirectory('src/{a,b}/*.ts')).toBe('src')
    expect(globDirectory('src/modules/index.ts')).toBe('src/modules')
  })

  it('is the project itself when the pattern starts with a pattern or names no folder', () => {
    expect(globDirectory('**/*.ts')).toBe('.')
    expect(globDirectory('*.ts')).toBe('.')
    expect(globDirectory('index.ts')).toBe('.')
  })
})

describe('runDevServer, over the application folder', () => {
  const server = (): { add: ReturnType<typeof vi.fn>, started: any } => {
    const add = vi.fn()
    return { add, started: { listen: vi.fn(), printUrls: vi.fn(), bindCLIShortcuts: vi.fn(), watcher: { add } } }
  }

  it('watches app/, where a new page is added, by default', async () => {
    const { add, started } = server()
    vi.mocked(createServer).mockResolvedValueOnce(started)
    vi.mocked(getStoneBuilderConfig).mockResolvedValue({ server: {}, browser: {} } as any)

    await runDevServer()

    expect(add).toHaveBeenCalledWith('app')
  })

  it('watches the folder the application is configured to live in', async () => {
    const { add, started } = server()
    vi.mocked(createServer).mockResolvedValueOnce(started)
    vi.mocked(getStoneBuilderConfig).mockResolvedValue({ server: {}, browser: {}, input: { all: 'src/**/*.ts' } } as any)

    await runDevServer()

    expect(add).toHaveBeenCalledWith('src')
  })
})

describe('runDevServer, quietly', () => {
  it('starts the dev server without printing URLs or binding shortcuts when the project turned that off', async () => {
    const listen = vi.fn()
    const printUrls = vi.fn()
    const bindCLIShortcuts = vi.fn()
    vi.mocked(createServer).mockResolvedValueOnce({ listen, printUrls, bindCLIShortcuts, watcher: { add: vi.fn() } } as any)
    vi.mocked(getStoneBuilderConfig).mockResolvedValue({ server: { printUrls: false }, browser: {} } as any)

    await runDevServer()

    expect(listen).toHaveBeenCalled()
    expect(printUrls).not.toHaveBeenCalled()
    expect(bindCLIShortcuts).not.toHaveBeenCalled()
  })
})

describe('generateDeclarativeLazyPages', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns layout metadata', () => {
    vi.mocked(getMetadata)
      .mockReturnValueOnce(null)
      .mockReturnValueOnce({ name: 'default' })
    const result = generateDeclarativeLazyPages(class {}, 'some/path', 'Layout')
    expect(result.layouts.default.lazy).toBe(true)
  })

  it('returns layout metadata (default)', () => {
    vi.mocked(getMetadata)
      .mockReturnValueOnce(null)
      .mockReturnValueOnce({ invalid: '' })
    const result = generateDeclarativeLazyPages(class {}, 'some/path', 'Layout')
    expect(result.layouts.default.lazy).toBe(true)
  })

  it('returns error page metadata', () => {
    vi.mocked(getMetadata)
      .mockReturnValueOnce(null)
      .mockReturnValueOnce(null)
      .mockReturnValueOnce({ error: 'notFound' })
    const result = generateDeclarativeLazyPages(class {}, 'error/path', 'Error')
    expect(result.errorPages.notFound.lazy).toBe(true)
  })

  it('returns error page metadata (default)', () => {
    vi.mocked(getMetadata)
      .mockReturnValueOnce(null)
      .mockReturnValueOnce(null)
      .mockReturnValueOnce({ invalid: 'notFound' })
    const result = generateDeclarativeLazyPages(class {}, 'error/path', 'Error')
    expect(result.errorPages.default.lazy).toBe(true)
  })

  it('returns adapter error page metadata', () => {
    vi.mocked(getMetadata)
      .mockReturnValueOnce(null)
      .mockReturnValueOnce(null)
      .mockReturnValueOnce(null)
      .mockReturnValueOnce({ error: 'badRequest' })
    const result = generateDeclarativeLazyPages(class {}, 'error/path', 'Error')
    expect(result.adapterErrorPages.badRequest.lazy).toBe(true)
  })

  it('returns adapter error page metadata (default)', () => {
    vi.mocked(getMetadata)
      .mockReturnValueOnce(null)
      .mockReturnValueOnce(null)
      .mockReturnValueOnce(null)
      .mockReturnValueOnce({ invalid: 'badRequest' })
    const result = generateDeclarativeLazyPages(class {}, 'error/path', 'Error')
    expect(result.adapterErrorPages.default.lazy).toBe(true)
  })

  it('finds nothing to make lazy in a module that declares nothing', () => {
    vi.mocked(getMetadata).mockReturnValue(undefined)

    const result = generateDeclarativeLazyPages(class {}, 'some/path', 'Nothing')

    expect(result).toEqual({ definitions: [], layouts: {}, errorPages: {}, adapterErrorPages: {} })
  })

  it('returns page definition', () => {
    vi.mocked(getMetadata)
      .mockReturnValueOnce({ handler: {} })

    const result: any = generateDeclarativeLazyPages(class {}, 'page/path', 'Page')
    expect(result.definitions).toHaveLength(1)
    expect(result.definitions[0].handler.lazy).toBe(true)
  })
})

describe('generateImperativeLazyPages', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('finds nothing to make lazy in a module that declares no view', () => {
    const result = generateImperativeLazyPages({ stone: {} } as any, 'lazy/path', 'Nothing')

    expect(result).toEqual({ definitions: [], layouts: {}, errorPages: {}, adapterErrorPages: {} })
  })

  it('skips an entry that is empty instead of making it lazy', () => {
    const layouts: any = generateImperativeLazyPages({ stone: { useReact: { layouts: { gone: null, kept: { a: 1 } } } } } as any, 'p', 'K')
    const errorPages: any = generateImperativeLazyPages({ stone: { useReact: { errorPages: { gone: null, kept: { a: 1 } } } } } as any, 'p', 'K')
    const adapterErrorPages: any = generateImperativeLazyPages({ stone: { useReact: { adapterErrorPages: { gone: null, kept: { a: 1 } } } } } as any, 'p', 'K')

    expect(Object.keys(layouts.layouts)).toEqual(['kept'])
    expect(Object.keys(errorPages.errorPages)).toEqual(['kept'])
    expect(Object.keys(adapterErrorPages.adapterErrorPages)).toEqual(['kept'])
  })

  it('skips a route definition that is empty, and a router with no definitions', () => {
    const withGap: any = generateImperativeLazyPages({ stone: { router: { definitions: [null, { handler: {} }] } } } as any, 'p', 'K')
    const withoutAny: any = generateImperativeLazyPages({ stone: { router: { definitions: [] } } } as any, 'p', 'K')

    expect(withGap.definitions).toHaveLength(1)
    expect(withoutAny.definitions).toHaveLength(0)
  })

  it('handles layout modules', () => {
    const blueprint: any = { stone: { useReact: { layouts: { default: { test: true } } } } }
    const result = generateImperativeLazyPages(blueprint, 'lazy/path', 'Layout')
    expect(result.layouts.default.lazy).toBe(true)
  })

  it('handles error pages', () => {
    const blueprint: any = { stone: { useReact: { errorPages: { notFound: { code: 404 } } } } }
    const result = generateImperativeLazyPages(blueprint, 'lazy/path', 'Error')
    expect(result.errorPages.notFound.lazy).toBe(true)
  })

  it('handles adapter error pages', () => {
    const blueprint: any = { stone: { useReact: { adapterErrorPages: { boom: { code: 500 } } } } }
    const result = generateImperativeLazyPages(blueprint, 'lazy/path', 'Error')
    expect(result.adapterErrorPages.boom.lazy).toBe(true)
  })

  it('handles router definitions', () => {
    const blueprint: any = {
      stone: {
        router: {
          definitions: [{ handler: {} }]
        }
      }
    }
    const result: any = generateImperativeLazyPages(blueprint, 'route/path', 'MyPage')
    expect(result.definitions).toHaveLength(1)
    expect(result.definitions[0].handler.lazy).toBe(true)
  })
})

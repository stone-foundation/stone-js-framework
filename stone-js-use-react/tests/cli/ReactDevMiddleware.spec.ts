// @vitest-environment node
import fsExtra from 'fs-extra'
import { existsSync as fileExists } from 'node:fs'
import { build as viteBuild } from 'vite'
import { generatePublicEnvironmentsFile, isSSR, isTypescriptApp, setCache } from '@stone-js/cli'
import { reactClientEntryPointTemplate, reactConsoleEntryPointTemplate, viteDevServerTemplate } from '../../src/cli/stubs'
import { GenerateEntryPointFileMiddleware, BuildConsoleAppMiddleware, GenerateDevHtmlTemplateFileMiddleware, GenerateDevServerMiddleware, GenerateSsrDevEntryFileMiddleware, GeneratePublicEnvFileDevMiddleware, GenerateReactConsoleFileMiddleware } from '../../src/cli/ReactDevMiddleware'

const { outputFileSync, existsSync, readFileSync, removeSync } = fsExtra

vi.mock('fs-extra', async () => {
  return {
    default: {
      outputFileSync: vi.fn(),
      existsSync: vi.fn(),
      readFileSync: vi.fn(),
      removeSync: vi.fn()
    }
  }
})

// The entry stylesheet's presence is read from the disk, as `node:fs` sees it.
vi.mock('node:fs', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  existsSync: vi.fn().mockReturnValue(false)
}))

vi.mock('@stone-js/filesystem', async () => ({
  basePath: vi.fn((p?: string) => `/base/${p ?? ''}`),
  buildPath: vi.fn((p?: string) => `/build/${p ?? ''}`)
}))

vi.mock('../../src/cli/stubs', async (importOriginal) => ({
  // The real glob constants: a mock that omitted them let the entry generator fall back to whatever
  // the mock returned, which is how a pattern could change without a single test noticing.
  ...(await importOriginal<Record<string, unknown>>()),
  reactClientEntryPointTemplate: vi.fn().mockReturnValue('// client'),
  reactHtmlEntryPointTemplate: vi.fn().mockReturnValue('<html><!--main-js--><!--main-css--></html>'),
  reactConsoleEntryPointTemplate: vi.fn().mockReturnValue('// console'),
  viteDevServerTemplate: vi.fn().mockReturnValue('// server')
}))

// A partial mock: only the helpers this middleware reads are stubbed. The rest of the CLI's
// surface stays real, because the module under test also imports `ConsoleContext` from it.
vi.mock('@stone-js/cli', async (mod) => ({
  ...(await mod<Record<string, unknown>>()),
  isTypescriptApp: vi.fn().mockReturnValue(true),
  isSSR: vi.fn().mockReturnValue(false),
  generatePublicEnvironmentsFile: vi.fn().mockReturnValue(true),
  setCache: vi.fn()
}))

vi.mock('../../src/cli/react-utils', async () => ({
  getViteConfig: vi.fn().mockResolvedValue({ test: true })
}))

vi.mock('vite', async () => ({
  build: vi.fn(),
  mergeConfig: vi.fn((a, b) => ({ ...a, ...b }))
}))

const createContext = (blueprintValues: any = {}): any => ({
  blueprint: {
    get: vi.fn((key, fallback) => blueprintValues[key] ?? fallback),
    setIf: vi.fn()
  },
  event: {}
})

const next = vi.fn(async (ctx) => ctx)

describe('ReactDevMiddleware', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(isTypescriptApp).mockReturnValue(true)
    vi.mocked(isSSR).mockReturnValue(false)
    vi.mocked(fileExists).mockReturnValue(false)
  })

  it('should run GenerateEntryPointFileMiddleware', async () => {
    vi.mocked(existsSync).mockReturnValue(false)

    const context: any = createContext({ 'stone.builder.input.all': 'app/**/*' })

    await GenerateEntryPointFileMiddleware(context, next)

    expect(reactClientEntryPointTemplate).toHaveBeenCalled()
    expect(outputFileSync).toHaveBeenCalledWith(
      '/build/index.ts',
      expect.stringContaining('// client'),
      'utf-8'
    )
    expect(next).toHaveBeenCalled()
  })

  it('should run GenerateEntryPointFileMiddleware for JavaScript', async () => {
    vi.mocked(existsSync).mockReturnValue(true)
    vi.mocked(isTypescriptApp).mockReturnValue(false)
    vi.mocked(readFileSync).mockReturnValue('// User file content')

    const context: any = createContext({ 'stone.builder.input.all': 'app/**/*' })

    await GenerateEntryPointFileMiddleware(context, next)

    expect(readFileSync).toHaveBeenCalled()
    expect(outputFileSync).toHaveBeenCalledWith(
      '/build/index.mjs',
      expect.stringContaining('// User file content'),
      'utf-8'
    )
    expect(next).toHaveBeenCalled()
  })

  it('should run GenerateDevHtmlTemplateFileMiddleware', async () => {
    vi.mocked(existsSync).mockReturnValue(false)

    const context: any = createContext({ 'stone.builder.input.mainCSS': '/assets/css/index.css' })

    await GenerateDevHtmlTemplateFileMiddleware(context, next)

    expect(outputFileSync).toHaveBeenCalledWith(
      '/build/index.html',
      expect.stringContaining('<html>'),
      'utf-8'
    )
  })

  it('should load the client from the root, because the document is served at any path', async () => {
    vi.mocked(existsSync).mockReturnValue(false)

    await GenerateDevHtmlTemplateFileMiddleware(createContext(), next)

    // No stylesheet in this application: no link either.
    expect(outputFileSync).toHaveBeenCalledWith('/build/index.html', '<html><script type="module" src="/index.ts"></script></html>', 'utf-8')
  })

  it('should link the entry stylesheet when the application has one', async () => {
    vi.mocked(existsSync).mockReturnValue(false)
    vi.mocked(fileExists).mockReturnValue(true)
    vi.mocked(isTypescriptApp).mockReturnValue(false)

    await GenerateDevHtmlTemplateFileMiddleware(createContext(), next)

    expect(outputFileSync).toHaveBeenCalledWith(
      '/build/index.html',
      '<html><script type="module" src="/index.mjs"></script><link rel="stylesheet" href="/base//assets/css/index.css" /></html>',
      'utf-8'
    )
  })

  it('should run GenerateDevHtmlTemplateFileMiddleware for JavaScript', async () => {
    vi.mocked(existsSync).mockReturnValue(true)
    vi.mocked(isTypescriptApp).mockReturnValue(false)
    vi.mocked(readFileSync).mockReturnValue('// User file content')

    const context: any = createContext({ 'stone.builder.input.mainCSS': '/assets/css/index.css' })

    await GenerateDevHtmlTemplateFileMiddleware(context, next)

    expect(outputFileSync).toHaveBeenCalledWith(
      '/build/index.html',
      expect.stringContaining('// User file content'),
      'utf-8'
    )
  })

  it('should run GeneratePublicEnvFileDevMiddleware', async () => {
    vi.mocked(readFileSync).mockReturnValue('<html><!--env-js--></html>')

    const context: any = createContext()

    await GeneratePublicEnvFileDevMiddleware(context, next)

    // The script is written where the build writes it, `env/` under the output folder, and the page
    // names the address the build names: `/env/environments.js`.
    expect(generatePublicEnvironmentsFile).toHaveBeenCalledWith(context.blueprint, '/build/env')
    expect(outputFileSync).toHaveBeenCalledWith(
      '/build/index.html',
      expect.stringContaining('<script src="/env/environments.js"></script>'),
      'utf-8'
    )
  })

  it('should run GeneratePublicEnvFileDevMiddleware when no env is defined', async () => {
    vi.mocked(readFileSync).mockReturnValue('<html><!--env-js--></html>')
    vi.mocked(generatePublicEnvironmentsFile).mockReturnValue(false)

    const context: any = createContext()

    await GeneratePublicEnvFileDevMiddleware(context, next)

    expect(outputFileSync).toHaveBeenCalledWith(
      '/build/index.html',
      expect.stringContaining('<html></html>'),
      'utf-8'
    )
  })

  it('should run GenerateDevServerMiddleware', async () => {
    const context: any = createContext()

    await GenerateDevServerMiddleware(context, next)

    expect(viteDevServerTemplate).toHaveBeenCalledWith('runDevServer')
    expect(outputFileSync).toHaveBeenCalledWith(
      '/build/server.mjs',
      '// server',
      'utf-8'
    )
  })

  it('should run the application itself under GenerateDevServerMiddleware when it has a server side', async () => {
    vi.mocked(isSSR).mockReturnValue(true)

    await GenerateDevServerMiddleware(createContext(), next)

    expect(viteDevServerTemplate).toHaveBeenCalledWith('runSsrDevServer')
  })

  describe('GenerateSsrDevEntryFileMiddleware', () => {
    it('should leave a client-only application alone', async () => {
      await GenerateSsrDevEntryFileMiddleware(createContext(), next)

      expect(outputFileSync).not.toHaveBeenCalled()
      expect(removeSync).not.toHaveBeenCalled()
      expect(next).toHaveBeenCalled()
    })

    it('should generate the server entry from the stub, with the dev template and the public folder', async () => {
      vi.mocked(isSSR).mockReturnValue(true)
      vi.mocked(existsSync).mockReturnValue(false)

      await GenerateSsrDevEntryFileMiddleware(createContext({ 'stone.builder.input.all': 'app/**/*' }), next)

      expect(removeSync).toHaveBeenCalledWith('/build/server.dev.mjs')
      expect(outputFileSync).toHaveBeenCalledTimes(1)

      const [path, content] = vi.mocked(outputFileSync).mock.calls[0] as unknown as [string, string, string]

      expect(path).toBe('/build/server.dev.ts')
      expect(content.startsWith("import { indexHtmlTemplate } from './template.dev.mjs';")).toBe(true)
      expect(content).toContain("import.meta.glob('../base/app/**/*'")
      expect(content).toContain("blueprint.setIf('stone.useReact.htmlTemplateContent', indexHtmlTemplate);")
      // The static files are the project's `public/` folder: the working directory is the project.
      expect(content).toContain('blueprint.setIf(\'stone.http.files.rootDir\', "/base/public");')
      // The URLs are printed by the first boot only, and the entry reads which boot it is.
      expect(content).toContain("blueprint.setIf('stone.adapter.printUrls', process.env.STONE_DEV_PRINT_URLS !== 'false')")
      expect(content).not.toMatch(/%(pattern|printUrls|blueprint)%/)
      expect(next).toHaveBeenCalled()
    })

    it('should honor the public folder the application configured', async () => {
      vi.mocked(isSSR).mockReturnValue(true)
      vi.mocked(existsSync).mockReturnValue(false)

      await GenerateSsrDevEntryFileMiddleware(createContext({ 'stone.builder.public': 'static' }), next)

      const [, content] = vi.mocked(outputFileSync).mock.calls[0] as unknown as [string, string, string]

      expect(content).toContain('"/base/static"')
    })

    it('should start from the application\'s own server file for JavaScript', async () => {
      vi.mocked(isSSR).mockReturnValue(true)
      vi.mocked(isTypescriptApp).mockReturnValue(false)
      vi.mocked(existsSync).mockReturnValue(true)
      vi.mocked(readFileSync).mockReturnValue("// custom server %pattern%\nconfigure(() => { // %blueprint%\n})\nprintUrls: '%printUrls%'")

      await GenerateSsrDevEntryFileMiddleware(createContext({ 'stone.builder.input.all': 'app/**/*' }), next)

      expect(readFileSync).toHaveBeenCalledWith('/base/server.mjs', 'utf-8')
      // One entry at a time: the other language's is not left behind for the runner to find.
      expect(removeSync).toHaveBeenCalledWith('/build/server.dev.ts')

      const [path, content] = vi.mocked(outputFileSync).mock.calls[0] as unknown as [string, string, string]

      expect(path).toBe('/build/server.dev.mjs')
      expect(content).toContain('// custom server ../base/app/**/*')
      expect(content).toContain("blueprint.setIf('stone.useReact.htmlTemplateContent', indexHtmlTemplate);")
      expect(content).toContain("printUrls: process.env.STONE_DEV_PRINT_URLS !== 'false'")
    })
  })

  it('should run GenerateReactConsoleFileMiddleware', async () => {
    vi.mocked(existsSync).mockReturnValue(false)

    const context: any = createContext({ 'stone.builder.input.all': 'app/**/*' })

    await GenerateReactConsoleFileMiddleware(context, next)

    expect(reactConsoleEntryPointTemplate).toHaveBeenCalled()
    expect(outputFileSync).toHaveBeenCalledWith(
      '/build/index.console.ts',
      expect.stringContaining('// console'),
      'utf-8'
    )
    expect(outputFileSync).toHaveBeenCalledWith(
      '/build/template.mjs',
      'export const template = ""',
      'utf-8'
    )
  })

  it('should run GenerateReactConsoleFileMiddleware for JavaScript', async () => {
    vi.mocked(existsSync).mockReturnValue(true)
    vi.mocked(isTypescriptApp).mockReturnValue(false)
    vi.mocked(readFileSync).mockReturnValue('// User file content')

    const context: any = createContext({ 'stone.builder.input.all': 'app/**/*' })

    await GenerateReactConsoleFileMiddleware(context, next)

    expect(readFileSync).toHaveBeenCalled()
    expect(outputFileSync).toHaveBeenCalledWith(
      '/build/index.console.mjs',
      expect.stringContaining('// User file content'),
      'utf-8'
    )
    expect(outputFileSync).toHaveBeenCalledWith(
      '/build/template.mjs',
      'export const template = ""',
      'utf-8'
    )
  })

  it('should run BuildConsoleAppMiddleware for TypeScript', async () => {
    const context: any = createContext({ 'stone.builder.input.all': 'app/**/*' })

    await BuildConsoleAppMiddleware(context, next)

    const config: any = vi.mocked(viteBuild).mock.calls[0][0]
    expect(config.build.ssr).toBe('/build/index.console.ts')
    expect(setCache).toHaveBeenCalledWith('app/**/*')
  })

  it('should run BuildConsoleAppMiddleware for JavaScript', async () => {
    vi.mocked(isTypescriptApp).mockReturnValue(false)
    const context: any = createContext({ 'stone.builder.input.all': 'app/**/*' })

    await BuildConsoleAppMiddleware(context, next)

    const config: any = vi.mocked(viteBuild).mock.calls[0][0]
    expect(config.build.ssr).toBe('/build/index.console.mjs')
    expect(setCache).toHaveBeenCalledWith('app/**/*')
  })
})

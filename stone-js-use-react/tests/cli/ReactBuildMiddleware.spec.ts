// @vitest-environment node
import * as vite from 'vite'
import fsExtra from 'fs-extra'
import * as globModule from 'glob'
import { existsSync } from 'node:fs'
import {
  BuildViewsMiddleware,
  BuildClientAppMiddleware,
  GenerateLazyPageMiddleware,
  BuildReactCleaningMiddleware,
  GenerateClientFileMiddleware,
  GenerateViewsIndexMiddleware,
  BuildReactServerAppMiddleware,
  GenerateIndexHtmlFileMiddleware,
  GeneratePublicEnvFileMiddleware,
  GenerateReactServerFileMiddleware,
  ReactSSGBuildMiddleware,
  stylesheetLink
} from '../../src/cli/ReactBuildMiddleware'
import { generateImperativeLazyPages, generateDeclarativeLazyPages } from '../../src/cli/react-utils'
import { stoneCliBlueprint, generatePublicEnvironmentsFile, isDeclarative, isLazyViews, isTypescriptApp, checkAppLevelDecoratorsInTsx } from '@stone-js/cli'

const { outputFileSync, moveSync, removeSync, readFileSync } = fsExtra

// The middleware imports `buildPath('tmp/viewsIndex.mjs')`, which the `@stone-js/filesystem` mock below
// makes `./build/tmp/viewsIndex.mjs`, relative to `src/cli/`. The file does not exist, so Vitest 4 keeps
// the id as the runner sees it, rooted at the package: `/src/cli/build/tmp/viewsIndex.mjs`.
vi.mock('/src/cli/build/tmp/viewsIndex.mjs', async () => ({
  views: {
    'ViewA.tsx': {
      default: stoneCliBlueprint
    },
    'ViewB.tsx': {
      NamedExport: {}
    }
  }
}))

vi.mock('fs-extra', async () => {
  return {
    default: {
      outputFileSync: vi.fn(),
      existsSync: vi.fn(),
      moveSync: vi.fn(),
      removeSync: vi.fn(),
      readFileSync: vi.fn().mockReturnValue('HTML_CONTENT')
    }
  }
})

vi.mock('node:fs', async () => ({
  existsSync: vi.fn().mockReturnValue(false)
}))

vi.mock('node:path', async () => ({
  relative: vi.fn().mockImplementation((_from, to) => to)
}))

vi.mock('glob', () => ({ glob: { sync: vi.fn() } }))

vi.mock('vite', async () => {
  const viteActual = await vi.importActual<typeof import('vite')>('vite')
  return {
    ...viteActual,
    build: vi.fn(),
    mergeConfig: vi.fn((a, b) => ({ ...a, ...b }))
  }
})

vi.mock('@stone-js/filesystem', async () => ({
  buildPath: (p: string) => `./build/${p}`,
  basePath: (p: string) => `./base/${p}`,
  distPath: (p: string) => `./dist/${p ?? ''}`
}))

// A partial mock: `applyPluginInjections` and `RunStonePluginsBundleMiddleware` must stay real,
// so only the predicates this middleware branches on are stubbed.
vi.mock('@stone-js/cli', async (mod) => ({
  ...(await mod<Record<string, unknown>>()),
  generatePublicEnvironmentsFile: vi.fn().mockReturnValue(true),
  isDeclarative: vi.fn().mockReturnValue(false),
  isLazyViews: vi.fn().mockReturnValue(true),
  isTypescriptApp: vi.fn().mockReturnValue(true),
  checkAppLevelDecoratorsInTsx: vi.fn().mockReturnValue([])
}))

vi.mock('../../src/cli/react-utils', async () => ({
  getViteConfig: vi.fn().mockResolvedValue({ test: true }),
  generateDeclarativeLazyPages: vi.fn(() => ({ definitions: [], layouts: {}, errorPages: {}, adapterErrorPages: {} })),
  generateImperativeLazyPages: vi.fn(() => ({ definitions: [], layouts: {}, errorPages: {}, adapterErrorPages: {} }))
}))

vi.mock('../../src/cli/stubs', async (importOriginal) => ({
  // The real glob constants: a mock that omitted them let the entry generator fall back to whatever
  // the mock returned, which is how a pattern could change without a single test noticing.
  ...(await importOriginal<Record<string, unknown>>()),
  reactHtmlEntryPointTemplate: vi.fn(() => '<html><!--main-js--><!--main-css--></html>'),
  reactClientEntryPointTemplate: vi.fn(() => '// client %pattern%\n// %concat%'),
  reactServerEntryPointTemplate: vi.fn(() => '// server %pattern%\n// %blueprint%')
}))

describe('ReactBuildMiddleware', () => {
  const mockNext = vi.fn()
  const context: any = {
    blueprint: {
      get: vi.fn(() => 'views/**/*.tsx'),
      set: vi.fn()
    },
    event: {},
    commandOutput: {
      info: vi.fn()
    }
  }

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(isLazyViews).mockReturnValue(true)
    vi.mocked(isTypescriptApp).mockReturnValue(true)
  })

  it('should skip if not lazy views', async () => {
    vi.mocked(isLazyViews).mockReturnValue(false)

    const result = await GenerateViewsIndexMiddleware(context, mockNext)

    expect(result).toEqual(await mockNext(context))
    expect(outputFileSync).not.toHaveBeenCalled()
  })

  it('should generate views index if lazy views enabled', async () => {
    vi.mocked(isLazyViews).mockReturnValue(true)
    vi.mocked(globModule.glob.sync).mockReturnValue([
      '/base/views/View1.tsx',
      '/base/views/View2.tsx'
    ])

    const result = await GenerateViewsIndexMiddleware(context, mockNext)

    expect(result).toEqual(await mockNext(context))
    expect(outputFileSync).toHaveBeenCalledOnce()
    const [filePath, fileContent] = vi.mocked(outputFileSync).mock.calls[0]
    expect(filePath).toContain('viewsIndex.mjs')
    expect(fileContent).toContain('import * as View0 from')
    expect(fileContent).toContain('export const views = {')
  })

  it('should skip middleware if not lazy views', async () => {
    vi.mocked(isLazyViews).mockReturnValue(false)

    const result = await GenerateLazyPageMiddleware(context, mockNext)
    expect(result).toEqual(await mockNext(context))
  })

  it('should generate lazy pages blueprint with declarative structure', async () => {
    vi.mocked(isDeclarative).mockReturnValue(true)
    vi.mocked(isTypescriptApp).mockReturnValue(false)

    const result = await GenerateLazyPageMiddleware(context, mockNext)

    expect(result).toEqual(await mockNext(context))
    expect(generateDeclarativeLazyPages).toHaveBeenCalled()
    expect(outputFileSync).toHaveBeenCalled()
  })

  it('should generate lazy pages blueprint with imperative fallback', async () => {
    vi.mocked(isDeclarative).mockReturnValue(false)

    const result = await GenerateLazyPageMiddleware(context, mockNext)

    expect(result).toEqual(await mockNext(context))
    expect(generateImperativeLazyPages).toHaveBeenCalled()
    expect(outputFileSync).toHaveBeenCalled()
    const [outputPath, content] = (outputFileSync as any).mock.calls[0]
    expect(outputPath).toContain('pages.ts')
    expect(content).toContain('dynamicBlueprint')
    expect(content).toContain('import.meta.glob')
  })

  it('should use client.ts and inject pages for lazy TypeScript app', async () => {
    vi.mocked(isLazyViews).mockReturnValue(true)
    vi.mocked(existsSync).mockReturnValue(true)
    vi.mocked(readFileSync).mockReturnValue('// %concat%')

    const result = await GenerateClientFileMiddleware(context, mockNext)

    expect(result).toEqual(await mockNext(context))
    expect(outputFileSync).toHaveBeenCalled()
    const [filePath, content] = vi.mocked(outputFileSync).mock.calls[0]
    expect(filePath).toContain('tmp/index.ts')
    expect(content).toContain("import * as pages from './pages")
    expect(content).toContain('.concat(Object.values(pages))')
  })

  it('should use client.mjs and inject pages for lazy JavaScript app', async () => {
    vi.mocked(isTypescriptApp).mockReturnValue(false)
    vi.mocked(isLazyViews).mockReturnValue(true)
    vi.mocked(existsSync).mockReturnValue(true)
    vi.mocked(readFileSync).mockReturnValue('// %concat%')

    const result = await GenerateClientFileMiddleware(context, mockNext)

    expect(result).toEqual(await mockNext(context))
    expect(outputFileSync).toHaveBeenCalled()
    const [filePath, content] = vi.mocked(outputFileSync).mock.calls[0]
    expect(filePath).toContain('tmp/index.mjs')
    expect(content).toContain("import * as pages from './pages.mjs")
    expect(content).toContain('.concat(Object.values(pages))')
  })

  it('should fallback to template if no client.ts and not lazy', async () => {
    vi.mocked(isTypescriptApp).mockReturnValue(false)
    vi.mocked(isLazyViews).mockReturnValue(false)
    vi.mocked(existsSync).mockReturnValue(false)

    const result = await GenerateClientFileMiddleware(context, mockNext)

    expect(result).toEqual(await mockNext(context))
    expect(outputFileSync).toHaveBeenCalled()
    const [filePath, content] = vi.mocked(outputFileSync).mock.calls[0]
    expect(filePath).toContain('tmp/index.mjs')
    expect(content).toContain('./base/views/**/*.tsx')
  })

  it('should use existing index.html file', async () => {
    vi.mocked(existsSync).mockReturnValue(true)
    vi.mocked(readFileSync).mockReturnValue('<html><!--main-js--><!--main-css--></html>')
    context.blueprint.get.mockReturnValue('assets/css/index.css')

    const result = await GenerateIndexHtmlFileMiddleware(context, mockNext)

    expect(result).toEqual(await mockNext(context))
    expect(outputFileSync).toHaveBeenCalled()
    const [, content] = vi.mocked(outputFileSync).mock.calls[0]
    expect(content).toContain('<html><script type="module" src="index.ts"></script><link rel="stylesheet" href="./base/assets/css/index.css" /></html>')
  })

  it('should fallback to reactHtmlEntryPointTemplate', async () => {
    vi.mocked(isTypescriptApp).mockReturnValue(false)
    // No `index.html` of its own, but the entry stylesheet is there.
    vi.mocked(existsSync).mockImplementation((path) => String(path).endsWith('assets/css/index.css'))
    context.blueprint.get.mockReturnValue('assets/css/index.css')

    const result = await GenerateIndexHtmlFileMiddleware(context, mockNext)

    expect(result).toEqual(await mockNext(context))
    expect(outputFileSync).toHaveBeenCalled()
    const [, content] = vi.mocked(outputFileSync).mock.calls[0]
    expect(content).toContain('<html><script type="module" src="index.mjs"></script><link rel="stylesheet" href="./base/assets/css/index.css" /></html>')
  })

  it('should link no stylesheet when the application has none', async () => {
    vi.mocked(isTypescriptApp).mockReturnValue(false)
    vi.mocked(existsSync).mockReturnValue(false)
    context.blueprint.get.mockReturnValue('assets/css/index.css')

    await GenerateIndexHtmlFileMiddleware(context, mockNext)

    const [, content] = vi.mocked(outputFileSync).mock.calls[0]
    expect(content).toBe('<html><script type="module" src="index.mjs"></script></html>')
  })

  it('should build client using vite with merged config', async () => {
    const result = await BuildClientAppMiddleware(context, mockNext)

    expect(result).toEqual(await mockNext(context))
    expect(vite.build).toHaveBeenCalledOnce()
    const viteArg: any = vi.mocked(vite.build).mock.calls[0][0]

    expect(viteArg?.build?.rollupOptions?.input).toContain('index.html')
    expect(viteArg?.plugins?.[0]?.name).toEqual('vite-plugin-remove-imports')
  })

  it('should build the server app using vite with SSR options', async () => {
    const result = await BuildReactServerAppMiddleware(context, mockNext)

    expect(result).toEqual(await mockNext(context))
    expect(vite.build).toHaveBeenCalledOnce()
    const viteArg = (vite.build as any).mock.calls[0][0]

    expect(viteArg.build?.ssr).toContain('server.ts')
    expect(viteArg.ssr?.noExternal).toBe(true)
  })

  it('should build the server app using vite with SSR options for JavaScript', async () => {
    vi.mocked(isTypescriptApp).mockReturnValue(false)
    const result = await BuildReactServerAppMiddleware(context, mockNext)

    expect(result).toEqual(await mockNext(context))
    expect(vite.build).toHaveBeenCalledOnce()
    const viteArg = (vite.build as any).mock.calls[0][0]

    expect(viteArg.build?.ssr).toContain('server.mjs')
    expect(viteArg.ssr?.noExternal).toBe(true)
  })

  it('should move index.html and cleanup temp folders', async () => {
    const result = await BuildReactCleaningMiddleware(context, mockNext)

    expect(result).toEqual(await mockNext(context))
    expect(moveSync).toHaveBeenCalledWith('./dist/.stone/tmp/index.html', './dist/index.html')
    expect(removeSync).toHaveBeenCalledWith('./build/tmp')
    expect(removeSync).toHaveBeenCalledWith('./dist/.stone')
  })

  it('should inject env script in index.html', async () => {
    vi.mocked(readFileSync).mockReturnValue('<html><!--main-js--><!--main-css--><!--env-js--></html>')

    const result = await GeneratePublicEnvFileMiddleware(context, mockNext)

    expect(result).toEqual(await mockNext(context))
    expect(readFileSync).toHaveBeenCalledWith('./dist/index.html', 'utf-8')
    expect(outputFileSync).toHaveBeenCalledWith(
      './dist/index.html',
      expect.stringContaining('<script src="/env/environments.js"></script>'),
      'utf-8'
    )
  })

  it('should not inject env script in index.html', async () => {
    vi.mocked(generatePublicEnvironmentsFile).mockReturnValue(false)

    const result = await GeneratePublicEnvFileMiddleware(context, mockNext)

    expect(result).toEqual(await mockNext(context))
    expect(readFileSync).toHaveBeenCalledWith('./dist/index.html', 'utf-8')
    expect(outputFileSync).toHaveBeenCalledWith(
      './dist/index.html',
      expect.stringContaining('<html><!--main-js--><!--main-css--></html>'),
      'utf-8'
    )
  })

  it('should skip building views if not lazy views', async () => {
    vi.mocked(isLazyViews).mockReturnValue(false)

    const result = await BuildViewsMiddleware(context, mockNext)

    expect(result).toEqual(await mockNext(context))
    expect(vite.build).not.toHaveBeenCalled()
  })

  it('should build views if lazy enabled', async () => {
    vi.mocked(isLazyViews).mockReturnValue(true)

    const result = await BuildViewsMiddleware(context, mockNext)

    expect(result).toEqual(await mockNext(context))
    expect(vite.build).toHaveBeenCalledOnce()
    const buildArgs: any = vi.mocked(vite.build).mock.calls[0][0]
    expect(buildArgs.build?.lib?.entry).toContain('viewsIndex.mjs')
    expect(buildArgs.build?.rollupOptions?.output?.format).toBe('es')
  })

  it('should throw when .tsx file contains @StoneApp with lazy views on', async () => {
    vi.mocked(isLazyViews).mockReturnValue(true)
    vi.mocked(checkAppLevelDecoratorsInTsx).mockReturnValue(['app/Application.tsx'])

    await expect(GenerateClientFileMiddleware(context, mockNext)).rejects.toThrow(
      /App-level configuration must live in a \.ts file, not a \.tsx file/
    )
  })

  it('should throw with actionable fix message naming the file', async () => {
    vi.mocked(isLazyViews).mockReturnValue(true)
    vi.mocked(checkAppLevelDecoratorsInTsx).mockReturnValue(['app/Application.tsx'])

    await expect(GenerateClientFileMiddleware(context, mockNext)).rejects.toThrow(
      /Application\.tsx/
    )
  })

  it('should throw mentioning lazy: false as alternative', async () => {
    vi.mocked(isLazyViews).mockReturnValue(true)
    vi.mocked(checkAppLevelDecoratorsInTsx).mockReturnValue(['app/Application.tsx'])

    await expect(GenerateClientFileMiddleware(context, mockNext)).rejects.toThrow(
      /lazy: false/
    )
  })

  it('should not throw when .tsx files have no app-level decorators', async () => {
    vi.mocked(isLazyViews).mockReturnValue(true)
    vi.mocked(checkAppLevelDecoratorsInTsx).mockReturnValue([])
    vi.mocked(existsSync).mockReturnValue(true)
    vi.mocked(readFileSync).mockReturnValue('// %concat%')

    const result = await GenerateClientFileMiddleware(context, mockNext)

    // `mockNext` is a bare `vi.fn()`, so the middleware resolves to undefined by design: what proves
    // it did not throw is that the client file was still generated.
    expect(result).toEqual(await mockNext(context))
    expect(outputFileSync).toHaveBeenCalled()
  })

  it('should not check for app-level decorators when lazy views are off', async () => {
    vi.mocked(isLazyViews).mockReturnValue(false)

    const result = await GenerateClientFileMiddleware(context, mockNext)

    expect(result).toEqual(await mockNext(context))
    expect(checkAppLevelDecoratorsInTsx).not.toHaveBeenCalled()
  })
})

describe('the routes a static site pre-renders, with eager views', () => {
  // The step of the SSG pipeline that reads the views when the lazy build does not.
  const derive: any = ReactSSGBuildMiddleware.find((entry) => entry.priority === 0.5)?.module
  const next = vi.fn(async (context: any) => context.blueprint)
  const context: any = {
    blueprint: { get: vi.fn(() => 'views/**/*.tsx'), set: vi.fn() },
    event: {},
    commandOutput: { info: vi.fn(), warn: vi.fn() }
  }

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(isLazyViews).mockReturnValue(false)
    vi.mocked(isDeclarative).mockReturnValue(false)
  })

  it('runs before the build, after the plugins, and is part of the SSG pipeline only', () => {
    expect(derive).toBeTypeOf('function')
    expect(ReactSSGBuildMiddleware.filter((entry) => entry.module === derive)).toHaveLength(1)
  })

  it('reads the pages and keeps their routes for the pre-render, and generates no lazy pages', async () => {
    const definitions = [{ path: '/about', method: 'GET' }]
    vi.mocked(generateImperativeLazyPages).mockReturnValueOnce({ definitions, layouts: {}, errorPages: {}, adapterErrorPages: {} } as any)

    await derive(context, next)

    expect(vite.build).toHaveBeenCalledOnce()
    expect(context.blueprint.set).toHaveBeenCalledWith('stone.builder.ssg.definitions', definitions)
    // The client file stays what an eager build makes of it: no `pages` file is written.
    expect(vi.mocked(outputFileSync).mock.calls.map(([path]) => String(path))).toEqual([expect.stringContaining('viewsIndex.mjs')])
    expect(next).toHaveBeenCalledOnce()
  })

  it('leaves it to the lazy build when the views are lazy: they are read there, once', async () => {
    vi.mocked(isLazyViews).mockReturnValue(true)

    await derive(context, next)

    expect(vite.build).not.toHaveBeenCalled()
    expect(context.blueprint.set).not.toHaveBeenCalled()
    expect(next).toHaveBeenCalledOnce()
  })

  it('says so, and goes on with the routes the application names, when the pages cannot be read', async () => {
    vi.mocked(vite.build).mockRejectedValueOnce(new Error('the views do not build'))

    await derive(context, next)

    expect(context.commandOutput.warn).toHaveBeenCalledWith(expect.stringContaining('the views do not build'))
    expect(context.commandOutput.warn).toHaveBeenCalledWith(expect.stringContaining('stone.builder.ssg.routes'))
    expect(context.blueprint.set).not.toHaveBeenCalled()
    expect(next).toHaveBeenCalledOnce()
  })

  it('names an error that is not an Error as it is', async () => {
    vi.mocked(vite.build).mockRejectedValueOnce('plain text')

    await derive(context, next)

    expect(context.commandOutput.warn).toHaveBeenCalledWith(expect.stringContaining('plain text'))
  })
})

describe('GenerateReactServerFileMiddleware', () => {
  const mockNext = vi.fn()
  const context: any = {
    blueprint: {
      get: vi.fn().mockImplementation((key: string) => {
        if (key === 'stone.builder.input.all') return 'views/**/*'
        if (key === 'stone.builder.server.printUrls') return true
      })
    },
    event: {}
  }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('should use stub if no custom server file and inject HTML template content (TS)', async () => {
    vi.mocked(isTypescriptApp).mockReturnValue(true)

    // No custom server.ts file found
    vi.mocked(existsSync).mockReturnValue(false)

    // First call: read index.html from dist
    // Second call: read server template stub
    vi.mocked(readFileSync)
      .mockReturnValueOnce('INDEX_HTML_CONTENT')
      .mockReturnValueOnce('// server %pattern%\n// %blueprint%\nconst app = {}')

    const result = await GenerateReactServerFileMiddleware(context, mockNext)

    expect(result).toEqual(await mockNext(context))

    expect(readFileSync).toHaveBeenCalledWith('./dist/.stone/tmp/index.html', 'utf-8')

    // Expect two writes: template.mjs + server.ts
    expect(outputFileSync).toHaveBeenCalledTimes(2)

    const [templatePath, templateContent] = (outputFileSync as any).mock.calls[0]
    expect(templatePath).toContain('template.mjs')
    expect(templateContent).toContain('INDEX_HTML_CONTENT')

    const [serverPath, serverContent] = (outputFileSync as any).mock.calls[1]
    expect(serverPath).toContain('server.ts')
    expect(serverContent).toContain('import { indexHtmlTemplate }')
    expect(serverContent).toContain("blueprint.setIf('stone.useReact.htmlTemplateContent'")
    // The static root is the directory of the built entry, read when the server starts, and only a default.
    expect(serverContent).toContain("import { dirname as __stoneDirname, join as __stoneJoin } from 'node:path'")
    expect(serverContent).toContain("import { fileURLToPath as __stoneFileURLToPath } from 'node:url'")
    expect(serverContent).toContain('const __stoneHere = __stoneDirname(__stoneFileURLToPath(import.meta.url));')
    expect(serverContent).toContain("blueprint.setIf('stone.http.files.rootDir', __stoneHere);")
    // The bundle that sits beside them is not served: added to what the application configures.
    expect(serverContent).toContain("blueprint.add('stone.http.files.ignore', [__stoneJoin(__stoneHere, 'server.mjs*'), __stoneJoin(__stoneHere, 'assets/server-*.mjs*')]);")
    expect(serverContent).not.toContain('%pattern%')
    expect(serverContent).not.toContain('%printUrls%')
  })

  it('should support fallback to server.mjs for JS apps', async () => {
    vi.mocked(isTypescriptApp).mockReturnValue(false)
    vi.mocked(existsSync).mockReturnValue(false)
    vi.mocked(readFileSync)
      .mockReturnValueOnce('<html></html>') // index.html
      .mockReturnValueOnce('// server %pattern%\n// %blueprint%\n') // template

    const result = await GenerateReactServerFileMiddleware(context, mockNext)

    expect(result).toEqual(await mockNext(context))

    const [serverPath] = (outputFileSync as any).mock.calls[1]
    expect(serverPath).toContain('server.mjs')
  })

  it('should use user-provided server.ts content if available', async () => {
    vi.mocked(isTypescriptApp).mockReturnValue(true)
    vi.mocked(existsSync).mockReturnValue(true)
    vi.mocked(readFileSync)
      .mockReturnValueOnce('<html></html>') // index.html
      .mockReturnValueOnce('// custom user server') // user server.ts

    const result = await GenerateReactServerFileMiddleware(context, mockNext)

    expect(result).toEqual(await mockNext(context))

    const [, serverContent] = (outputFileSync as any).mock.calls[1]
    expect(serverContent).toContain('indexHtmlTemplate')
    // No blueprint marker in a hand-written entry, so nothing is injected into it: it serves no static
    // files until it sets `stone.http.files.rootDir`, rather than the working directory.
    expect(serverContent).not.toContain("blueprint.setIf('stone.http.files.rootDir'")
  })
})

describe('stylesheetLink', () => {
  const blueprint: any = { get: vi.fn((_key: string, fallback: string) => fallback) }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('links the entry stylesheet when the file is there', () => {
    vi.mocked(existsSync).mockReturnValue(true)

    expect(stylesheetLink(blueprint)).toBe('<link rel="stylesheet" href="./base//assets/css/index.css" />')
    expect(existsSync).toHaveBeenCalledWith('./base//assets/css/index.css')
  })

  it('links the stylesheet the application configured', () => {
    vi.mocked(existsSync).mockReturnValue(true)
    blueprint.get.mockReturnValueOnce('styles/app.css')

    expect(stylesheetLink(blueprint)).toBe('<link rel="stylesheet" href="./base/styles/app.css" />')
    expect(blueprint.get).toHaveBeenCalledWith('stone.builder.input.mainCSS', '/assets/css/index.css')
  })

  it('links nothing when there is no such file: a link to a path on the build machine is not a link', () => {
    vi.mocked(existsSync).mockReturnValue(false)

    expect(stylesheetLink(blueprint)).toBe('')
  })
})

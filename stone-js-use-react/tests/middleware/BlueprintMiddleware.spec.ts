import { NODE_CONSOLE_PLATFORM } from '@stone-js/router'
import { BROWSER_PLATFORM } from '@stone-js/browser-adapter'
import { hasMetadata, getMetadata, isMatchedAdapter } from '@stone-js/core'
import {
  SetSSRStaticFileMiddleware,
  SetSSRCompressionMiddleware,
  SetUseReactServerHooksMiddleware,
  metaServerUseReactBlueprintMiddleware,
  SetReactAdapterErrorPageMiddleware as ServerSetReactAdapterErrorPageMiddleware
} from '../../src/server/middleware/BlueprintMiddleware'
import {
  SetBrowserResponseMiddlewareMiddleware,
  SetReactAdapterErrorPageMiddleware,
  metaBrowserUseReactBlueprintMiddleware
} from '../../src/browser/middleware/BlueprintMiddleware'
import { onPreparingResponse } from '../../src/UseReactPageHooks'
import { onPreparingServerResponse } from '../../src/server/UseReactServerHooks'
import { SetUseReactHooksMiddleware } from '../../src/middleware/BlueprintMiddleware'
import { MetaSSRStaticFileMiddleware } from '../../src/server/middleware/SSRStaticFileMiddleware'
import { SetReactKernelErrorPageMiddleware, SetReactRouteDefinitionsMiddleware, SetReactPageLayoutMiddleware, SetReactViewProvidersMiddleware, SetUseReactEventHandlerMiddleware } from '@stone-js/use-react-core'

/* eslint-disable @typescript-eslint/no-extraneous-class */

// Mock core utils
vi.mock('@stone-js/core', async (mod) => ({
  ...(await mod()),
  hasMetadata: vi.fn(),
  getMetadata: vi.fn(),
  isMatchedAdapter: vi.fn()
}))

beforeEach(() => {
  vi.clearAllMocks()
})

const mockBlueprint = (): any => {
  const store: Record<string, any> = {}
  return {
    get: vi.fn((key: string, fallback: any) => store[key] ?? fallback),
    set: vi.fn((key: string, value: any) => {
      store[key] = value
    }),
    setIf: vi.fn((key: string, value: any) => {
      if (store[key] === undefined) store[key] = value
    }),
    add: vi.fn((key: string, value: any[]) => {
      if (!Array.isArray(store[key])) store[key] = []
      store[key].push(...value)
    }),
    has: vi.fn((key: string) => store[key] !== undefined)
  }
}

const runMiddleware = async (middleware: any, contextOverrides: any = {}): Promise<any> => {
  const blueprint = contextOverrides.blueprint ?? mockBlueprint()
  const modules = contextOverrides.modules ?? []
  const context = {
    modules,
    blueprint
  }
  const next = vi.fn().mockResolvedValue(blueprint)
  const result = await middleware(context, next)
  return { blueprint, context, result, next }
}

describe('BlueprintMiddleware Browser', () => {
  it('SetBrowserResponseMiddlewareMiddleware adds adapter middleware if platform is browser', async () => {
    const { blueprint } = await runMiddleware(SetBrowserResponseMiddlewareMiddleware, {
      blueprint: { ...mockBlueprint(), get: () => BROWSER_PLATFORM }
    })
    expect(blueprint.add).toHaveBeenCalledWith('stone.adapter.middleware', expect.any(Array))
  })

  it('SetReactAdapterErrorPageMiddleware sets default and platform/alias matched handlers for csr', async () => {
    vi.mocked(hasMetadata).mockReturnValue(true)
    vi.mocked(isMatchedAdapter).mockReturnValue(true)
    vi.mocked(getMetadata).mockReturnValue({ error: 'default', layout: 'x', adapterAlias: 'a', platform: 'p' })
    const blueprint = mockBlueprint()

    blueprint.set('stone.useReact.adapterErrorPages', { NotFound: { module: () => {} } })

    const fakeModule = class {}
    await runMiddleware(SetReactAdapterErrorPageMiddleware, {
      blueprint,
      modules: [fakeModule]
    })

    expect(blueprint.set).toHaveBeenCalledWith('stone.adapter.errorHandlers.default', expect.objectContaining({ isClass: true }))
    expect(blueprint.set).toHaveBeenCalledWith('stone.useReact.adapterErrorPages.default', expect.objectContaining({ layout: 'x' }))
    expect(blueprint.set).toHaveBeenCalledWith('stone.adapter.errorHandlers.default', expect.objectContaining({ isClass: true }))
  })
})

describe('BlueprintMiddleware, adapters it does not serve', () => {
  it('SetReactAdapterErrorPageMiddleware ignores an error page declared for another adapter', async () => {
    vi.mocked(hasMetadata).mockReturnValue(true)
    vi.mocked(isMatchedAdapter).mockReturnValue(false)
    vi.mocked(getMetadata).mockReturnValue({ error: 'default', layout: 'x', adapterAlias: 'other', platform: 'other' })
    const blueprint = mockBlueprint()

    await runMiddleware(SetReactAdapterErrorPageMiddleware, { blueprint, modules: [class {}] })

    expect(blueprint.set).toHaveBeenCalledWith('stone.adapter.errorHandlers.default', expect.objectContaining({ isClass: true }))
    expect(blueprint.set).not.toHaveBeenCalledWith('stone.useReact.adapterErrorPages.default', expect.anything())
  })
})

describe('BlueprintMiddleware Server', () => {
  it('SetReactAdapterErrorPageMiddleware sets default and platform/alias matched handlers for ssr', async () => {
    vi.mocked(hasMetadata).mockReturnValue(true)
    vi.mocked(isMatchedAdapter).mockReturnValue(true)
    vi.mocked(getMetadata).mockReturnValue({ error: 'default', layout: 'x', adapterAlias: 'a', platform: 'p' })
    const blueprint = mockBlueprint()

    blueprint.set('stone.useReact.adapterErrorPages', { NotFound: { module: () => {} } })

    const fakeModule = class {}
    await runMiddleware(ServerSetReactAdapterErrorPageMiddleware, {
      blueprint,
      modules: [fakeModule]
    })

    expect(blueprint.set).toHaveBeenCalledWith('stone.adapter.errorHandlers.default', expect.objectContaining({ isClass: true }))
    expect(blueprint.set).toHaveBeenCalledWith('stone.useReact.adapterErrorPages.default', expect.objectContaining({ layout: 'x' }))
    expect(blueprint.set).toHaveBeenCalledWith('stone.adapter.errorHandlers.default', expect.objectContaining({ isClass: true }))
  })

  it('SetSSRStaticFileMiddleware adds the SSR static middleware, not the working-directory one, only on SSR', async () => {
    const { blueprint } = await runMiddleware(SetSSRStaticFileMiddleware)
    expect(blueprint.add).toHaveBeenCalledWith('stone.kernel.middleware', [MetaSSRStaticFileMiddleware])
  })

  it('SetSSRCompressionMiddleware adds compression middleware only on SSR', async () => {
    const { blueprint } = await runMiddleware(SetSSRCompressionMiddleware)
    expect(blueprint.add).toHaveBeenCalledWith('stone.kernel.middleware', expect.any(Array))
  })
})

describe('BlueprintMiddleware', () => {
  it('SetUseReactHooksMiddleware adds onPreparingResponse if not an ignorePlatforms', async () => {
    const get = vi.fn()
      .mockReturnValueOnce('browser-adapter')
      .mockReturnValueOnce(['node-cli', 'node-http'])
    const { blueprint } = await runMiddleware(SetUseReactHooksMiddleware, {
      blueprint: { ...mockBlueprint(), get, add: vi.fn() }
    })
    expect(blueprint.add).toHaveBeenCalledWith('stone.lifecycleHooks.onPreparingResponse', expect.any(Array))
  })

  it('SetUseReactHooksMiddleware skips for console platform', async () => {
    const get = vi.fn()
      .mockReturnValueOnce(NODE_CONSOLE_PLATFORM)
      .mockReturnValueOnce([NODE_CONSOLE_PLATFORM, 'node-http'])
    const { blueprint } = await runMiddleware(SetUseReactHooksMiddleware, {
      blueprint: { ...mockBlueprint(), get, add: vi.fn() }
    })
    expect(blueprint.add).not.toHaveBeenCalled()
  })

  it('SetUseReactHooksMiddleware registers the shared hook, the one a browser runs', async () => {
    const get = vi.fn().mockReturnValueOnce('browser').mockReturnValueOnce([])
    const { blueprint } = await runMiddleware(SetUseReactHooksMiddleware, {
      blueprint: { ...mockBlueprint(), get, add: vi.fn() }
    })
    expect(blueprint.add).toHaveBeenCalledWith('stone.lifecycleHooks.onPreparingResponse', [onPreparingResponse])
  })

  it('SetUseReactServerHooksMiddleware registers the server hook, which knows what a client asked for', async () => {
    const get = vi.fn().mockReturnValueOnce('node_http').mockReturnValueOnce([NODE_CONSOLE_PLATFORM])
    const { blueprint, next } = await runMiddleware(SetUseReactServerHooksMiddleware, {
      blueprint: { ...mockBlueprint(), get, add: vi.fn() }
    })
    expect(blueprint.add).toHaveBeenCalledWith('stone.lifecycleHooks.onPreparingResponse', [onPreparingServerResponse])
    expect(next).toHaveBeenCalled()
  })

  it('SetUseReactServerHooksMiddleware skips the platforms the shared one skips', async () => {
    const get = vi.fn().mockReturnValueOnce(NODE_CONSOLE_PLATFORM).mockReturnValueOnce([NODE_CONSOLE_PLATFORM])
    const { blueprint, next } = await runMiddleware(SetUseReactServerHooksMiddleware, {
      blueprint: { ...mockBlueprint(), get, add: vi.fn() }
    })
    expect(blueprint.add).not.toHaveBeenCalled()
    expect(next).toHaveBeenCalled()
  })

  it('a server registers the server hook and a browser the shared one, never both, never the other', () => {
    const modules = (list: Array<{ module: unknown }>): unknown[] => list.map(({ module }) => module)

    expect(modules(metaServerUseReactBlueprintMiddleware)).toContain(SetUseReactServerHooksMiddleware)
    expect(modules(metaServerUseReactBlueprintMiddleware)).not.toContain(SetUseReactHooksMiddleware)
    expect(modules(metaBrowserUseReactBlueprintMiddleware)).toContain(SetUseReactHooksMiddleware)
    expect(modules(metaBrowserUseReactBlueprintMiddleware)).not.toContain(SetUseReactServerHooksMiddleware)
  })
})

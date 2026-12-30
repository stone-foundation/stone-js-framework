import { RouterEventHandler } from '../src/RouterEventHandler'
import { KeyRoutingEventHandler } from '../src/KeyRoutingEventHandler'
import { CompositeRoutingEventHandler } from '../src/CompositeRoutingEventHandler'
import { KeyRoutingError } from '../src/errors/KeyRoutingError'
import { KeyRoutingServiceProvider } from '../src/KeyRoutingServiceProvider'
import { keyRoutingBlueprint, defineKeyRoute } from '../src/options/KeyRoutingBlueprint'
import { metaKeyRoutingBlueprintMiddleware, SetKeyRoutingEventHandlerMiddleware } from '../src/middleware/KeyRoutingBlueprintMiddleware'

/* eslint-disable @typescript-eslint/no-extraneous-class */

describe('keyRoutingBlueprint & define* helpers', () => {
  it('registers the provider and the blueprint middleware', () => {
    expect(keyRoutingBlueprint.stone.keyRouting).toEqual({})
    expect(keyRoutingBlueprint.stone.providers).toContain(KeyRoutingServiceProvider)
    expect(keyRoutingBlueprint.stone.blueprint?.middleware).toHaveLength(1)
  })


  it('defineKeyRoute builds a definition', () => {
    class OnShipped {}
    expect(defineKeyRoute('order.shipped', OnShipped, { isClass: true })).toEqual({ key: 'order.shipped', module: OnShipped, isClass: true })
  })
})

describe('SetKeyRoutingEventHandlerMiddleware', () => {
  const run = async (router: any): Promise<any> => {
    const store: Record<string, any> = { 'stone.router': router }
    const blueprint = { get: (k: string) => store[k], set: vi.fn((k: string, v: any) => { store[k] = v }) }
    const next = vi.fn().mockResolvedValue('done')
    return { blueprint, result: await SetKeyRoutingEventHandlerMiddleware({ blueprint } as any, next) }
  }

  it('installs the light router as the kernel event handler', async () => {
    const { blueprint, result } = await run(undefined)
    expect(result).toBe('done')
    expect(blueprint.set).toHaveBeenCalledWith('stone.kernel.eventHandler', { module: KeyRoutingEventHandler, isClass: true })
  })

  it('throws, and says what to do, when router options are there but the path router is not enabled', async () => {
    // `stone.router` is also where an HTTP adapter puts its router options: with no `@Routing()` no
    // HTTP request would be routed, so the application does not start.
    await expect(run({ rules: {} })).rejects.toThrow(KeyRoutingError)
    await expect(run({ rules: {} })).rejects.toThrow('Add `@Routing()`')
  })

  it('exports the ordered middleware list', () => {
    expect(metaKeyRoutingBlueprintMiddleware).toEqual([{ module: SetKeyRoutingEventHandlerMiddleware, priority: 5 }])
  })
})

/**
 * The blueprint middleware settles the kernel event handler once the chain has run, because which of
 * the two routers' middleware runs first is decided by the order the blueprints were registered in.
 */
describe('SetKeyRoutingEventHandlerMiddleware next to the path router', () => {
  const ROUTER = { module: RouterEventHandler, isClass: true }
  const CONSOLE = { module: class ConsoleRouterEventHandler {}, isClass: true }

  /**
   * Run the middleware over a blueprint where `inner` is what the rest of the chain does to it.
   */
  const run = async (initial: Record<string, any>, inner: (store: Record<string, any>) => void = () => {}): Promise<Record<string, any>> => {
    const store: Record<string, any> = { ...initial }
    const blueprint = { get: (k: string) => store[k], set: (k: string, v: any) => { store[k] = v } }
    const next = async (): Promise<unknown> => { inner(store); return blueprint }

    await SetKeyRoutingEventHandlerMiddleware({ blueprint } as any, next as any)
    return store
  }

  it('installs the composite when the path router claimed the handler first', async () => {
    const store = await run({ 'stone.router': {}, 'stone.kernel.eventHandler': ROUTER })

    expect(store['stone.kernel.eventHandler']).toEqual({ module: CompositeRoutingEventHandler, isClass: true })
  })

  it('installs the composite when the path router claims the handler after it', async () => {
    const store = await run({ 'stone.router': {} }, (inner) => { inner['stone.kernel.eventHandler'] = ROUTER })

    expect(store['stone.kernel.eventHandler']).toEqual({ module: CompositeRoutingEventHandler, isClass: true })
  })

  it('leaves the console router where it is in console mode, whichever middleware ran first', async () => {
    const first = await run(
      { 'stone.router': {}, 'stone.adapter.platform': 'node_console', 'stone.kernel.eventHandler': ROUTER },
      (inner) => { inner['stone.kernel.eventHandler'] = CONSOLE }
    )
    // The console router claimed the slot over the path router's claim: the path router is no longer
    // visible in it, and that is not a configuration mistake.
    const later = await run(
      { 'stone.router': {}, 'stone.adapter.platform': 'node_console' },
      (inner) => { inner['stone.kernel.eventHandler'] = ROUTER; inner['stone.kernel.eventHandler'] = CONSOLE }
    )

    expect(first['stone.kernel.eventHandler']).toBe(CONSOLE)
    expect(later['stone.kernel.eventHandler']).toBe(CONSOLE)
  })

  it('does not refuse HTTP adapter options in console mode, where no HTTP request exists', async () => {
    const store = await run({ 'stone.router': {}, 'stone.adapter.platform': 'node_console' }, (inner) => { inner['stone.kernel.eventHandler'] = CONSOLE })

    expect(store['stone.kernel.eventHandler']).toBe(CONSOLE)
  })

  it('keeps the light handler alone when there is no router at all', async () => {
    const store = await run({})

    expect(store['stone.kernel.eventHandler']).toEqual({ module: KeyRoutingEventHandler, isClass: true })
  })
})

describe('CompositeRoutingEventHandler', () => {
  it('is created from its options like the light handler it extends', () => {
    const handler = CompositeRoutingEventHandler.create({
      container: {} as any,
      keyRouter: {} as any,
      blueprint: { get: (_: string, fallback: unknown) => fallback } as any
    })

    expect(handler).toBeInstanceOf(CompositeRoutingEventHandler)
    expect(handler).toBeInstanceOf(KeyRoutingEventHandler)
  })
})

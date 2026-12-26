import { ComponentDispatcher } from '../../src/dispatchers/ComponentDispatcher'

describe('a lazy component handler whose file could not be loaded', () => {
  it('is loaded again the next time it is asked for, instead of being left half resolved', async () => {
    // A page file that is gone (a tab left open during a deploy) or a network that dropped: the load
    // rejects once. `resolveHandlerModule` had already written `lazy = false` on the shared handler
    // when it awaited the load, so the route kept `lazy: false` with the loader function standing in
    // for the module: the next call did not load anything, took the loader for a callable and
    // answered "callable", and the route could not recover until the process restarted.
    let loads = 0
    class LazyPage { handle (): void {} }
    const handler = {
      isClass: true,
      isComponent: true,
      lazy: true,
      action: 'handle',
      module: async () => {
        loads += 1
        if (loads === 1) { throw new Error('Failed to fetch dynamically imported module') }
        return LazyPage
      }
    }
    const route: any = { options: { path: '/page', method: 'GET', handler } }
    const dispatcher: any = new ComponentDispatcher({} as any)

    await expect(dispatcher.getName(route)).rejects.toThrow('Failed to fetch dynamically imported module')

    expect(await dispatcher.getName(route)).toBe('LazyPage@handle')
    expect(loads).toBe(2)
  })

  function lazyRoute (load: () => Promise<unknown>): { route: any, handler: any, loader: () => Promise<unknown> } {
    const handler: any = { isClass: true, isComponent: true, lazy: true, action: 'handle', module: load }
    return { route: { options: { path: '/page', method: 'GET', handler } }, handler, loader: load }
  }

  class ReportsPage { handle (): void {} }

  it('leaves the handler lazy, with its loader, when the load failed, so nothing half resolved is left behind', async () => {
    const { route, handler, loader } = lazyRoute(async () => { throw new Error('Failed to fetch dynamically imported module') })

    await expect(new ComponentDispatcher({} as any).getName(route)).rejects.toThrow('Failed to fetch')

    expect(handler.lazy).toBe(true)
    expect(handler.module).toBe(loader)
  })

  it('loads a page once when it loads, and says the handler is resolved only together with its module', async () => {
    let loads = 0
    const { route, handler } = lazyRoute(async () => { loads += 1; return ReportsPage })
    const dispatcher = new ComponentDispatcher({} as any)

    expect(await dispatcher.getName(route)).toBe('ReportsPage@handle')
    expect(handler.lazy).toBe(false)
    expect(handler.module).toBe(ReportsPage)

    expect(await dispatcher.getName(route)).toBe('ReportsPage@handle')
    expect(await dispatcher.getName(route)).toBe('ReportsPage@handle')
    expect(loads).toBe(1)
  })

  it('answers the real name to a second caller that asks while the page is still loading', async () => {
    // The handler used to say `lazy: false` the moment the load started, so a caller that arrived
    // before it finished took the loader for the module.
    const releases: Array<() => void> = []
    const { route, handler } = lazyRoute(async () => {
      await new Promise<void>((resolve) => { releases.push(resolve) })
      return ReportsPage
    })
    const dispatcher = new ComponentDispatcher({} as any)

    const first = dispatcher.getName(route)
    expect(handler.lazy).toBe(true)
    const second = dispatcher.getName(route)
    expect(handler.lazy).toBe(true)
    releases.forEach((release) => release())

    expect(await Promise.all([first, second])).toEqual(['ReportsPage@handle', 'ReportsPage@handle'])
  })

  it('recovers after more than one failure and then keeps the page', async () => {
    let loads = 0
    const { route } = lazyRoute(async () => {
      loads += 1
      if (loads < 3) { throw new Error(`attempt ${loads} failed`) }
      return ReportsPage
    })
    const dispatcher = new ComponentDispatcher({} as any)

    await expect(dispatcher.getName(route)).rejects.toThrow('attempt 1 failed')
    await expect(dispatcher.getName(route)).rejects.toThrow('attempt 2 failed')
    expect(await dispatcher.getName(route)).toBe('ReportsPage@handle')
    expect(await dispatcher.getName(route)).toBe('ReportsPage@handle')
    expect(loads).toBe(3)
  })
})

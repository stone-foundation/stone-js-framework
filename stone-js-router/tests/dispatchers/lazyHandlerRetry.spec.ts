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
})

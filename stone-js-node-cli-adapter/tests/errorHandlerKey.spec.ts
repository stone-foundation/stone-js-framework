import { IBlueprint } from '@stone-js/core'
import { NodeConsoleAdapter } from '../src/NodeConsoleAdapter'
import { NodeConsoleAdapterError } from '../src/errors/NodeConsoleAdapterError'

/**
 * The adapter looks an error handler up by the `name` of the error
 * (`stone.adapter.errorHandlers.<name>`, then `default`): the name of this error is the key an
 * application registers its own handler under, so it is part of the contract.
 */
const blueprint = (handlers: Record<string, unknown>): IBlueprint => ({
  get: (key: string, fallback?: unknown) => handlers[key] ?? fallback,
  set: () => {}
}) as unknown as IBlueprint

const resolveHandler = (adapter: NodeConsoleAdapter, error: Error): any => (adapter as any).resolveErrorHandler(error)

describe('the error handler key of the console adapter', () => {
  it('is the name of the error the adapter raises, `NodeConsoleAdapterError`', () => {
    expect(new NodeConsoleAdapterError('x').name).toBe('NodeConsoleAdapterError')
  })

  it('selects the handler an application registered under that name, before `default`', () => {
    const own = vi.fn()
    const fallback = vi.fn()
    const adapter = NodeConsoleAdapter.create(blueprint({
      'stone.adapter.errorHandlers.NodeConsoleAdapterError': { module: own, isClass: false },
      'stone.adapter.errorHandlers.default': { module: fallback, isClass: false }
    }))

    expect(resolveHandler(adapter, new NodeConsoleAdapterError('x')).handle).toBe(own)
    expect(resolveHandler(adapter, new Error('other')).handle).toBe(fallback)
  })

  it('no longer answers to the name the error had before the adapter was named after its platform', () => {
    const own = vi.fn()
    const fallback = vi.fn()
    const adapter = NodeConsoleAdapter.create(blueprint({
      'stone.adapter.errorHandlers.NodeCliAdapterError': { module: own, isClass: false },
      'stone.adapter.errorHandlers.default': { module: fallback, isClass: false }
    }))

    expect(resolveHandler(adapter, new NodeConsoleAdapterError('x')).handle).toBe(fallback)
  })
})

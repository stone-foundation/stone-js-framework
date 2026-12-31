import { IContainer } from '@stone-js/core'
import { BrowserRequestAliasHook } from '../../src/hooks/BrowserRequestAliasHook'

/** A container that keeps what is bound to it, enough to see what the hook binds and to what. */
const makeContainer = (bound: Record<string, unknown>): { instance: (key: string, value: unknown) => void, make: (key: string) => unknown, bound: Record<string, unknown> } => ({
  bound,
  make: (key: string) => bound[key],
  instance: (key: string, value: unknown) => { bound[key] = value }
})

describe('BrowserRequestAliasHook', () => {
  it('binds `request` to the very event bound as `event`', () => {
    const event = { method: 'GET' }
    const container = makeContainer({ event })

    BrowserRequestAliasHook(container as unknown as IContainer)

    expect(container.bound.request).toBe(event)
  })

  it('does nothing without a container', () => {
    expect(() => BrowserRequestAliasHook()).not.toThrow()
  })
})

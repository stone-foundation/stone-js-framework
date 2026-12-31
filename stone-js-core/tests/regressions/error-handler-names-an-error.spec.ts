import { describe, it, expect } from 'vitest'
import { StoneApp } from '../../src/decorators/StoneApp'
import { StoneFactory } from '../../src/StoneFactory'
import { ErrorHandler } from '../../src/decorators/ErrorHandler'
import { AdapterErrorHandler } from '../../src/decorators/AdapterErrorHandler'
import { defineStoneApp } from '../../src/blueprint/BlueprintUtils'
import { defineErrorHandler } from '../../src/blueprint/KernelUtils'
import { defineAdapterErrorHandler } from '../../src/blueprint/AdapterUtils'
import { IBlueprint } from '../../src/declarations'

/**
 * An error handler names the errors it handles, or the application says it cannot start.
 *
 * A handler with no `error` to name registered nothing useful, silently (the key `undefined`): the
 * application started and the errors it was meant for went to the default handler. It is refused
 * at startup, naming the class, for the declarative forms and for `define*`.
 *
 * Real `StoneFactory`, real decorators and `define*` helpers.
 */

/** The smallest adapter that is still one: `run()` hands back the blueprint the run was built from. */
const adapter = {
  stone: {
    adapters: [{ platform: 'blueprint', default: true, resolver: (blueprint: unknown) => ({ run: async () => blueprint }) }]
  }
}

const app = (name: string): object => defineStoneApp(() => 'handled', { name })

describe('an error handler with no error to name', () => {
  it('stops a declarative application at startup, and names the class', async () => {
    @ErrorHandler({} as any)
    class Unnamed { handle (): string { return 'never' } }

    await expect(StoneFactory.create({ modules: [app('NoError'), Unnamed, adapter] }).run())
      .rejects.toThrow(/Unnamed.*error/s)
  })

  it('stops an imperative application where the handler is defined', () => {
    expect(() => defineErrorHandler(() => 'never', { error: undefined } as any)).toThrow(/error/i)
    expect(() => defineErrorHandler(() => 'never', {} as any)).toThrow(/error/i)
    expect(() => defineErrorHandler(() => 'never', { error: [] })).toThrow(/error/i)
  })

  it('stops an application whose adapter error handler names no error, declarative and imperative', async () => {
    @AdapterErrorHandler({} as any)
    class UnnamedAdapterHandler { handle (): string { return 'never' } }

    await expect(StoneFactory.create({ modules: [app('NoAdapterError'), UnnamedAdapterHandler, adapter] }).run())
      .rejects.toThrow(/UnnamedAdapterHandler.*error/s)

    expect(() => defineAdapterErrorHandler((() => 'never') as any, { error: undefined } as any)).toThrow(/error/i)
    expect(() => defineAdapterErrorHandler((() => 'never') as any, { error: '' } as any)).toThrow(/error/i)
  })

  it('still registers a handler that names one error, several, or the default', async () => {
    @ErrorHandler({ error: 'RuntimeError' })
    class One { handle (): string { return 'one' } }

    @ErrorHandler({ error: ['TypeError', 'RangeError'] })
    class Several { handle (): string { return 'several' } }

    const blueprint = await StoneFactory.create({
      modules: [app('Named'), One, Several, defineErrorHandler(() => 'fallback', { error: 'default' }), adapter]
    }).run<IBlueprint>()

    expect(blueprint.get('stone.kernel.errorHandlers.RuntimeError.module')).toBe(One)
    expect(blueprint.get('stone.kernel.errorHandlers.TypeError.module')).toBe(Several)
    expect(blueprint.get('stone.kernel.errorHandlers.RangeError.module')).toBe(Several)
    expect(blueprint.has('stone.kernel.errorHandlers.default')).toBe(true)
    expect(blueprint.has('stone.kernel.errorHandlers.undefined')).toBe(false)
  })
})

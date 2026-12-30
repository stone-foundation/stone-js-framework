import { describe, it, expect } from 'vitest'
import { StoneApp } from '../../src/decorators/StoneApp'
import { StoneFactory } from '../../src/StoneFactory'
import { getBlueprint } from '../../src/decorators/Metadata'
import { Configuration } from '../../src/decorators/Configuration'
import { ConfigMiddleware } from '../../src/decorators/ConfigMiddleware'
import { defineConfig, defineStoneApp } from '../../src/blueprint/BlueprintUtils'

/**
 * A run never writes into the declaration it was built from.
 *
 * The blueprint a decorator writes on a class (and the one `defineStoneApp` returns) is a
 * declaration. A run builds its own blueprint from it, then keeps writing: configurations, blueprint
 * middleware, providers. If those writes reached the declaration, the second run of the same class
 * would start from the leftovers of the first one: duplicated entries, and a first application that
 * answers 500 (`Duplicate route detected`) once a second one has been booted from the same class.
 *
 * Everything here runs the real `StoneFactory`: real decorators, real blueprint builder, real
 * configurations, no mock. The adapter is the smallest real one: it hands the blueprint back.
 *
 * Each test declares its own application: a test that left a trace in a shared class would make
 * the next one fail for a reason that is not its own.
 */

/** The smallest adapter that is still one: `run()` returns the blueprint the run was built from. */
const makeAdapter = (): object => ({
  stone: {
    adapters: [{ platform: 'blueprint', default: true, resolver: (blueprint: unknown) => ({ run: async () => blueprint }) }]
  }
})

const mainHandler = (): string => 'handled'

class Audit {
  handle (context: any, next: (context: any) => unknown): unknown {
    context.blueprint.add('stone.kernel.middleware', [{ module: Audit, isClass: true }])
    return next(context)
  }
}

/** A writer the way applications have them: it adds to an array and sets a value in a nested object. */
function writeAtRunTime (blueprint: any): void {
  blueprint.add('stone.kernel.middleware', [{ module: Audit, isClass: true }])
  blueprint.set('stone.logger.level', 'debug')
  blueprint.set('stone.kernel.runtimeFlag', true)
}

/** A decorated application, with the configuration and the blueprint middleware that write at boot. */
function declareApplication (name: string): { Application: any, modules: () => unknown[] } {
  @ConfigMiddleware()
  class BlueprintStep {
    handle (context: any, next: (context: any) => unknown): unknown {
      context.blueprint.add('stone.services', [{ module: Audit, isClass: true, alias: 'audit' }])
      return next(context)
    }
  }

  @Configuration()
  class RunTimeSettings {
    configure (blueprint: any): void { writeAtRunTime(blueprint) }
  }

  @StoneApp({ name })
  class Application { handle (): string { return 'handled' } }

  // One adapter blueprint for every run: a module's blueprint is a constant, shared by the runs.
  const adapter = makeAdapter()

  return { Application, modules: () => [Application, RunTimeSettings, BlueprintStep, adapter] }
}

/** A deep copy that keeps functions, classes and class instances by reference: a snapshot to compare with. */
function snapshot (value: any): any {
  if (Array.isArray(value)) { return value.map(snapshot) }
  if (value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, snapshot(item)]))
  }
  return value
}

function deepFreeze (value: any): any {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) { return value }
  if (!Array.isArray(value) && Object.getPrototypeOf(value) !== Object.prototype) { return value }
  Object.freeze(value)
  Object.values(value).forEach(deepFreeze)
  return value
}

/** How many times the `Audit` middleware is registered on a blueprint (once, if the run wrote it once). */
const audits = (blueprint: any): number => blueprint.get('stone.kernel.middleware').filter((m: any) => m.module === Audit).length

const boot = async (modules: unknown[]): Promise<any> => await StoneFactory.create({ modules }).run()

describe('a run does not write into the declaration it was built from', () => {
  describe('declarative (decorated class)', () => {
    it('gives the second run the same blueprint as the first, with nothing added twice', async () => {
      const { modules } = declareApplication('Twice')

      const first = await boot(modules())
      const second = await boot(modules())
      const third = await boot(modules())

      expect(audits(second)).toBe(1)
      expect(second.get('stone.services').filter((s: any) => s.alias === 'audit')).toHaveLength(1)
      expect(second.get('stone.blueprint.middleware')).toEqual(first.get('stone.blueprint.middleware'))
      expect(audits(third)).toBe(1)
      expect(third.all()).toEqual(first.all())
    })

    it('leaves the blueprint written on the class byte-for-byte the same after several runs', async () => {
      const { Application, modules } = declareApplication('Twice')
      const declared = snapshot(getBlueprint(Application))

      await boot(modules())
      await boot(modules())
      await boot(modules())

      expect(getBlueprint(Application)).toStrictEqual(declared)
    })

    it('runs when the declaration is frozen (every write goes to the run, none to the class)', async () => {
      const { Application, modules } = declareApplication('Frozen')
      const declared = deepFreeze(getBlueprint(Application))

      const run = await boot(modules())

      expect(audits(run)).toBe(1)
      expect(Object.isFrozen(declared.stone.kernel)).toBe(true)
      expect(declared.stone.kernel.middleware).toEqual([])
    })

    it('does not show one run the values another run set on its own blueprint', async () => {
      const { modules } = declareApplication('Twice')
      const first = await boot(modules())
      first.set('stone.kernel.onlyTheFirstRun', 'yes')
      first.add('stone.kernel.middleware', [{ module: Audit, isClass: true }])
      first.set('stone.logger.level', 'error')

      const second = await boot(modules())

      expect(second.has('stone.kernel.onlyTheFirstRun')).toBe(false)
      expect(audits(second)).toBe(1)
      expect(second.get('stone.logger.level')).toBe('debug')
      expect(audits(first)).toBe(2)
    })

    it('keeps runs in parallel apart', async () => {
      const { modules } = declareApplication('Twice')

      const apps = await Promise.all([boot(modules()), boot(modules()), boot(modules())])
      apps[0].set('stone.kernel.mine', 'A')
      apps[1].add('stone.kernel.middleware', [{ module: Audit, isClass: true }])
      apps[2].set('stone.logger.level', 'error')

      expect(apps.map(app => app.get('stone.kernel.mine'))).toEqual(['A', undefined, undefined])
      expect(apps.map(audits)).toEqual([1, 2, 1])
      expect(apps.map(app => app.get('stone.logger.level'))).toEqual(['debug', 'debug', 'error'])
    })
  })

  describe('imperative (defineStoneApp, defineConfig and plain blueprints)', () => {
    const adapter = makeAdapter()
    const settings = defineConfig(writeAtRunTime)
    const modulesOf = (app: unknown, ...others: unknown[]): unknown[] => [app, settings, adapter, ...others]

    it('leaves the application blueprint, and every module shared between runs, as declared', async () => {
      const app = defineStoneApp(mainHandler, { name: 'Imperative' }, [{ stone: { kernel: { middleware: [] } } }])
      const shared = { stone: { kernel: { tag: 'shared' }, services: [] } }
      const declared = snapshot([app, shared])

      const first = await boot(modulesOf(app, shared))
      const second = await boot(modulesOf(app, shared))
      await boot(modulesOf(app, shared))

      expect(snapshot([app, shared])).toStrictEqual(declared)
      expect(audits(second)).toBe(1)
      // Everything but the lifecycle hooks: `defineConfig` builds a new closure for each run.
      const { lifecycleHooks: _first, ...firstRun } = first.get('stone')
      const { lifecycleHooks: _second, ...secondRun } = second.get('stone')
      expect(secondRun).toEqual(firstRun)
    })

    it('leaves a blueprint constant shared by the application and its adapter as declared', async () => {
      // The shape of a module's exported blueprint: the adapter's own entry, with its own middleware.
      const adapterConstant: any = {
        stone: {
          adapters: [{ platform: 'blueprint', default: false, middleware: [] as unknown[], resolver: (blueprint: unknown) => ({ run: async () => blueprint }) }]
        }
      }
      const app = defineStoneApp(mainHandler, { name: 'Imperative' }, [adapterConstant])
      const declared = snapshot([app, adapterConstant])
      // What a platform does once the current adapter is selected: it writes on the selected entry.
      const afterSelection = {
        stone: {
          blueprint: {
            middleware: [{
              priority: 100,
              module: async (context: any, next: (context: any) => Promise<unknown>) => {
                context.blueprint.add('stone.adapter.middleware', [{ module: Audit, isClass: true }])
                context.blueprint.set('stone.adapter.default', true)
                return await next(context)
              }
            }]
          }
        }
      }

      const run = await boot([app, afterSelection])
      await boot([app, afterSelection])

      expect(run.get('stone.adapter.default')).toBe(true)
      expect(run.get('stone.adapter.middleware')).toHaveLength(1)
      expect(snapshot([app, adapterConstant])).toStrictEqual(declared)
    })

    it('runs when the application blueprint is frozen', async () => {
      const app = deepFreeze(defineStoneApp(mainHandler, { name: 'Imperative' }, []))

      const run = await boot(modulesOf(app))

      expect(audits(run)).toBe(1)
    })

    it('does not show a run what another one set at run time', async () => {
      const app = defineStoneApp(mainHandler, { name: 'Imperative' }, [])
      const first = await boot(modulesOf(app))
      first.set('stone.kernel.onlyTheFirstRun', 'yes')

      const second = await boot(modulesOf(app))

      expect(second.has('stone.kernel.onlyTheFirstRun')).toBe(false)
    })
  })

  describe('with a handler in each of the three forms', () => {
    class ClassHandler { handle (): string { return 'class' } }
    const factoryHandler = (): (() => string) => () => 'factory'
    const functionHandler = (): string => 'function'

    it.each([
      ['a class', () => defineStoneApp(ClassHandler, { name: 'Forms', isClass: true } as any)],
      ['a factory', () => defineStoneApp(factoryHandler, { name: 'Forms', isFactory: true } as any)],
      ['a function', () => defineStoneApp(functionHandler, { name: 'Forms' })]
    ])('keeps the declaration of an application whose handler is %s', async (_form, declare) => {
      const app: any = declare()
      const declared = snapshot(app)

      const adapter = makeAdapter()
      const first = await boot([app, adapter])
      const second = await boot([app, adapter])
      second.set('stone.kernel.eventHandler.isClass', 'changed at run time')
      second.set('stone.kernel.eventHandler.params', ['changed at run time'])

      expect(snapshot(app)).toStrictEqual(declared)
      expect(first.get('stone.kernel.eventHandler')).toEqual(declared.stone.kernel.eventHandler)
      expect(first.get('stone.kernel.eventHandler.module')).toBe(app.stone.kernel.eventHandler.module)
    })
  })
})

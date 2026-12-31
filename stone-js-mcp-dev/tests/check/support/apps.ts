import { z } from 'zod'
import { stoneApp, defineConfig, defineStoneApp, StoneApp, Configuration } from '@stone-js/core'
import type { IBlueprint } from '@stone-js/core'
import { NodeHttp, nodeHttpAdapterBlueprint } from '@stone-js/node-http-adapter'
import { NodeConsole, nodeConsoleAdapterBlueprint } from '@stone-js/node-cli-adapter'
import { Controller, Get, GET, Routing, defineRoutes, routerBlueprint } from '@stone-js/router'
import { bootForCheck } from '../../../src/check/boot'
import type { CheckSnapshot } from '../../../src/check/declarations'

/**
 * Small real applications, one per thing `stone check` can find, each written twice: with the
 * decorators and with the `define*` helpers. They are booted through the real blueprint builder, the
 * same one `stone dev` runs, so what the rules see is what an application really resolves to.
 *
 * Each call builds new classes and new blueprints. An application is booted once per process, and the
 * decorators write what they declare onto their class, so booting the same classes again in one test
 * file would see the first boot's routes as well.
 */

/** The applications, by what is wrong with them (or `passing`: nothing is). */
export type AppName = 'passing' | 'noAdapter' | 'noDefaultAdapter' | 'misspeltKeys' | 'routeOptionTypo' | 'routeWithoutPath' | 'duplicateRoute' | 'noEventHandler' | 'validating'

/** A handler for a route. */
const welcome = (): string => 'welcome'

/**
 * A second adapter that is not the HTTP one. The HTTP adapter marks itself as the default when nothing
 * else is, so "several adapters and none is the default" can only be written with two others.
 */
const brokerAdapter = (): unknown => ({ stone: { adapters: [{ platform: 'broker', variant: 'server', current: false, default: false, resolver: () => ({ run: async () => undefined }) }] } })

/** A configuration class is the declarative way to write `stone.*` keys by hand. */
const configuring = (configure: (blueprint: IBlueprint) => void): new () => unknown => {
  @Configuration()
  class Configure { configure (blueprint: IBlueprint): void { configure(blueprint) } }
  return Configure
}

// ---- Declarative flavour -------------------------------------------------------------------------

/** What each decorated application is made of, in classes built for this call alone. */
export const declarative = (): Record<AppName, unknown[]> => {
  /** The controller every decorated application shares. */
  @Controller('/tasks', { name: 'tasks' })
  class TaskController {
    @Get('/', { name: 'list' })
    list (): string { return 'tasks' }
  }

  /** The same controller with a mistake a route option can carry: `validate` is not `validation`. */
  @Controller('/notes', { name: 'notes' })
  class NoteController {
    @Get('/', { name: 'list', validate: { query: z.object({}) } } as any)
    list (): string { return 'notes' }
  }

  /** Two controllers that answer the same path and verb. */
  @Controller('/same')
  class FirstController {
    @Get('/')
    index (): string { return 'first' }
  }

  @Controller('/same')
  class SecondController {
    @Get('/')
    index (): string { return 'second' }
  }

  /** A group with no path: the router drops it and the route inside it. */
  @Controller('', { name: 'orphans' })
  class OrphanController {
    @Get('/lost', { name: 'lost' })
    lost (): string { return 'lost' }
  }


  @Routing()
  @NodeHttp({ default: true })
  @StoneApp({ name: 'Passing' })
  class PassingApp {}

  @Routing()
  @StoneApp({ name: 'NoAdapter' })
  class NoAdapterApp {}

  @Routing()
  @NodeConsole()
  @StoneApp({ name: 'NoDefaultAdapter' }, [brokerAdapter()] as any)
  class NoDefaultAdapterApp {}

  @Routing()
  @NodeHttp({ default: true })
  @StoneApp({ name: 'Misspelt' }, [{ stone: { kernal: { eventHandler: undefined }, loger: { level: 'debug' } } }])
  class MisspeltKeysApp {}

  @Routing()
  @NodeHttp({ default: true })
  @StoneApp({ name: 'Typo' })
  class RouteTypoApp {}

  @Routing()
  @NodeHttp({ default: true })
  @StoneApp({ name: 'Orphans' })
  class RouteWithoutPathApp {}

  @Routing()
  @NodeHttp({ default: true })
  @StoneApp({ name: 'Duplicates' })
  class DuplicateRouteApp {}

  @NodeHttp({ default: true })
  @StoneApp({ name: 'NoHandler' })
  class NoEventHandlerApp {}

  @Routing()
  @NodeHttp({ default: true })
  @StoneApp({ name: 'Validating' }, [{ stone: { validation: { onFailure: 'reject' } } }])
  class ValidatingApp {}

  return {
    passing: [PassingApp, TaskController],
    noAdapter: [NoAdapterApp, TaskController],
    noDefaultAdapter: [NoDefaultAdapterApp, TaskController],
    misspeltKeys: [MisspeltKeysApp, TaskController],
    routeOptionTypo: [RouteTypoApp, NoteController],
    routeWithoutPath: [RouteWithoutPathApp, OrphanController],
    duplicateRoute: [DuplicateRouteApp, FirstController, SecondController],
    noEventHandler: [NoEventHandlerApp],
    validating: [ValidatingApp, TaskController]
  }
}

// ---- Imperative flavour --------------------------------------------------------------------------

/** The `define*` application, with the router and whichever adapters it is given. */
const imperativeApp = (name: string, ...blueprints: unknown[]): unknown => defineStoneApp({ name }, blueprints as any[])

/** Mark one adapter as the default, the way every starter's `defineConfig` does. */
const defaultingTo = (platform: string): unknown => defineConfig({
  configure (blueprint: IBlueprint) {
    blueprint.get<Array<{ platform: string, default?: boolean }>>('stone.adapters', []).forEach((adapter) => {
      if (adapter.platform === platform) { adapter.default = true }
    })
  }
})

/** What each `define*` application is made of, in blueprints built for this call alone. */
export const imperative = (): Record<AppName, unknown[]> => {
  const tasks = defineRoutes([[welcome, { path: '/tasks', method: GET, name: 'tasks.list' }]])

  return {
    passing: [imperativeApp('Passing', routerBlueprint, nodeHttpAdapterBlueprint), defaultingTo('node_http'), tasks],
    noAdapter: [imperativeApp('NoAdapter', routerBlueprint), tasks],
    noDefaultAdapter: [imperativeApp('NoDefaultAdapter', routerBlueprint, nodeConsoleAdapterBlueprint), brokerAdapter(), tasks],
    misspeltKeys: [
      imperativeApp('Misspelt', routerBlueprint, nodeHttpAdapterBlueprint),
      defaultingTo('node_http'),
      tasks,
      configuring((blueprint) => { blueprint.set('stone.kernal.timeout', 1).set('stone.loger.level', 'debug') })
    ],
    routeOptionTypo: [
      imperativeApp('Typo', routerBlueprint, nodeHttpAdapterBlueprint),
      defaultingTo('node_http'),
      defineRoutes([[welcome, { path: '/notes', method: GET, name: 'notes.list', validate: { query: {} } } as any]])
    ],
    routeWithoutPath: [
      imperativeApp('Orphans', routerBlueprint, nodeHttpAdapterBlueprint),
      defaultingTo('node_http'),
      defineRoutes([{ name: 'orphans', children: [{ path: '/lost', method: GET, handler: { module: welcome } }] } as any])
    ],
    duplicateRoute: [
      imperativeApp('Duplicates', routerBlueprint, nodeHttpAdapterBlueprint),
      defaultingTo('node_http'),
      defineRoutes([[welcome, { path: '/same', method: GET }], [() => 'again', { path: '/same', method: GET }]])
    ],
    noEventHandler: [imperativeApp('NoHandler', nodeHttpAdapterBlueprint), defaultingTo('node_http')],
    validating: [
      imperativeApp('Validating', routerBlueprint, nodeHttpAdapterBlueprint),
      defaultingTo('node_http'),
      tasks,
      { stone: { validation: { onFailure: 'reject' } } }
    ]
  }
}

/**
 * Boot an application for the check, the way the generated entry does.
 *
 * @param modules - The application's modules.
 * @returns What the build left behind.
 */
export const boot = async (modules: unknown[]): Promise<CheckSnapshot> => await bootForCheck({ stoneApp: stoneApp as any, modules })

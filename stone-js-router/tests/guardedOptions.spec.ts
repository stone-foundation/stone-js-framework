import { SetupError, StoneApp, StoneBlueprint, defineStoneApp } from '@stone-js/core'
import { Get } from '../src/decorators/Get'
import { Post } from '../src/decorators/Post'
import { Routing } from '../src/decorators/Routing'
import { EventHandler } from '../src/decorators/EventHandler'
import { defineRoutes } from '../src/blueprint/KernelUtils'
import { routerBlueprint } from '../src/options/RouterBlueprint'
// The modules the router leaves to enforce what a route declares, and the real kernel to run them in,
// reached by path: this package declares no dependency on them, and declaring seven is a lockfile
// change. What these tests assert is that an application reaches the right outcome through the real
// blueprint build, so the real modules are the only honest way to build one.
import { Auth } from '../../stone-js-auth/src/decorators/Auth'
import { Authz } from '../../stone-js-authz/src/decorators/Authz'
import { Can } from '../../stone-js-authz/src/decorators/Can'
import { Protect } from '../../stone-js-auth/src/decorators/Protect'
import { Validate } from '../../stone-js-validation/src/decorators/Validate'
import { Throttle } from '../../stone-js-rate-limit/src/decorators/Throttle'
import { Returns } from '../../stone-js-resources/src/decorators/Returns'
import { Resources } from '../../stone-js-resources/src/decorators/Resources'
import { RateLimit } from '../../stone-js-rate-limit/src/decorators/RateLimit'
import { Validation } from '../../stone-js-validation/src/decorators/Validation'
import { defineResource } from '../../stone-js-resources/src/defineResource'
import { authBlueprint } from '../../stone-js-auth/src/options/AuthBlueprint'
import { authzBlueprint } from '../../stone-js-authz/src/options/AuthzBlueprint'
import { httpCoreBlueprint } from '../../stone-js-http-core/src/options/HttpConfig'
import { rateLimitBlueprint } from '../../stone-js-rate-limit/src/options/RateLimitBlueprint'
import { resourcesBlueprint } from '../../stone-js-resources/src/options/ResourcesBlueprint'
import { validationBlueprint } from '../../stone-js-validation/src/options/ValidationBlueprint'
import { TestClient, TestResponse } from '../../stone-js-testing/src/TestClient'
import { createTestApp } from '../../stone-js-testing/src/createTestApp'
import { makeIncomingHttpEvent } from '../../stone-js-testing/src/http'

/**
 * A route that declares what an enabled module enforces (`auth`, `authz`, `validation`, `rateLimit`,
 * `resource`, or the handler decorator that says the same) is read by a route middleware that only
 * exists once the module is enabled. In an application that did not enable it the declaration was
 * ignored without a word: the application started, and the route answered anybody. Measured before
 * the fix for every row below, in the three forms (imperative route, route option of a decorator,
 * handler decorator): the application boots and the "protected" route serves an anonymous caller, the
 * "throttled" route serves every request, the "shaped" route returns the whole model.
 *
 * Wanted: the application refuses to start, and says which route declares what, and which package to
 * enable. A guard that is declared and not enforced must not read as a guard that holds.
 */

const model = { id: 1, secret: 'do-not-leak' }
const schema = { safeParse: (value: any) => (typeof value?.name === 'string' ? { success: true, data: value } : { success: false, error: { issues: [{ message: 'name required' }] } }) }
const resource = defineResource({ schema: { safeParse: (value: any) => ({ success: true, data: { id: value.id } }) } })

const start = async (modules: unknown[]): Promise<TestClient> => await createTestApp({ envFile: false, modules })

/** The error the application refuses to start with, or `undefined` when it started. */
const startError = async (modules: unknown[]): Promise<Error | undefined> => {
  return await start(modules).then(() => undefined, (error: Error) => error)
}

const call = async (app: TestClient, url = '/guarded'): Promise<TestResponse> => {
  return await app.send(makeIncomingHttpEvent({ method: 'POST', url, body: { id: 1 } }))
}

interface Guard {
  option: string
  package: string
  decorator: string
  /** What a route writes. */
  declare: Record<string, unknown>
  /** The handler decorator that says the same thing. */
  decorate: () => MethodDecorator
  /** The imperative activation of the module. */
  blueprint: StoneBlueprint
  /** The declarative activation of the module. */
  activation: () => ClassDecorator
  /** What the module does with the declaration once enabled. */
  enforces: (app: TestClient, url?: string) => Promise<void>
}

const guards: Guard[] = [
  {
    option: 'auth',
    package: '@stone-js/auth',
    decorator: '@Protect',
    declare: { auth: true },
    decorate: () => Protect(),
    blueprint: authBlueprint,
    activation: () => Auth(),
    enforces: async (app, url) => { expect((await call(app, url)).statusCode).toBe(401) }
  },
  {
    option: 'authz',
    package: '@stone-js/authz',
    decorator: '@Can',
    declare: { authz: { action: 'delete', subject: 'Task' } },
    decorate: () => Can('delete', 'Task'),
    blueprint: authzBlueprint,
    activation: () => Authz(),
    enforces: async (app, url) => { expect((await call(app, url)).statusCode).toBe(403) }
  },
  {
    option: 'validation',
    package: '@stone-js/validation',
    decorator: '@Validate',
    declare: { validation: { body: schema } },
    decorate: () => Validate({ body: schema } as never),
    blueprint: validationBlueprint,
    activation: () => Validation(),
    // The status a failed validation answers is not this test's to pin; that it is not served is.
    enforces: async (app, url) => { expect((await call(app, url)).content).not.toEqual(model) }
  },
  {
    option: 'rateLimit',
    package: '@stone-js/rate-limit',
    decorator: '@Throttle',
    declare: { rateLimit: { max: 1, window: 60, by: 'address' } },
    decorate: () => Throttle({ max: 1, window: 60, by: 'address' }),
    blueprint: rateLimitBlueprint,
    activation: () => RateLimit(),
    enforces: async (app, url) => {
      expect((await call(app, url)).content).toEqual(model)
      expect((await call(app, url)).statusCode).toBe(429)
    }
  },
  {
    option: 'resource',
    package: '@stone-js/resources',
    decorator: '@Returns',
    declare: { resource },
    decorate: () => Returns(resource),
    blueprint: resourcesBlueprint,
    activation: () => Resources(),
    enforces: async (app, url) => { expect((await call(app, url)).content).toEqual({ id: 1 }) }
  }
]

/** An application with a router, and the modules it enabled by blueprint, declaring on an imperative route. */
const imperative = (guard: Guard, enabled: boolean): unknown[] => [
  defineStoneApp({ name: 'imperative' }, [httpCoreBlueprint, routerBlueprint, ...(enabled ? [guard.blueprint] : [])]),
  defineRoutes([[() => model, { path: '/guarded', method: 'POST', ...guard.declare }] as never])
]

/** The same, declaring on the route option of a decorator; the module enabled by its decorator or not at all. */
const declared = (guard: Guard, enabled: boolean): unknown[] => {
  const activation = guard.activation()

  @EventHandler('/c')
  class Controller {
    // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
    @Post('/guarded', guard.declare)
    read (): unknown { return model }
  }

  @Routing()
  @StoneApp({ name: 'declared' })
  class Plain {}

  @Routing()
  @activation
  @StoneApp({ name: 'declared' })
  class Enabled {}

  return [httpCoreBlueprint, enabled ? Enabled : Plain, Controller]
}

/** The same, declaring on the handler with the decorator that says it. */
const decorated = (guard: Guard, enabled: boolean): unknown[] => {
  const activation = guard.activation()
  const decorate = guard.decorate()

  @EventHandler('/d')
  class Controller {
    // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
    @Post('/guarded')
    // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
    @decorate
    read (): unknown { return model }
  }

  @Routing()
  @StoneApp({ name: 'decorated' })
  class Plain {}

  @Routing()
  @activation
  @StoneApp({ name: 'decorated' })
  class Enabled {}

  return [httpCoreBlueprint, enabled ? Enabled : Plain, Controller]
}

describe('Behaviour change: a declaration that nothing enforces stops the application, it no longer answers everyone', () => {
  describe.each(guards)('a route that declares $option in an application that did not enable $package', (guard) => {
    it('refuses to start, naming the route, the option and the package (imperative route)', async () => {
      const error = await startError(imperative(guard, false))

      expect(error, 'the application started and would have served the route to anybody').toBeDefined()
      expect(error).toBeInstanceOf(SetupError)
      expect(error?.message).toContain('POST /guarded')
      expect(error?.message).toContain(`\`${guard.option}\``)
      expect(error?.message).toContain(guard.package)
    })

    it('refuses to start, naming the route, the option and the package (route option of a decorator)', async () => {
      const error = await startError(declared(guard, false))

      expect(error, 'the application started and would have served the route to anybody').toBeDefined()
      expect(error).toBeInstanceOf(SetupError)
      expect(error?.message).toContain('POST /c/guarded')
      expect(error?.message).toContain(`\`${guard.option}\``)
      expect(error?.message).toContain(guard.package)
    })

    it('refuses to start, naming the route, the decorator and the package (handler decorator)', async () => {
      const error = await startError(decorated(guard, false))

      expect(error, 'the application started and would have served the route to anybody').toBeDefined()
      expect(error).toBeInstanceOf(SetupError)
      expect(error?.message).toContain('POST /d/guarded')
      expect(error?.message).toContain(guard.decorator)
      expect(error?.message).toContain(guard.package)
    })

    it('says how to get out of it, whichever way the module is enabled', async () => {
      const error = await startError(imperative(guard, false))

      expect(error?.message).toMatch(/Enable .* with .*Blueprint/)
      expect(error?.message).toContain('stone.router.enforcedOptions')
      expect(error?.message).toContain('a gateway in front of the application')
    })
  })
})

describe('the same declarations in an application that enabled the module: nothing changes', () => {
  describe.each(guards)('$option with $package', (guard) => {
    it('starts and enforces, when the module is enabled by its blueprint (imperative route)', async () => {
      await guard.enforces(await start(imperative(guard, true)))
    })

    it('starts and enforces, when the module is enabled by its decorator (route option of a decorator)', async () => {
      await guard.enforces(await start(declared(guard, true)), '/c/guarded')
    })

    it('starts and enforces, when the module is enabled by its decorator (handler decorator)', async () => {
      await guard.enforces(await start(decorated(guard, true)), '/d/guarded')
    })
  })

  it('starts with every module enabled and every declaration on one route', async () => {
    @EventHandler('/all')
    class Controller {
      // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
      @Post('/guarded', { auth: true, authz: { action: 'read', subject: 'Task' }, validation: schema, rateLimit: { max: 5, window: 60, by: 'address' }, resource })
      read (): unknown { return model }
    }

    @Routing()
    @Auth()
    @Authz()
    @Validation()
    @RateLimit()
    @Resources()
    @StoneApp({ name: 'everything' })
    class Application {}

    expect(await startError([httpCoreBlueprint, Application, Controller])).toBeUndefined()
  })
})

describe('what is not a declaration of a module is left alone', () => {
  it('lets an application declare an option of its own on a route', async () => {
    const app = await start([
      defineStoneApp({ name: 'custom' }, [httpCoreBlueprint, routerBlueprint]),
      defineRoutes([[() => model, { path: '/guarded', method: 'POST', tenant: 'acme', audit: { level: 2 }, locale: 'fr' }] as never])
    ])

    expect((await call(app)).content).toEqual(model)
  })

  it('lets an application declare an option of its own on a decorated route', async () => {
    @EventHandler('/c')
    class Controller {
      // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
      @Post('/guarded', { tenant: 'acme' })
      read (): unknown { return model }
    }

    @Routing()
    @StoneApp({ name: 'custom' })
    class Application {}

    const app = await start([httpCoreBlueprint, Application, Controller])

    expect((await call(app, '/c/guarded')).content).toEqual(model)
  })

  it('does not read an option set to `undefined` as a declaration', async () => {
    const app = await start([
      defineStoneApp({ name: 'undefined' }, [httpCoreBlueprint, routerBlueprint]),
      defineRoutes([[() => model, { path: '/guarded', method: 'POST', auth: undefined, authz: undefined, validation: undefined }] as never])
    ])

    expect((await call(app)).content).toEqual(model)
  })

  it('does not read a decorator of another handler, or another method of the same handler, as the route\'s', async () => {
    class Controller {
      // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
      @Protect()
      private () { return 'private' }

      open (): unknown { return model }
    }

    const app = await start([
      defineStoneApp({ name: 'neighbours' }, [httpCoreBlueprint, routerBlueprint]),
      defineRoutes([[Controller, { path: '/guarded', method: 'POST', isClass: true, action: 'open' }] as never])
    ])

    expect((await call(app)).content).toEqual(model)
  })

  it('serves an application without any of these declarations exactly as before', async () => {
    const app = await start([
      defineStoneApp({ name: 'plain' }, [httpCoreBlueprint, routerBlueprint]),
      defineRoutes([[() => model, { path: '/guarded', method: 'POST' }] as never])
    ])

    expect((await call(app)).content).toEqual(model)
  })

  it('serves an application with a router and no route at all', async () => {
    expect(await startError([defineStoneApp({ name: 'empty' }, [httpCoreBlueprint, routerBlueprint])])).toBeUndefined()
  })
})

describe('where a declaration is looked for', () => {
  it('finds it on a group, once, whatever the routes under it', async () => {
    @EventHandler('/group', { auth: true } as never)
    class Controller {
      // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
      @Post('/one')
      one (): unknown { return model }

      // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
      @Post('/two')
      two (): unknown { return model }
    }

    @Routing()
    @StoneApp({ name: 'group' })
    class Application {}

    const error = await startError([httpCoreBlueprint, Application, Controller])

    expect(error?.message).toContain('/group')
    expect(error?.message).toContain('@stone-js/auth')
    expect(error?.message.match(/\/group/g)).toHaveLength(1)
  })

  it('finds it on a route added by a later blueprint middleware, as a module adds its own endpoint', async () => {
    const lateRoute = {
      stone: {
        blueprint: {
          middleware: [{
            priority: 5,
            module: async (context: any, next: (context: any) => Promise<any>) => {
              const blueprint = await next(context)
              blueprint.add('stone.router.definitions', [{ path: '/late', method: 'GET', auth: true, handler: () => 'late' }])
              return blueprint
            }
          }]
        }
      }
    }

    const error = await startError([defineStoneApp({ name: 'late' }, [httpCoreBlueprint, routerBlueprint, lateRoute as never])])

    expect(error?.message).toContain('GET /late')
    expect(error?.message).toContain('@stone-js/auth')
  })

  it('finds it on a route that answers several paths and several methods, and says them all', async () => {
    const error = await startError([
      defineStoneApp({ name: 'several' }, [httpCoreBlueprint, routerBlueprint]),
      defineRoutes([[() => model, { path: ['/a', '/b'], methods: ['GET', 'POST'], auth: true }] as never])
    ])

    expect(error?.message).toContain('GET, POST /a | /b')
  })

  it('finds it on a route with no method, which the router serves as GET', async () => {
    const error = await startError([
      defineStoneApp({ name: 'default-method' }, [httpCoreBlueprint, routerBlueprint]),
      defineRoutes([[() => model, { path: '/default', auth: true }] as never])
    ])

    expect(error?.message).toContain('GET /default')
  })

  it('reads every offending route in one error, not the first one only', async () => {
    const error = await startError([
      defineStoneApp({ name: 'many' }, [httpCoreBlueprint, routerBlueprint]),
      defineRoutes([
        [() => model, { path: '/one', method: 'GET', auth: true }] as never,
        [() => model, { path: '/two', method: 'POST', authz: 'task.delete', validation: schema }] as never,
        [() => model, { path: '/fine', method: 'GET' }] as never
      ])
    ])

    expect(error?.message).toContain('GET /one')
    expect(error?.message).toContain('POST /two')
    expect(error?.message).toContain('`authz`')
    expect(error?.message).toContain('`validation`')
    expect(error?.message).not.toContain('/fine')
  })

  it('says a route that declares an option and carries its decorator once, naming the option', async () => {
    class Controller {
      // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
      @Protect()
      read (): unknown { return model }
    }

    const error = await startError([
      defineStoneApp({ name: 'both' }, [httpCoreBlueprint, routerBlueprint]),
      defineRoutes([[Controller, { path: '/both', method: 'GET', isClass: true, action: 'read', auth: true }] as never])
    ])

    expect(error?.message.match(/GET \/both/g)).toHaveLength(1)
    expect(error?.message).toContain('`auth`')
    expect(error?.message).not.toContain('@Protect')
  })

  it('reads the handler of a route under a group, as the router merges it', async () => {
    @EventHandler('/g')
    class Controller {
      // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
      @Get('/read')
      // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
      @Throttle({ max: 1, window: 60, by: 'address' })
      read (): unknown { return model }

      // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
      @Get('/other')
      other (): unknown { return model }
    }

    @Routing()
    @StoneApp({ name: 'merged' })
    class Application {}

    const error = await startError([httpCoreBlueprint, Application, Controller])

    expect(error?.message).toContain('GET /g/read')
    expect(error?.message).toContain('@Throttle')
    expect(error?.message).not.toContain('/g/other')
  })
})

describe('how the handler of a route is found', () => {
  class Controller {
    // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
    @Protect()
    read (): unknown { return model }
  }

  it('gives a route the handler of its group when it names none of its own', async () => {
    const error = await startError([
      defineStoneApp({ name: 'inherited' }, [httpCoreBlueprint, routerBlueprint]),
      defineRoutes([{ path: '/g', handler: { module: Controller, isClass: true, action: 'read' }, children: [{ path: '/x', method: 'GET' }] } as never])
    ])

    expect(error?.message).toContain('GET /g/x')
    expect(error?.message).toContain('@Protect')
  })

  it('reads a handler that names no action by any of its module\'s declarations, as the module does', async () => {
    const error = await startError([
      defineStoneApp({ name: 'no-action' }, [httpCoreBlueprint, routerBlueprint]),
      defineRoutes([{ path: '/any', method: 'GET', handler: { module: Controller, isClass: true } } as never])
    ])

    expect(error?.message).toContain('GET /any')
    expect(error?.message).toContain('@Protect')
  })

  it('reads past a definition that is not an object, which is for the router to refuse', async () => {
    const error = await startError([
      defineStoneApp({ name: 'not-an-object' }, [httpCoreBlueprint, routerBlueprint]),
      defineRoutes([null as never, [() => model, { path: '/a', method: 'GET', auth: true }] as never])
    ])

    expect(error?.message).toContain('GET /a')
  })
})

describe('who may say a declaration is enforced', () => {
  it('lets an application that enforces an option itself say so, which is what a custom middleware needs', async () => {
    const own = { stone: { router: { enforcedOptions: ['auth'] } } }

    const app = await start([
      defineStoneApp({ name: 'own-middleware' }, [httpCoreBlueprint, routerBlueprint, own]),
      defineRoutes([[() => model, { path: '/guarded', method: 'POST', auth: 'my-own-scheme' }] as never])
    ])

    expect((await call(app)).content).toEqual(model)
  })

  it('lets a module of its own say which of its options it enforces, and which package to enable otherwise', async () => {
    const audit = (enforced: boolean): StoneBlueprint => ({
      stone: {
        router: {
          guardedOptions: { audit: { package: '@acme/audit', activate: '@Audit() or auditBlueprint' } },
          ...(enforced ? { enforcedOptions: ['audit'] } : {})
        }
      }
    }) as never

    const routes = defineRoutes([[() => model, { path: '/guarded', method: 'POST', audit: true }] as never])

    const error = await startError([defineStoneApp({ name: 'audit' }, [httpCoreBlueprint, routerBlueprint, audit(false)]), routes])

    expect(error?.message).toContain('POST /guarded')
    expect(error?.message).toContain('`audit`')
    expect(error?.message).toContain('@acme/audit')
    expect(error?.message).toContain('@Audit() or auditBlueprint')

    expect(await startError([defineStoneApp({ name: 'audit' }, [httpCoreBlueprint, routerBlueprint, audit(true)]), routes])).toBeUndefined()
  })

  it('has no route to check in an application without the router, and leaves that to the module', async () => {
    // The router is not there to read a route, so this check has nothing to say. The module that reads
    // the declaration refuses the application itself, since without a router nothing reads it.
    @Auth()
    @StoneApp({ name: 'no-router' })
    class Application {
      // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
      @Protect()
      handle (): unknown { return model }
    }

    const error = await startError([httpCoreBlueprint, Application])

    expect(error).toBeInstanceOf(SetupError)
    expect(error?.message).toContain('`@Protect`, but this application has no router')
  })

  it('does not ask anything of an application without the router that declares nothing', async () => {
    @Auth()
    @StoneApp({ name: 'no-router-no-declaration' })
    class Application {
      handle (): unknown { return model }
    }

    expect(await startError([httpCoreBlueprint, Application])).toBeUndefined()
  })
})

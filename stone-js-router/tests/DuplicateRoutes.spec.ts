import { StoneFactory } from '@stone-js/core'
import { Route } from '../src/Route'
import { RouteCollection } from '../src/RouteCollection'
import { RouterError } from '../src/errors/RouterError'
import { defineRoutes } from '../src/blueprint/KernelUtils'
import { routerBlueprint } from '../src/options/RouterBlueprint'

/**
 * A duplicate route is found when the application starts, not when the first request asks for the
 * router. These boot the application for real (blueprint build, hooks, adapter resolution): the only
 * thing replaced is the adapter, which would otherwise bind a port.
 */

class TasksController { list (): any { return {} } }
class ArchiveController { index (): any { return {} } }

const on = (module: any, action: string, path: string, options: Record<string, unknown> = {}): any => ({
  path, method: 'GET', handler: { module, action, isClass: true }, ...options
})

const run = vi.fn(async () => 'serving')
const adapter = { stone: { adapter: { resolver: () => ({ run }) } } }

const boot = async (...definitions: any[]): Promise<unknown> => {
  return await StoneFactory.create({ modules: [adapter, routerBlueprint, defineRoutes(definitions)] }).run()
}

describe('a duplicate route', () => {
  beforeEach(() => { run.mockClear() })

  it('stops the application from starting, naming the method, the path and both handlers', async () => {
    const started = boot(
      on(TasksController, 'list', '/tasks'),
      on(ArchiveController, 'index', '/tasks'),
      on(TasksController, 'list', '/health')
    )

    await expect(started).rejects.toBeInstanceOf(RouterError)
    await expect(started).rejects.toThrow(
      'Duplicate route detected for GET /tasks: it is declared by TasksController@list and ArchiveController@index.'
    )
    // Nothing served: the adapter never ran.
    expect(run).not.toHaveBeenCalled()
  })

  it('is found even when a module adds the second route after the router has scanned its own', async () => {
    // What the OpenAPI, telemetry and MCP modules do: add a route through a blueprint middleware that
    // runs after the router's. The check runs once the whole blueprint is prepared, so it sees it.
    const addsAHealthRoute = async (context: any, next: (context: unknown) => Promise<unknown>): Promise<unknown> => {
      context.blueprint.add('stone.router.definitions', [on(ArchiveController, 'index', '/health')])
      return await next(context)
    }

    const started = StoneFactory.create({
      modules: [
        adapter,
        routerBlueprint,
        { stone: { blueprint: { middleware: [{ module: addsAHealthRoute, priority: 50 }] } } },
        defineRoutes([on(TasksController, 'list', '/health')])
      ]
    }).run()

    await expect(started).rejects.toThrow('Duplicate route detected for GET /health')
    expect(run).not.toHaveBeenCalled()
  })

  it('does not stop an application whose routes are all different', async () => {
    await expect(boot(
      on(TasksController, 'list', '/tasks'),
      on(TasksController, 'list', '/tasks', { method: 'POST' }),
      on(ArchiveController, 'index', '/archive'),
      { path: '/api', children: [on(TasksController, 'list', '/tasks')] },
      { path: '/admin', children: [on(ArchiveController, 'index', '/tasks')] }
    )).resolves.toBe('serving')

    expect(run).toHaveBeenCalledTimes(1)
  })

  it('does not stop an application that never enabled routes', async () => {
    await expect(StoneFactory.create({ modules: [adapter, routerBlueprint] }).run()).resolves.toBe('serving')
  })
})

describe('what makes two routes the same route', () => {
  const create = (options: Record<string, unknown>): Route => Route.create({
    method: 'GET', path: '/tasks', handler: () => ({} as any), ...options
  } as any)

  it('is the method, the path, the domain and the protocol', () => {
    const collection = RouteCollection.create([
      create({}),
      create({ method: 'POST' }),
      create({ path: '/archive' }),
      create({ domain: 'one.example.com' }),
      create({ domain: 'two.example.com' }),
      create({ protocol: 'https' }),
      create({ protocol: 'http' }),
      create({ domain: 'one.example.com', protocol: 'https' })
    ])

    expect(collection.size).toBe(8)
    // Every one of them is still reachable by its method: none overwrote another.
    expect(collection.getRoutesByMethod('GET')).toHaveLength(7)
    expect(collection.getRoutesByMethod('POST')).toHaveLength(1)
  })

  it('names the host and the protocol when they are what the routes share', () => {
    const collection = RouteCollection.create([create({ domain: 'one.example.com', protocol: 'https' })])

    expect(() => collection.add(create({ domain: 'one.example.com', protocol: 'https' })))
      .toThrow('Duplicate route detected for GET /tasks on one.example.com over https:')
  })

  it('still lets an explicit HEAD route replace the one derived from a GET', () => {
    const collection = RouteCollection.create([
      create({ method: 'HEAD', isInternalHeader: true }),
      create({ method: 'HEAD' })
    ])

    expect(collection.getRoutesByMethod('HEAD')).toHaveLength(1)
    expect(collection.getRoutesByMethod('HEAD')[0].getOption('isInternalHeader')).toBeUndefined()
  })

  describe('and how the two handlers are named in the error', () => {
    const clash = (first: Record<string, unknown>, second: Record<string, unknown>): string => {
      try {
        RouteCollection.create([create(first), create(second)])
      } catch (error: any) {
        return error.message
      }
      return ''
    }

    it('names a class handler by class and action, and the default action when it has none', () => {
      const message = clash(
        { handler: { module: TasksController, action: 'list', isClass: true } },
        { handler: { module: ArchiveController, isClass: true } }
      )

      expect(message).toContain('declared by TasksController@list and ArchiveController@handle.')
    })

    it('names a function or a factory handler by its name', () => {
      const message = clash(
        { handler: function listTasks () { return {} } },
        { handler: { module: function makeHandler () { return () => ({}) }, isFactory: true } }
      )

      expect(message).toContain('declared by listTasks and makeHandler.')
    })

    it('says so when a handler has no name, and when the route is a redirect', () => {
      const anonymous = clash(
        { handler: (() => () => ({}))() },
        { handler: undefined, redirect: '/elsewhere' }
      )

      expect(anonymous).toContain('declared by an anonymous handler and a redirect.')
    })
  })
})

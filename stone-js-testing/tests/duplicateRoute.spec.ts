import { defineStoneApp } from '@stone-js/core'
import { httpCoreBlueprint, jsonHttpResponse } from '@stone-js/http-core'
import { defineRoutes, routerBlueprint } from '@stone-js/router'
import { createTestApp } from '../src/createTestApp'
import { makeIncomingHttpEvent } from '../src/http'

/** Two handler classes, the way two controllers are written. */
class TasksController {
  list (): any { return jsonHttpResponse({ from: 'TasksController' }, 200) }
  create (): any { return jsonHttpResponse({ from: 'TasksController#create' }, 201) }
}

class ArchiveController {
  index (): any { return jsonHttpResponse({ from: 'ArchiveController' }, 200) }
}

class HealthController {
  check (): any { return jsonHttpResponse({ ok: true }, 200) }
}

/** A route declared on a class, as `@Get(path)` on a controller method declares it. */
const on = (module: any, action: string, path: string, options: Record<string, unknown> = {}): any => ({
  path, method: 'GET', handler: { module, action, isClass: true }, ...options
})

const bootWith = async (routes: any[]): Promise<Awaited<ReturnType<typeof createTestApp>>> => {
  const Application = defineStoneApp({ name: 'DuplicateRouteApp' }, [httpCoreBlueprint, routerBlueprint])
  return await createTestApp({ modules: [Application, defineRoutes(routes)], envFile: false })
}

describe('two routes with the same method and path', () => {
  it('fail the boot, naming the method, the path and both handlers, instead of answering 500 to every request', async () => {
    const boot = bootWith([
      on(TasksController, 'list', '/tasks'),
      on(ArchiveController, 'index', '/tasks'),
      on(HealthController, 'check', '/health')
    ])

    await expect(boot).rejects.toThrow(/Duplicate route detected/)
    await expect(boot).rejects.toThrow(/GET \/tasks/)
    await expect(boot).rejects.toThrow(/TasksController@list/)
    await expect(boot).rejects.toThrow(/ArchiveController@index/)
  })

  it('fail the boot when a function handler is one of the two', async () => {
    const boot = bootWith([
      { path: '/tasks', method: 'GET', handler: function listTasks () { return jsonHttpResponse([], 200) } },
      on(TasksController, 'list', '/tasks')
    ])

    await expect(boot).rejects.toThrow(/listTasks and TasksController@list/)
  })

  it('fail the boot when one route reaches the same method and path as a route spread over several methods', async () => {
    const boot = bootWith([
      on(TasksController, 'create', '/tasks', { methods: ['GET', 'POST'], method: undefined }),
      on(ArchiveController, 'index', '/tasks')
    ])

    await expect(boot).rejects.toThrow(/Duplicate route detected for GET \/tasks/)
  })
})

describe('routes that are not duplicates', () => {
  it('boot, and every one of them answers', async () => {
    const app = await bootWith([
      // Same path, another method.
      on(TasksController, 'list', '/tasks'),
      on(TasksController, 'create', '/tasks', { method: 'POST' }),
      // Same method and path, another host: each host reaches its own handler.
      on(ArchiveController, 'index', '/', { domain: 'archive.example.com' }),
      on(HealthController, 'check', '/', { domain: 'app.example.com' }),
      // Same path, another protocol.
      on(HealthController, 'check', '/secure', { protocol: 'https' }),
      on(ArchiveController, 'index', '/secure', { protocol: 'http' })
    ])

    const get = async (url: string): Promise<any> => await app.send(makeIncomingHttpEvent({ method: 'GET', url }))

    expect((await get('/tasks')).json()).toEqual({ from: 'TasksController' })
    expect((await app.send(makeIncomingHttpEvent({ method: 'POST', url: '/tasks' }))).statusCode).toBe(201)
    expect((await get('http://archive.example.com/')).json()).toEqual({ from: 'ArchiveController' })
    expect((await get('http://app.example.com/')).json()).toEqual({ ok: true })
  })

  it('boot when one route declares several hosts', async () => {
    const app = await bootWith([
      on(ArchiveController, 'index', '/', { domain: ['one.example.com', 'two.example.com'] })
    ])

    for (const host of ['one.example.com', 'two.example.com']) {
      const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url: `http://${host}/` }))
      expect(response.json()).toEqual({ from: 'ArchiveController' })
    }
  })

  it('boot when two groups declare the same route under different prefixes', async () => {
    const app = await bootWith([
      { path: '/api', children: [on(TasksController, 'list', '/tasks')] },
      { path: '/admin', children: [on(ArchiveController, 'index', '/tasks')] }
    ])

    expect((await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/api/tasks' }))).json()).toEqual({ from: 'TasksController' })
    expect((await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/admin/tasks' }))).json()).toEqual({ from: 'ArchiveController' })
  })
})

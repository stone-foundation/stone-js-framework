import { rmSync } from 'node:fs'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { readAppContext } from '../src/appContext'
import { createIntrospectionTools } from '../src/introspection'
import { bootTasksApp, RunningApp } from './support/tasksApp'

/** Call one introspection tool the way the MCP server does. */
const call = (tools: any[], name: string, args: Record<string, unknown> = {}): any => tools.find((tool) => tool.name === name).handler(args)

describe('stone_routes on a real application with controllers', () => {
  let running: RunningApp

  beforeAll(async () => { running = await bootTasksApp() })
  afterAll(() => { rmSync(running.root, { recursive: true, force: true }) })

  it('lists every route of every controller with its method, full path, name, handler and middleware', () => {
    const routes = call(createIntrospectionTools(running.blueprint, running.root), 'stone_routes')

    expect(routes).toEqual(expect.arrayContaining([
      { method: 'GET', path: '/api/tasks', name: 'tasks.list', handler: 'TaskController@list', middleware: ['Audit'] },
      { method: 'POST', path: '/api/tasks', name: 'tasks.create', handler: 'TaskController@create', middleware: ['Audit'], options: { validation: { body: '[ZodObject]' } } },
      { method: 'GET', path: '/api/tasks/:id', name: 'tasks.show', handler: 'TaskController@show', middleware: ['Audit'], options: { rules: { id: '/\\d+/' } } },
      { method: 'DELETE', path: '/api/tasks/:id', name: 'tasks.remove', handler: 'TaskController@remove', middleware: ['Audit', 'AdminOnly'] },
      { method: 'GET', path: '/api/users/a', name: 'users.either', handler: 'UserController@either' },
      { method: 'GET', path: '/api/users/b', name: 'users.either', handler: 'UserController@either' }
    ]))
    expect(routes).toHaveLength(6)
  })

  it('answers the same from the file the running application published as from the live blueprint', () => {
    // `stone mcp` reads the file; a console boot reads the blueprint. An agent must not be able to tell
    // them apart by what they say about the routes.
    const fromFile = call(createIntrospectionTools({ get: (_k: string, fallback?: unknown) => fallback } as any, running.root), 'stone_routes')
    const live = call(createIntrospectionTools(running.blueprint, `${running.root}-nothing-published`), 'stone_routes')

    expect(fromFile).toEqual(live)
    expect(fromFile).toHaveLength(6)
  })

  it('lists exactly the routes the kernel answers, so an agent can trust the list', async () => {
    const routes: Array<{ method: string, path: string }> = call(createIntrospectionTools(running.blueprint, running.root), 'stone_routes')

    for (const { method, path } of routes) {
      const response: any = await running.app.send(makeIncomingHttpEvent({ method, url: path.replace(':id', '42') }))
      expect(response.statusCode, `${method} ${path}`).toBeLessThan(300)
    }

    const unlisted: any = await running.app.send(makeIncomingHttpEvent({ method: 'PUT', url: '/api/tasks/42' }))
    expect(unlisted.statusCode).toBeGreaterThanOrEqual(400)
  })

  it('counts routes, not groups', () => {
    expect(call(createIntrospectionTools(running.blueprint, running.root), 'stone_app').counts.routes).toBe(6)
  })

  it('publishes the whole route tree: nothing the application declared is cut to a marker', () => {
    const published: any = readAppContext(running.root)

    expect(JSON.stringify(published.stone.router.definitions)).not.toContain('max-depth')
    expect(published.truncated ?? []).toEqual([])
    // The methods and the action of a controller route sit deeper than the old cut-off allowed.
    const remove = published.stone.router.definitions[0].children.find((child: any) => child.name === 'remove')
    expect(remove.methods).toEqual(['DELETE'])
    expect(remove.handler.action).toBe('remove')
  })
})

import { defineStoneApp } from '@stone-js/core'
import { defineRoutes } from '../../src/blueprint/KernelUtils'
import { routerBlueprint } from '../../src/options/RouterBlueprint'
// The real application, booted in memory and reached by path: this package declares no dependency on
// `testing` or `http-core`, and declaring one is a lockfile change.
import { TestClient } from '../../../stone-js-testing/src/TestClient'
import { createTestApp } from '../../../stone-js-testing/src/createTestApp'
import { makeIncomingHttpEvent } from '../../../stone-js-testing/src/http'
import { httpCoreBlueprint } from '../../../stone-js-http-core/src/options/HttpConfig'

/**
 * The text of a route that is not a parameter is text.
 *
 * The router builds one regular expression per route and left the static segments as they were
 * written, so a segment was read as a pattern: `/api/v1.0/users` also answered `/api/v1x0/users`,
 * `/a*` answered `/aaaa` and not `/a*`, `/(x)` answered `/x` and not `/(x)`, and `/c++` made the
 * application refuse to start with a `SyntaxError` from the regular expression constructor. Only
 * the parameters (`:id`, `:id?`, `:id+`, `{id(\d+)}`) are patterns.
 *
 * Real application, real router, real kernel and real events. Nothing is mocked.
 */

const route = (path: string, label: string): [() => string, { path: string, method: string }] => [() => label, { path, method: 'GET' }]

const start = async (...routes: Array<[() => string, { path: string, method: string }]>): Promise<TestClient> => {
  return await createTestApp({
    envFile: false,
    modules: [defineStoneApp({ name: 'LiteralSegments' }, [httpCoreBlueprint, routerBlueprint, defineRoutes(routes as never)])] as never
  })
}

/** What the application answers to a GET: the label of the route that answered, or `404` when none did. */
const get = async (app: TestClient, url: string): Promise<unknown> => {
  const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url }))
  return response.statusCode === 404 ? 404 : response.content
}

describe('a static segment is matched as text', () => {
  it('answers a path with a dot only when the dot is there', async () => {
    const app = await start(route('/api/v1.0/users', 'versioned'))

    expect(await get(app, '/api/v1.0/users')).toBe('versioned')
    expect(await get(app, '/api/v1x0/users')).toBe(404)
    expect(await get(app, '/api/v10/users')).toBe(404)
  })

  it('starts an application whose route ends with a plus sign, and answers it', async () => {
    const app = await start(route('/c++', 'cpp'))

    expect(await get(app, '/c++')).toBe('cpp')
    expect(await get(app, '/c')).toBe(404)
    expect(await get(app, '/ccc')).toBe(404)
  })

  it('reads an asterisk as an asterisk', async () => {
    const app = await start(route('/a*', 'star'))

    expect(await get(app, '/a*')).toBe('star')
    expect(await get(app, '/aaaa')).toBe(404)
    expect(await get(app, '/')).toBe(404)
  })

  it('reads parentheses as parentheses, not as a group', async () => {
    const app = await start(route('/(x)', 'group'))

    expect(await get(app, '/(x)')).toBe('group')
    expect(await get(app, '/x')).toBe(404)
  })

  it('reads the other characters a regular expression gives a meaning as plain characters', async () => {
    const app = await start(
      route('/cost$5', 'dollar'),
      route('/a|b', 'bar'),
      route('/^start', 'caret'),
      route('/[id]', 'brackets'),
      route('/back\\slash', 'backslash')
    )

    expect(await get(app, '/cost$5')).toBe('dollar')
    expect(await get(app, '/a|b')).toBe('bar')
    expect(await get(app, '/a')).toBe(404)
    expect(await get(app, '/b')).toBe(404)
    expect(await get(app, '/^start')).toBe('caret')
    expect(await get(app, '/[id]')).toBe('brackets')
    expect(await get(app, '/i')).toBe(404)
    expect(await get(app, '/back%5Cslash')).toBe('backslash')
  })

  it('keeps the parameters of the same route as patterns', async () => {
    const app = await start(
      route('/api/v1.0/users/:id', 'user'),
      route('/api/v1.0/files/:path+', 'files'),
      route('/api/v1.0/tags/:tag?', 'tag'),
      route('/api/v1.0/orders/:order(\\d+)', 'order')
    )

    expect(await get(app, '/api/v1.0/users/42')).toBe('user')
    expect(await get(app, '/api/v1x0/users/42')).toBe(404)
    expect(await get(app, '/api/v1.0/files/a/b/c.txt')).toBe('files')
    expect(await get(app, '/api/v1.0/tags')).toBe('tag')
    expect(await get(app, '/api/v1.0/tags/red')).toBe('tag')
    expect(await get(app, '/api/v1.0/orders/17')).toBe('order')
    expect(await get(app, '/api/v1.0/orders/abc')).toBe(404)
  })

  it('reads the text in front of a parameter as text too', async () => {
    const app = await start(route('/file.:name', 'dotted'), route('/c++:rest', 'plusplus'))

    expect(await get(app, '/file.report')).toBe('dotted')
    expect(await get(app, '/fileXreport')).toBe(404)
    expect(await get(app, '/c++here')).toBe('plusplus')
    expect(await get(app, '/cchere')).toBe(404)
  })
})

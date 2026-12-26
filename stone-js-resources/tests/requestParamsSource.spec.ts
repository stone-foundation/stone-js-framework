import { z } from 'zod'
import { IncomingEvent } from '@stone-js/core'
import { Config } from '@stone-js/config'
import { defineResource } from '../src/defineResource'
import { contextFromEvent } from '../src/helpers'
import { ResourceRouteMiddleware } from '../src/middleware/ResourceRouteMiddleware'
// The real router and the real HTTP event, reached by path: this package declares neither as a
// dependency, and declaring one is a lockfile change. What an HTTP request does to a response is only
// worth asserting on the real ones, because the defect lives in how `event.get()` orders its sources,
// which a hand-built `{ get }` cannot reproduce (the tests next door build exactly that, and pass).
import { Router } from '../../stone-js-router/src/Router'
import { routerBlueprint } from '../../stone-js-router/src/options/RouterBlueprint'
import { HttpMethods } from '../../stone-js-http-core/src/declarations'
import { IncomingHttpEvent } from '../../stone-js-http-core/src/IncomingHttpEvent'

const Item = defineResource<{ id: number, name: string }>({
  schema: z.object({ id: z.number(), name: z.string(), comments: z.array(z.string()).optional() }),
  fragments: { summary: z.object({ id: z.number() }) },
  data: (model, context) => ({ ...model, comments: context.include?.includes('comments') === true ? ['first'] : undefined })
})

const routerFor = (stone: Record<string, unknown> = {}): Router<any, any> => Router.create({
  ...routerBlueprint.stone.router,
  dependencyResolver: { resolve: (module: any) => new module({ blueprint: Config.create({ stone }), container: {} }) },
  definitions: [{
    path: '/items/:id',
    method: 'PUT',
    resource: Item,
    middleware: [{ module: ResourceRouteMiddleware, isClass: true }],
    handler: () => ({ id: 1, name: 'Chant' })
  }]
} as any)

const router = routerFor()

const put = async (body: unknown, search = '', target: Router<any, any> = router): Promise<unknown> => await target.dispatch(IncomingHttpEvent.create({
  ip: '127.0.0.1',
  body: body as Record<string, unknown>,
  method: HttpMethods.PUT,
  url: new URL(`http://localhost/items/1${search}`),
  // The adapters hand the query string over beside the URL, as they do for a real request.
  queryString: search.replace(/^\?/, ''),
  source: { rawEvent: {}, rawContext: {}, platform: 'test' } as any
}))

describe('what a resource reads from the request to shape its response', () => {
  it('reads `fields`, `include` and `view` from the query string only, so a body field of that name is just data', async () => {
    // Replayed on the real router: `PUT /items/1` with the body `{ fields: { name: 'Chant' } }` answered
    // `{}` with a 200. `event.get()` looks in the body before the query, and `String({ name: 'Chant' })`
    // is the one field name the response was then narrowed to.
    const whole = { id: 1, name: 'Chant' }

    expect(await put({ fields: { name: 'Chant' } }), 'a body field named `fields` must not narrow the response').toEqual(whole)
    expect(await put({ view: 'summary' }), 'a body field named `view` must not pick a fragment').toEqual(whole)
    expect(await put({ include: 'comments' }), 'a body field named `include` must not be read as a relation').toEqual(whole)
  })

  it('still honours what the caller put in the query string, whatever the body carries', async () => {
    // The body is data and the query is the caller's request for a shape. Neither may speak for the other.
    expect(await put({ fields: 'id' }, '?fields=name'), '`?fields=` narrows, a body `fields` does not undo it').toEqual({ name: 'Chant' })
    expect(await put({ name: 'Chant' }, '?fields=id,name')).toEqual({ id: 1, name: 'Chant' })
    expect(await put({ view: 'nothing' }, '?view=summary'), '`?view=` picks the fragment, whatever the body says').toEqual({ id: 1 })
    expect(await put({ include: '' }, '?include=comments')).toEqual({ id: 1, name: 'Chant', comments: ['first'] })
  })

  it('reads the parameter names an application configured from the query only', async () => {
    const renamed = routerFor({ resources: { params: { fields: 'only', include: 'with', fragment: 'shape' } } })

    expect(await put({ only: 'id', shape: 'summary', with: 'comments' }, '', renamed), 'a body field is not the configured parameter either').toEqual({ id: 1, name: 'Chant' })
    expect(await put({}, '?only=name', renamed)).toEqual({ name: 'Chant' })
    expect(await put({}, '?shape=summary', renamed)).toEqual({ id: 1 })
    expect(await put({}, '?with=comments', renamed)).toEqual({ id: 1, name: 'Chant', comments: ['first'] })
  })

  it('reads a request with no query string as a request for the whole resource', async () => {
    expect(await put({ name: 'Chant' })).toEqual({ id: 1, name: 'Chant' })
  })

  it('reads an event that has no query (a command, a message) through `get`, where its parameters live', () => {
    const event = IncomingEvent.create({
      metadata: { fields: 'id', include: 'comments', view: 'summary' },
      source: { rawEvent: {}, rawContext: {}, platform: 'test' } as any
    })

    expect(contextFromEvent(event)).toMatchObject({ fields: ['id'], include: ['comments'], fragment: 'summary' })
  })
})

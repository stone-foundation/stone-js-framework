import { z } from 'zod'
import { Config } from '@stone-js/config'
import { validate } from '../src/middleware/validate'
import { validateEvent } from '../src/validateEvent'
import { ValidationError } from '../src/errors/ValidationError'
import { ValidateRouteMiddleware } from '../src/middleware/ValidateRouteMiddleware'
// The real router and the real HTTP event, reached by path: this package declares neither as a
// dependency, and declaring one is a lockfile change. `validate()` is only worth asserting on the
// event an adapter really builds, whose `get('body')` looks for a field *named* body and whose
// parameters come from the route, which a hand-built `{ get }` cannot reproduce.
import { Router } from '../../stone-js-router/src/Router'
import { routerBlueprint } from '../../stone-js-router/src/options/RouterBlueprint'
import { HttpMethods } from '../../stone-js-http-core/src/declarations'
import { IncomingHttpEvent } from '../../stone-js-http-core/src/IncomingHttpEvent'

// The schema the README, the site and the isomorphic-validation starter put on their create route.
const NewTask = z.object({ title: z.string().min(1).max(120) })

const request = (path: string, options: { method?: HttpMethods, body?: unknown } = {}): IncomingHttpEvent => {
  const url = new URL(`http://localhost${path}`)

  return IncomingHttpEvent.create({
    ip: '127.0.0.1',
    url,
    body: options.body as Record<string, unknown>,
    method: options.method ?? HttpMethods.GET,
    queryString: url.search.replace(/^\?/, ''),
    headers: { 'content-type': 'application/json' },
    source: { rawEvent: {}, rawContext: {}, platform: 'test' } as any
  })
}

const routerOf = (definitions: any[]): Router<any, any> => Router.create({ ...routerBlueprint.stone.router, definitions } as any)

const issuesOf = async (promise: Promise<unknown>): Promise<string[]> => {
  const error = await promise.then(() => undefined, (e) => e)
  expect(error).toBeInstanceOf(ValidationError)
  return error.issues.map((issue: any) => issue.path.join('.'))
}

describe('validate({ body: NewTask }), the form the README, the site and the starter teach', () => {
  // The README's example, as a route definition: the decorator `@Post('/', { middleware: [...] })` is
  // this, and decorators are the declarative spelling of the same route.
  const tasks = routerOf([{
    path: '/tasks',
    method: 'POST',
    middleware: [validate({ body: NewTask })],
    handler: (event: IncomingHttpEvent) => ({ created: event.getBody() })
  }])

  it('lets a valid body through to the handler', async () => {
    // `event.get('body')` looks for a field named `body` inside the body: a valid body was rejected
    // for lacking one, whatever it held.
    await expect(tasks.dispatch(request('/tasks', { method: HttpMethods.POST, body: { title: 'Ship it' } })))
      .resolves.toEqual({ created: { title: 'Ship it' } })
  })

  it('rejects an invalid body with every issue under `body`, before the handler runs', async () => {
    expect(await issuesOf(tasks.dispatch(request('/tasks', { method: HttpMethods.POST, body: { title: '' } })))).toEqual(['body.title'])
    expect(await issuesOf(tasks.dispatch(request('/tasks', { method: HttpMethods.POST, body: {} })))).toEqual(['body.title'])
  })

  it('does not take a field named `body` for the body', async () => {
    // The old read answered this one: the field named `body` was found, and it was the body.
    await expect(tasks.dispatch(request('/tasks', { method: HttpMethods.POST, body: { body: { title: 'Ship it' } } })))
      .rejects.toBeInstanceOf(ValidationError)
  })
})

describe('validate() reads the three sources of a request as wholes, whichever the route', () => {
  const items = routerOf([{
    path: '/items/:id',
    method: 'PUT',
    middleware: [validate({
      params: z.object({ id: z.string().regex(/^\d+$/) }),
      query: z.object({ page: z.coerce.number().int().min(1) }),
      body: z.object({ name: z.string().min(1) })
    })],
    handler: (event: IncomingHttpEvent) => ({ id: event.getParam('id'), name: event.getBody<{ name: string }>()?.name })
  }])

  const put = async (path: string, body: unknown): Promise<unknown> => await items.dispatch(request(path, { method: HttpMethods.PUT, body }))

  it('validates the route parameters, the query and the body of this request', async () => {
    await expect(put('/items/7?page=2', { name: 'Chant' })).resolves.toEqual({ id: '7', name: 'Chant' })
  })

  it('reports each source under its own name, all at once', async () => {
    expect(await issuesOf(put('/items/abc?page=0', { name: '' }))).toEqual(['params.id', 'query.page', 'body.name'])
  })

  it('reads the request it is given, not the one before', async () => {
    // The route object is shared by every request, and used to keep the parameters of the last one.
    await expect(put('/items/1?page=1', { name: 'a' })).resolves.toEqual({ id: '1', name: 'a' })
    expect(await issuesOf(put('/items/x?page=1', { name: 'a' }))).toEqual(['params.id'])
    await expect(put('/items/2?page=1', { name: 'b' })).resolves.toEqual({ id: '2', name: 'b' })
  })

  it('does not let a body field of the same name stand for a route parameter or a query value', async () => {
    expect(await issuesOf(put('/items/abc?page=1', { name: 'a', id: '7' }))).toEqual(['params.id'])
    expect(await issuesOf(put('/items/7', { name: 'a', page: 3 }))).toEqual(['query.page'])
  })
})

describe('validate() with the key of one input, as before', () => {
  it('reads that input through the event, a route parameter first and a query value last', async () => {
    const router = routerOf([{
      path: '/search/:scope',
      method: 'GET',
      middleware: [validate({ scope: z.enum(['all', 'mine']), q: z.string().min(2) })],
      handler: (event: IncomingHttpEvent) => ({ scope: event.getParam('scope'), q: event.get('q') })
    }])

    await expect(router.dispatch(request('/search/mine?q=chant'))).resolves.toEqual({ scope: 'mine', q: 'chant' })
    expect(await issuesOf(router.dispatch(request('/search/other?q=c')))).toEqual(['scope', 'q'])
  })
})

describe('validateEvent() on the event an adapter really builds', () => {
  it('returns the parsed value of each source, as coerced by its schema', () => {
    const event = request('/x?page=2&limit=10', { method: HttpMethods.POST, body: { title: 'Ship it', extra: 'dropped' } })

    expect(validateEvent(event, {
      query: z.object({ page: z.coerce.number(), limit: z.coerce.number() }),
      body: NewTask
    })).toEqual({ query: { page: 2, limit: 10 }, body: { title: 'Ship it' } })
  })

  it('reads any other key through `get`, where a command or a message keeps its input', () => {
    const event: any = { get: (key: string) => ({ name: 'Bob' } as Record<string, unknown>)[key] }

    expect(validateEvent(event, { name: z.string().min(2) })).toEqual({ name: 'Bob' })
    expect(() => validateEvent(event, { name: z.string().min(5) })).toThrow(ValidationError)
  })
})

describe('the declarative form, `validation` on the route, reads the same sources', () => {
  it('validates the route parameters too, which it could not before the router bound them', async () => {
    const router = Router.create({
      ...routerBlueprint.stone.router,
      dependencyResolver: { resolve: (module: any) => new module({ blueprint: Config.create({ stone: {} }), container: {} }) },
      definitions: [{
        path: '/items/:id',
        method: 'GET',
        validation: { params: z.object({ id: z.string().regex(/^\d+$/) }) },
        middleware: [{ module: ValidateRouteMiddleware, isClass: true }],
        handler: (event: IncomingHttpEvent) => event.getParam('id')
      }]
    } as any)

    await expect(router.dispatch(request('/items/7'))).resolves.toBe('7')
    expect(await issuesOf(router.dispatch(request('/items/abc')))).toEqual(['params.id'])
  })
})

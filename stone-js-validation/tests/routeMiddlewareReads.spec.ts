import { z } from 'zod'
import { validate } from '../src/middleware/validate'
import { ValidationError } from '../src/errors/ValidationError'
// The real router and the real HTTP event, reached by path: this package declares neither as a
// dependency, and declaring one is a lockfile change. The defect is the order in which the router
// binds a route and runs its middleware, which a hand-built event cannot reproduce.
import { Router } from '../../stone-js-router/src/Router'
import { routerBlueprint } from '../../stone-js-router/src/options/RouterBlueprint'
import { HttpMethods } from '../../stone-js-http-core/src/declarations'
import { IncomingHttpEvent } from '../../stone-js-http-core/src/IncomingHttpEvent'

const router = Router.create({
  ...routerBlueprint.stone.router,
  definitions: [{
    path: '/tasks',
    method: 'POST',
    middleware: [validate({ title: z.string().min(1) })],
    handler: (event: IncomingHttpEvent) => ({ created: event.getBody() })
  }]
} as any)

const post = async (body: unknown): Promise<unknown> => await router.dispatch(IncomingHttpEvent.create({
  ip: '127.0.0.1',
  body: body as Record<string, unknown>,
  method: HttpMethods.POST,
  url: new URL('http://localhost/tasks'),
  headers: { 'content-type': 'application/json' },
  source: { rawEvent: {}, rawContext: {}, platform: 'test' } as any
}))

describe('validate() as a route middleware, on the real router', () => {
  it('reads a field of the JSON body, even though the router binds the route only after its middleware', async () => {
    // Replayed over a real Node HTTP server (the isomorphic-validation starter's `POST /tasks`): both a
    // valid and an invalid body answered 500, `RouterError: Event is not bound`. `validateEvent` calls
    // `event.get(key)`, which asks the route for its parameters first, and the route is bound to the
    // event only after the route middleware have run.
    await expect(post({ title: 'Ship it' })).resolves.toEqual({ created: { title: 'Ship it' } })

    await expect(post({})).rejects.toBeInstanceOf(ValidationError)
  })
})

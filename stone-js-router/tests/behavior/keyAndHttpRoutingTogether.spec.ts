import { IncomingEvent, StoneApp, defineStoneApp } from '@stone-js/core'
import { Get } from '../../src/decorators/Get'
import { OnKey } from '../../src/decorators/OnKey'
import { Routing } from '../../src/decorators/Routing'
import { Controller } from '../../src/decorators/Controller'
import { KeyHandler } from '../../src/decorators/KeyHandler'
import { KeyRouting } from '../../src/decorators/KeyRouting'
import { defineRoutes } from '../../src/blueprint/KernelUtils'
import { routerBlueprint } from '../../src/options/RouterBlueprint'
import { KeyRoutingError } from '../../src/errors/KeyRoutingError'
import { KeyRoutingConfig } from '../../src/keyRoutingDeclarations'
import { keyRoutingBlueprint, defineKeyRoute } from '../../src/options/KeyRoutingBlueprint'
// The real application, booted in memory and reached by path: this package declares no dependency on
// `testing` or `http-core`, and declaring one is a lockfile change.
import { TestClient } from '../../../stone-js-testing/src/TestClient'
import { createTestApp } from '../../../stone-js-testing/src/createTestApp'
import { makeIncomingEvent } from '../../../stone-js-testing/src/factories'
import { makeIncomingHttpEvent } from '../../../stone-js-testing/src/http'
import { httpCoreBlueprint } from '../../../stone-js-http-core/src/options/HttpConfig'

/**
 * One application, two ways to route an event: by path (`@Routing()`) and by key (`@KeyRouting()`).
 *
 * Both used to claim `stone.kernel.eventHandler`, so the application refused to start with
 * `KeyRoutingError: @KeyRouting() and @Routing() are mutually exclusive`, and a service that wanted an
 * HTTP API and a realtime gateway had to be cut into two applications. Now an event that carries a
 * routing key goes to the key router, every other event goes to the path router, and neither ever
 * answers for the other.
 *
 * Every event here is built the way an adapter builds it: the HTTP ones by the HTTP event factory,
 * the keyed ones as a generic `IncomingEvent` whose metadata is the raw event (`detail-type` and
 * `detail`), which is what the socket and the cloud-bus adapters make.
 */

/** What every handler writes down, so a test can tell WHO answered, not only what came back. */
const calls: string[] = []

/**
 * The routing key of an event, read from the raw event the adapter put in `metadata`.
 *
 * A named extractor on purpose: it reads `event.metadata`, the field the adapters fill, so these
 * tests say the same thing before and after the default extractor learns to read it.
 */
const keyOf: NonNullable<KeyRoutingConfig['extractor']> = (event: IncomingEvent) => {
  const raw = event.metadata as Record<string, any>
  return { key: typeof raw['detail-type'] === 'string' ? raw['detail-type'] : undefined, payload: raw.detail ?? raw }
}

/** A keyed event, as the realtime and bus adapters build one. */
const keyed = (key: string, detail?: unknown): IncomingEvent => makeIncomingEvent({ 'detail-type': key, detail })

const get = async (app: TestClient, url: string, body?: Record<string, unknown>): Promise<any> => {
  return await app.send(makeIncomingHttpEvent({ method: body === undefined ? 'GET' : 'POST', url, body }))
}

@Controller('/tasks')
class Tasks {
  // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
  @Get('/')
  list (): unknown {
    calls.push('http:list')
    return { from: 'http' }
  }
}

@KeyHandler()
class Chat {
  // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
  @OnKey('chat.message')
  onMessage (payload: { text: string }): unknown {
    calls.push('key:chat.message')
    return { from: 'key', text: payload.text }
  }

  // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
  @OnKey('/tasks')
  aKeyThatLooksLikeAPath (): unknown {
    calls.push('key:/tasks')
    return { from: 'key', shape: 'path' }
  }
}

/** The HTTP half, written for the imperative paradigm. */
const httpRoutes = defineRoutes([
  [() => { calls.push('http:list'); return { from: 'http' } }, { path: '/tasks', method: 'GET' }]
])

/** The key half, written for the imperative paradigm. */
const keyRoutes = {
  stone: {
    keyRouting: {
      extractor: keyOf,
      definitions: [
        defineKeyRoute('chat.message', (payload: { text: string }) => { calls.push('key:chat.message'); return { from: 'key', text: payload.text } }),
        defineKeyRoute('/tasks', () => { calls.push('key:/tasks'); return { from: 'key', shape: 'path' } })
      ]
    }
  }
}

@Routing()
@KeyRouting({ extractor: keyOf })
@StoneApp({ name: 'RoutingThenKeys' })
class RoutingThenKeys {}

@KeyRouting({ extractor: keyOf })
@Routing()
@StoneApp({ name: 'KeysThenRouting' })
class KeysThenRouting {}

@Routing()
@KeyRouting({ extractor: keyOf, strict: true })
@StoneApp({ name: 'StrictBoth' })
class StrictBoth {}

/**
 * How the application answers a key it cannot route when the key routing is strict. A keyed event is
 * not an HTTP request, so the application says what its own answer is.
 */
const keyRoutingErrors = {
  stone: {
    kernel: {
      errorHandlers: {
        KeyRoutingError: { module: (error: Error) => ({ statusCode: 422, content: { keyError: error.message } }) }
      }
    }
  }
}

const ImperativeBoth = defineStoneApp({ name: 'ImperativeBoth' }, [httpCoreBlueprint, routerBlueprint, keyRoutingBlueprint])
const ImperativeBothReversed = defineStoneApp({ name: 'ImperativeBothReversed' }, [httpCoreBlueprint, keyRoutingBlueprint, routerBlueprint])

@Routing()
@StoneApp({ name: 'DecoratedHttp' })
class DecoratedHttp {}

const ImperativeKeys = defineStoneApp({ name: 'ImperativeKeys' }, [keyRoutingBlueprint])

const start = async (...modules: unknown[]): Promise<TestClient> => {
  return await createTestApp({ modules: modules as never, envFile: false })
}

beforeEach(() => { calls.length = 0 })

/**
 * The same expectations for every way of writing the same application: they are the contract, the way
 * the application was declared is not.
 */
const together = (name: string, boot: () => Promise<TestClient>): void => {
  describe(name, () => {
    it('answers an HTTP request from its path route, and nothing else answers', async () => {
      const app = await boot()

      const response = await get(app, '/tasks')

      expect(response.statusCode).not.toBe(404)
      expect(response.json()).toEqual({ from: 'http' })
      expect(calls).toEqual(['http:list'])
    })

    it('answers a keyed event from its key route, and nothing else answers', async () => {
      const app = await boot()

      const response = await app.send(keyed('chat.message', { text: 'hello' }))

      expect(response.json()).toEqual({ from: 'key', text: 'hello' })
      expect(calls).toEqual(['key:chat.message'])
    })

    it('answers an HTTP request nobody routes with a 404, and never asks the key routes', async () => {
      const app = await boot()

      const response = await get(app, '/chat.message')

      expect(response.statusCode).toBe(404)
      expect(calls).toEqual([])
    })

    it('does not send a keyed event nobody routes to the path routes', async () => {
      const app = await boot()

      // The key is a path that exists as an HTTP route: it must not fall through to it.
      const response = await app.send(keyed('GET /tasks'))

      expect(response.statusCode).not.toBe(404)
      expect(calls).toEqual([])
    })

    it('keeps a key that looks like a path on the key side', async () => {
      const app = await boot()

      await app.send(keyed('/tasks'))
      await get(app, '/tasks')

      expect(calls).toEqual(['key:/tasks', 'http:list'])
    })

    it('does not let an HTTP request name its own key', async () => {
      const app = await boot()

      // The body, the query and the headers are the caller's: only the metadata the adapter fills says
      // that an event is a keyed one.
      const response = await app.send(makeIncomingHttpEvent({
        method: 'POST',
        url: '/chat.message?detail-type=chat.message',
        headers: { 'detail-type': 'chat.message' },
        body: { 'detail-type': 'chat.message', detail: { text: 'forged' } }
      }))

      expect(response.statusCode).toBe(404)
      expect(calls).toEqual([])
    })
  })
}

describe('one application that routes by path and by key', () => {
  together('declared with decorators (@Routing, @KeyRouting, @Controller, @KeyHandler)', async () => {
    return await start(httpCoreBlueprint, RoutingThenKeys, Tasks, Chat)
  })

  together('declared with decorators, the other way round', async () => {
    return await start(httpCoreBlueprint, KeysThenRouting, Tasks, Chat)
  })

  together('declared with blueprints (routerBlueprint, keyRoutingBlueprint, defineRoutes)', async () => {
    return await start(ImperativeBoth, httpRoutes, keyRoutes)
  })

  together('declared with blueprints, the other way round', async () => {
    return await start(ImperativeBothReversed, keyRoutes, httpRoutes)
  })

  together('declared with decorators for the paths and a blueprint for the keys', async () => {
    return await start(httpCoreBlueprint, DecoratedHttp, Tasks, keyRoutingBlueprint, keyRoutes)
  })

  together('declared with a blueprint for the paths and decorators for the keys', async () => {
    return await start(httpCoreBlueprint, KeysThenRouting, httpRoutes, Chat)
  })

  describe('what an event nobody routes becomes', () => {
    it('is a 404 for an HTTP request, the router\'s own answer', async () => {
      const app = await start(httpCoreBlueprint, RoutingThenKeys, Tasks, Chat)

      expect((await get(app, '/nowhere')).statusCode).toBe(404)
    })

    it('is nothing for a keyed event by default, as it is for an application that only routes by key', async () => {
      const app = await start(httpCoreBlueprint, RoutingThenKeys, Tasks, Chat)

      const response = await app.send(keyed('chat.typo', { text: 'lost' }))

      expect(response.statusCode).not.toBe(404)
      expect(response.content ?? '').toBe('')
      expect(calls).toEqual([])
    })

    it('is a KeyRoutingError for a keyed event when the key routing is strict, never a 404', async () => {
      const app = await start(httpCoreBlueprint, StrictBoth, Tasks, Chat, keyRoutingErrors)

      const response = await app.send(keyed('chat.typo'))

      // The application answers it itself: the key error reaches its error handler, not the path routes.
      expect(response.statusCode).toBe(422)
      expect(response.json()).toEqual({ keyError: 'No handler registered for key "chat.typo".' })
      // The HTTP side is not made stricter by it: an HTTP request nobody routes is still a 404.
      expect((await get(app, '/nowhere')).statusCode).toBe(404)
    })
  })
})

describe('an application that routes only one way is the application it was', () => {
  it('only by path: an HTTP request is routed and an unknown one is a 404', async () => {
    const app = await start(httpCoreBlueprint, DecoratedHttp, Tasks)

    expect((await get(app, '/tasks')).json()).toEqual({ from: 'http' })
    expect((await get(app, '/nowhere')).statusCode).toBe(404)
    expect(calls).toEqual(['http:list'])
  })

  it('only by key: a keyed event is routed, any other event is ignored, strict or not', async () => {
    const lenient = await start(ImperativeKeys, keyRoutes, { stone: { keyRouting: { extractor: keyOf } } })

    expect((await lenient.send(keyed('chat.message', { text: 'hi' }))).json()).toEqual({ from: 'key', text: 'hi' })
    expect((await lenient.send(makeIncomingEvent({ nothing: 'here' }))).content ?? '').toBe('')

    const strict = await start(ImperativeKeys, keyRoutes, { stone: { keyRouting: { extractor: keyOf, strict: true } } }, keyRoutingErrors)
    const response = await strict.send(makeIncomingEvent({ nothing: 'here' }))

    expect(response.statusCode).toBe(422)
    expect(response.json()).toEqual({ keyError: 'No routing key found on the incoming event.' })
  })
})

describe('an HTTP adapter next to @KeyRouting, without @Routing', () => {
  it('refuses to start and says what to do, instead of dropping every HTTP request', async () => {
    // `stone.router` is where an HTTP adapter puts its own router options, so it is there with no router.
    const outcome = await start(httpCoreBlueprint, ImperativeKeys, keyRoutes).then(() => 'started', (error: Error) => error)

    expect(outcome).toBeInstanceOf(KeyRoutingError)
    expect((outcome as Error).message).toContain('without `@Routing()`')
    expect((outcome as Error).message).toContain('Add `@Routing()`')
  })
})

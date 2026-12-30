---
name: stone-js-testing
description: Explains how to test a Stone.js application with stone test (never bare vitest, because of decorator semantics) and @stone-js/testing, createTestApp that boots the real application in memory, makeIncomingHttpEvent, response.json and html, substituting services with bindings and values with blueprint, signed tokens for protected routes, what createTestApp leaves out (adapter middleware, the onTerminate hook, any React component mount), and why a handler test uses a real event and never a hand-made get. Load when writing or fixing a test, when a test throws SetupError about 2023-11 decorators or describe is not defined, or when a test passes but the real server behaves differently.
---

# Testing

A Stone.js test boots the **real application** in memory and sends it an event. Nothing is mocked in
between: the same blueprint, providers, middleware, handler and error handlers run as in production,
minus the network.

## Run tests with `stone test`

```bash
pnpm stone test                 # the whole suite
pnpm stone test tests/tasks.spec.ts
```

`stone test` is vitest with the settings a Stone.js application needs, written to
`.stone/vitest.config.mjs` on every run. **Bare `vitest` does not work on a decorated class**, with two
symptoms:

| Symptom | Cause |
|---|---|
| `SetupError: Class decorators must be used with the 2023-11 decorators proposal ...` (or `This decorator can only be applied to class methods`) | `tsconfig.json` sets `experimentalDecorators: true` for the type checker, esbuild reads it and emits the **legacy** decorator form, and the framework runs on 2023-11 |
| `ReferenceError: describe is not defined` | vitest globals are off |

`stone test` turns the flag off for the runner alone (esbuild `experimentalDecorators: false` and
`useDefineForClassFields: true`), enables the globals, inlines `@stone-js/*` and loads `.env.test`
before the runner starts. A project that must keep its own vitest config copies the same value:

```ts
import { defineConfig } from 'vitest/config'
import { decoratorSemantics } from '@stone-js/testing/vitest'

export default defineConfig({
  esbuild: decoratorSemantics,
  test: { globals: true, include: ['tests/**/*.spec.ts'] }
})
```

The legacy typings of the decorators are deliberate (`stone-js` skill): fix the runner, not the typings.
Test files themselves avoid decorator syntax; a decorated method in a test needs a
`// @ts-expect-error TS1241` line above it.

## Boot the application, send an event

```ts recipe=testing-discovery file=app/Application.ts
import { StoneApp } from '@stone-js/core'
import { NodeHttp } from '@stone-js/node-http-adapter'
import { Routing } from '@stone-js/router'

@NodeHttp()
@Routing()
@StoneApp({ name: 'tasks' })
export class Application {}
```

```ts recipe=testing-discovery file=app/TaskService.ts
import { Service } from '@stone-js/core'

@Service({ alias: 'tasks' })
export class TaskService {
  list (): string[] { return ['write the skill'] }

  add (title: string): string[] { return [...this.list(), title] }
}
```

```ts recipe=testing-discovery file=app/clock.ts
import { defineService } from '@stone-js/core'

// A service declared as a factory, the imperative way.
export const clock = defineService(() => ({ now: () => new Date().toISOString() }), { alias: 'clock', isFactory: true })
```

```ts recipe=testing-discovery file=app/TaskController.ts
import { IncomingHttpEvent } from '@stone-js/http-core'
import { EventHandler, Get, Post } from '@stone-js/router'
import { TaskService } from './TaskService'

@EventHandler('/tasks')
export class TaskController {
  private readonly tasks: TaskService
  private readonly clock: { now: () => string }
  private readonly config: { get: <T>(key: string, fallback: T) => T }

  constructor ({ tasks, clock, config }: { tasks: TaskService, clock: { now: () => string }, config: TaskController['config'] }) {
    this.tasks = tasks
    this.clock = clock
    this.config = config
  }

  @Get('/')
  list () { return this.tasks.list() }

  @Post('/', { response: { status: 201 } })
  create (event: IncomingHttpEvent) {
    return this.tasks.add(event.getBody<{ title: string }>().title)
  }

  @Get('/stamp')
  stamp () { return { at: this.clock.now() } }

  @Get('/page-size')
  pageSize () { return { pageSize: this.config.get<number>('stone.tasks.pageSize', 10) } }
}
```

```ts recipe=testing-discovery file=tests/tasks.spec.ts
import { defineService } from '@stone-js/core'
import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { Application } from '../app/Application'
import { clock } from '../app/clock'
import { TaskController } from '../app/TaskController'

describe('tasks', () => {
  it('lists the tasks', async () => {
    const app = await createTestApp() // discovers app/**, the files the CLI builds

    const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/tasks' }))

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual(['write the skill'])
  })

  it('creates a task', async () => {
    const app = await createTestApp()

    const response = await app.send(makeIncomingHttpEvent({ method: 'POST', url: '/tasks', body: { title: 'ship it' } }))

    expect(response.statusCode).toBe(201)
    expect(response.json()).toEqual(['write the skill', 'ship it'])
  })

  it('answers 404 for a route nobody declared', async () => {
    const app = await createTestApp()

    expect((await app.send(makeIncomingHttpEvent({ url: '/nothing' }))).statusCode).toBe(404)
  })

  it('replaces a service declared as a factory, by alias', async () => {
    const app = await createTestApp({ bindings: { clock: { now: () => 'noon' } } })

    const response = await app.send(makeIncomingHttpEvent({ url: '/tasks/stamp' }))

    expect(response.json()).toEqual({ at: 'noon' })
  })

  it('replaces a service declared with @Service by leaving it out', async () => {
    const fake = defineService(() => ({ list: () => ['a fake'] }), { alias: 'tasks', isFactory: true })
    const app = await createTestApp({ modules: [Application, TaskController, clock, fake] })

    const response = await app.send(makeIncomingHttpEvent({ url: '/tasks' }))

    expect(response.json()).toEqual(['a fake'])
  })

  it('forces a configuration value', async () => {
    const app = await createTestApp({ blueprint: { stone: { tasks: { pageSize: 5 } } } as any })

    const response = await app.send(makeIncomingHttpEvent({ url: '/tasks/page-size' }))

    expect(response.json()).toEqual({ pageSize: 5 })
  })
})
```

- `createTestApp()` with no module list **discovers** them from `app/**` (`appDir` or `pattern` change
  where), so a handler nobody listed cannot silently 404. `modules: [...]` boots exactly what you name.
- `send(event)` dispatches through the whole kernel and returns the response. Read it with
  `response.statusCode`, `response.json()`, `response.text()` and `response.html()`.
- `makeIncomingHttpEvent({ method, url, body, headers, ip })` builds a real `IncomingHttpEvent`. The
  body is the parsed payload. Import it from `@stone-js/testing/http`; the main entry has no HTTP event.
- `bindings` substitutes a value **by alias** after the application's own registrations. It replaces a
  service declared as a factory (`defineService(factory, { alias })`) and anything a provider binds,
  and it provides a name nothing registered. **It does not replace a class declared with
  `@Service({ alias })`**: that class is bound under its own key and the alias keeps pointing at it, so the
  real service answers. To fake such a service, boot with `modules: [...]` and leave the real class out,
  adding a `defineService` fake under the same alias, as the last test above does. A fake is an object
  with the methods the code calls. `blueprint` forces configuration values.
- `envFile` defaults to `.env.test`, loaded before the application files are imported (a
  `@Configuration` that reads the environment runs at import). Values already in the environment win.
- `platform` picks one context of an application that stacks several (HTTP and CLI, say).
- Every `send` gets a fresh container: a test cannot leak a service instance into the next one, and
  neither can production (`stone-js` skill).

## A unit test uses a real event

A handler test that skips the kernel still needs an event. Build a **real** one. A hand-made stub such
as `{ get: (key) => ... }` answers whatever the test taught it, so the test passes while the handler
reads a field the real `get` would never find (`get('body')` is a field named `body`, not the payload).

```ts recipe=testing-discovery file=tests/unit.spec.ts
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { TaskController } from '../app/TaskController'

describe('TaskController', () => {
  it('adds the title read from a real event', () => {
    const tasks = { list: () => [], add: (title: string) => [title] }
    const controller = new TaskController({ tasks, config: { get: (_key: string, fallback: any) => fallback } } as any)

    const event = makeIncomingHttpEvent({ method: 'POST', url: '/tasks', body: { title: 'ship it' } })

    expect(controller.create(event)).toEqual(['ship it'])
  })
})
```

## Test a protected route

Sign a token with the application's own secret and send it as a header. Put the secret in `.env.test`.
Always include the anonymous case: a route that declares `auth` in an application where the module is
not activated is **open** and nothing else will tell you (`stone-js-auth`).

```env recipe=testing-protected file=.env.test
AUTH_SECRET=a-secret-that-is-long-enough-for-hmac-sha-256
```

```ts recipe=testing-protected file=app/Application.ts
import { StoneApp } from '@stone-js/core'
import { NodeHttp } from '@stone-js/node-http-adapter'
import { Auth } from '@stone-js/auth'
import { Routing } from '@stone-js/router'

@NodeHttp()
@Auth({ secret: process.env.AUTH_SECRET, issuer: 'tasks-api' })
@Routing()
@StoneApp({ name: 'protected' })
export class Application {}
```

```ts recipe=testing-protected file=app/SecretController.ts
import { EventHandler, Get } from '@stone-js/router'

@EventHandler('/secret')
export class SecretController {
  @Get('/', { auth: 'secrets:read' })
  read () { return { secret: 42 } }
}
```

```ts recipe=testing-protected file=tests/secret.spec.ts
import { Authenticator } from '@stone-js/auth'
import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'

const tokenFor = async (claims: Record<string, unknown>): Promise<string> =>
  await Authenticator.create({ secret: process.env.AUTH_SECRET, issuer: 'tasks-api' }).sign(claims)

describe('GET /secret', () => {
  it('refuses an anonymous caller', async () => {
    const app = await createTestApp()

    expect((await app.send(makeIncomingHttpEvent({ url: '/secret' }))).statusCode).toBe(401)
  })

  it('refuses a token without the scope', async () => {
    const app = await createTestApp()
    const headers = { authorization: `Bearer ${await tokenFor({ sub: 'ada' })}` }

    expect((await app.send(makeIncomingHttpEvent({ url: '/secret', headers }))).statusCode).toBe(403)
  })

  it('answers a token with the scope', async () => {
    const app = await createTestApp()
    const headers = { authorization: `Bearer ${await tokenFor({ sub: 'ada', scope: 'secrets:read' })}` }

    expect((await app.send(makeIncomingHttpEvent({ url: '/secret', headers }))).json()).toEqual({ secret: 42 })
  })
})
```

## What `createTestApp` does not exercise

The test adapter replaces the real one and receives a ready event. So three things are **not** covered
by a test of this kind, and each needs another check:

- **Adapter middleware.** What a real adapter does with a raw request, such as turning a Node request or
  a Lambda payload into an event (body parsing, header and cookie reading), is dropped: you hand over the
  event already built. Check those with a real server in an integration run (`stone-js-build-and-cli`).
- **The `onTerminate` hook.** The real adapter raises it after the raw response is built; the test
  adapter returns the response directly and never does. Every other hook of the event fires. Code that
  must run at the end of an event (flushing a buffer, closing a connection) is untested by `send`.
- **Any component mount.** A server-rendered page is tested through the app: `response.html()` holds the
  rendered page, head included. `@stone-js/testing` mounts no React component and has no view
  queries. Parse the HTML with the library you already use (Testing Library, happy-dom), or render a
  component with that library outside Stone.js.

```ts recipe=testing-limits file=app/Application.ts
import { Hook, StoneApp } from '@stone-js/core'
import { NodeHttp } from '@stone-js/node-http-adapter'
import { Routing } from '@stone-js/router'

@NodeHttp()
@Routing()
@StoneApp({ name: 'limits' })
export class Application {
  @Hook('onEventHandled')
  handled ({ audit }: { audit: { record: (name: string) => void } }) { audit.record('onEventHandled') }

  @Hook('onTerminate')
  terminated ({ audit }: { audit: { record: (name: string) => void } }) { audit.record('onTerminate') }
}
```

```ts recipe=testing-limits file=tests/limits.spec.ts
import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'

it('fires every hook but onTerminate', async () => {
  const recorded: string[] = []
  const app = await createTestApp({ bindings: { audit: { record: (name: string) => recorded.push(name) } } })

  await app.send(makeIncomingHttpEvent({ url: '/nothing' }))

  expect(recorded).toContain('onEventHandled')
  expect(recorded).not.toContain('onTerminate') // raised by a real adapter only
})
```

## Rules of thumb

- Test through `send`: it is the cheapest test that still runs the real application.
- Assert the **status and the body** of failures too. A protected or validated route that answers `200`
  to an invalid or anonymous request is the bug these tests exist to catch.
- Do not mock the container, the router or the event. Substitute a service with `bindings` and leave
  the rest real.
- Never start a server from a unit test. Verify a built bundle by running it (`stone-js-build-and-cli`).

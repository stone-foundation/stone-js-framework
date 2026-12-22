---
name: stone-js-handlers-and-events
description: Explains how to write Stone.js handlers and services (class, factory and function forms), inject dependencies by destructuring the constructor (alias required), the life of one event through the adapter and kernel with the order of every hook (@Hook, onStart, onInit, onTerminate), middleware (@Middleware declares one, a route or global true attaches it, layers and priority), service providers (register and boot run for every event), and how errors reach an error handler. Load when writing or reviewing a handler, service, middleware, hook or provider, when a ContainerError says a binding cannot be resolved, or when a middleware or hook does not run.
---

# Handlers, services and the life of an event

A handler is the entry point of the domain: it receives an event and returns a value. Routing decides
which handler (`stone-js-routing`); the model is in the `stone` skill. Everything below holds for the
declarative form (decorators) and the imperative form (`define*`) alike.

## Three forms

| Form | Shape | Receives the container? |
|---|---|---|
| class | `new Handler(container)`, then `handle(event)` (or the named `action`) | yes, through the constructor |
| factory | `(container) => (event) => response` | yes |
| function | `(event) => response` | **never** |

A provider cannot be a function. A handler may be `async`; what it returns becomes the response.

### Inject by destructuring the constructor, and give services an alias

The container passed to a constructor (or a factory) is a proxy keyed by **alias**. Destructure the
aliases you need:

```ts recipe=handlers-declarative
import { Service, StoneApp } from '@stone-js/core'
import { IncomingHttpEvent } from '@stone-js/http-core'
import { NodeHttp } from '@stone-js/node-http-adapter'
import { EventHandler, Get, Routing } from '@stone-js/router'

@NodeHttp()
@Routing()
@StoneApp({ name: 'tasks' })
export class Application {}

// The alias is what makes `constructor ({ tasks })` work: without it nothing is bound under `tasks`.
@Service({ alias: 'tasks' })
export class TaskService {
  list (): string[] { return ['write the skill'] }
}

// A service is built per event, so it may ask for the event itself.
@Service({ alias: 'audit' })
export class AuditService {
  private readonly event: IncomingHttpEvent

  constructor ({ event }: { event: IncomingHttpEvent }) {
    this.event = event
  }

  caller (): string { return this.event.getHeader('x-caller', 'anonymous') }
}

@EventHandler('/tasks')
export class TaskController {
  private readonly tasks: TaskService
  private readonly audit: AuditService

  constructor ({ tasks, audit }: { tasks: TaskService, audit: AuditService }) {
    this.tasks = tasks
    this.audit = audit
  }

  @Get('/')
  list () {
    return { tasks: this.tasks.list(), caller: this.audit.caller() }
  }
}
```

- `ContainerError: Failed to resolve binding: Failed to resolve a binding with a key of type string with
  a value of 'prices' from the service container.` means nothing is bound under that alias. The
  usual cause is the missing `{ alias }`; the other is a class not exported from a file under `app/`.
  The response is a bare `500`.

```ts recipe=handlers-missing-alias
import { Service, StoneApp } from '@stone-js/core'
import { NodeHttp } from '@stone-js/node-http-adapter'
import { EventHandler, Get, Routing } from '@stone-js/router'

@NodeHttp()
@Routing()
@StoneApp({ name: 'prices' })
export class Application {}

@Service() // wrong: no alias, so `{ prices }` below has nothing to find
export class PriceService {
  total (): number { return 42 }
}

@EventHandler('/prices')
export class PriceController {
  private readonly prices: PriceService

  constructor ({ prices }: { prices: PriceService }) {
    this.prices = prices
  }

  @Get('/')
  total () { return { total: this.prices.total() } }
}
```

- Always bound: `config` and `blueprint` (the Blueprint), `logger`, `container`, `events`,
  `event` (and `request`), `originalEvent`, and `router` when routing is enabled. `error` and
  `response` appear while they exist.
- Services are singletons **within the event** by default (`singleton: true`).
- Keep a handler thin: it reads the event, calls a service, returns a value. The domain lives in
  services that never touch the event.

The imperative form has the same three shapes, and the service is a factory:

```js recipe=handlers-imperative
import { defineService, defineStoneApp } from '@stone-js/core'
import { nodeHttpAdapterBlueprint } from '@stone-js/node-http-adapter'
import { defineRoutes, routerBlueprint } from '@stone-js/router'

export const Application = defineStoneApp({ name: 'tasks' }, [routerBlueprint, nodeHttpAdapterBlueprint])

// A service factory receives the container and returns the service.
export const tasks = defineService(() => ({ list: () => ['write the skill'] }), { alias: 'tasks', isFactory: true })

const ping = (event) => ({ ping: event.getParam('who', 'nobody') }) // function: no container
const list = ({ tasks }) => () => tasks.list() // factory: container, then event
class Report {
  constructor ({ tasks }) { this.tasks = tasks } // class: container in the constructor

  show () { return { count: this.tasks.list().length } }
}

export const routes = defineRoutes([
  [ping, { path: '/ping/:who?', method: 'GET' }],
  [list, { path: '/tasks', method: 'GET', isFactory: true }],
  [Report, { path: '/report', method: 'GET', action: 'show', isClass: true }]
])
```

An app with no router is **one handler**: the application class with a `handle(event)` method, or
`defineStoneApp(handler, { name })` with a function or factory. It serves any context (a queue consumer,
a CLI command, a single Lambda). Add `@Routing()` when it grows. An application with neither a router
nor a handler fails at startup with `SetupError: No main event handler found. Every Stone.js app must
define one main event handler.`

```ts recipe=handlers-no-router
import { defineStoneApp, IncomingEvent, StoneApp } from '@stone-js/core'

@StoneApp({ name: 'consumer' })
export class ClassApplication {
  handle (event: IncomingEvent) {
    return { handled: event.getMetadataValue('job', 'none'), by: 'class' }
  }
}

export const functionApplication = defineStoneApp(
  (event: IncomingEvent) => ({ handled: event.getMetadataValue('job', 'none'), by: 'function' }),
  { name: 'consumer' }
)
```

## The life of one event

The adapter turns a platform cause into an `IncomingEvent`, the kernel builds a container for it, and
the pieces run in this order. Use `@Hook(name)` (or `defineHookListener(fn, { name })`) to run code at
a moment.

| Hook | When | Receives |
|---|---|---|
| `onStart` | once per process, before the first cause | `{ context, error, blueprint }`, no container |
| `onInit` | the event's container is up and its providers registered | the container |
| `onBuildingIncomingEvent` | the adapter builds the event | `{ context, error, blueprint }` |
| `onHandlingEvent` | providers booted, event about to be handled | the container |
| `onEvent` | the kernel got the event, before the kernel middleware | the container |
| `onExecutingEventHandler` | the handler is about to run | the container |
| `onExecutingErrorHandler` | only when something threw | the container |
| `onPreparingResponse`, `onResponsePrepared` | around building the response | the container |
| `onEventHandled` | the kernel is done | the container |
| `onBuildingRawResponse` | the adapter builds the platform response | `{ context, error, blueprint }` |
| `onTerminate` | after the response is built, in a real adapter | the container |
| `onStop` | once, when the process stops (the Node adapter on SIGINT and SIGTERM) | `{ context, error, blueprint }` |

`onStart` and `onStop` are once per process (open and close pools there). Every other hook fires for
each event inside its own container.

```ts recipe=lifecycle-hooks
import { Hook, StoneApp } from '@stone-js/core'
import { NodeHttp } from '@stone-js/node-http-adapter'
import { EventHandler, Get, Routing } from '@stone-js/router'

export const trail: string[] = []

@NodeHttp()
@Routing()
@StoneApp({ name: 'hooks' })
export class Application {
  @Hook('onStart') start () { trail.push('onStart') }
  @Hook('onInit') init () { trail.push('onInit') }
  @Hook('onBuildingIncomingEvent') building () { trail.push('onBuildingIncomingEvent') }
  @Hook('onHandlingEvent') handling () { trail.push('onHandlingEvent') }
  @Hook('onEvent') event () { trail.push('onEvent') }
  @Hook('onExecutingEventHandler') executing () { trail.push('onExecutingEventHandler') }
  @Hook('onExecutingErrorHandler') failing () { trail.push('onExecutingErrorHandler') }
  @Hook('onPreparingResponse') preparing () { trail.push('onPreparingResponse') }
  @Hook('onResponsePrepared') prepared () { trail.push('onResponsePrepared') }
  @Hook('onEventHandled') handled () { trail.push('onEventHandled') }
  @Hook('onBuildingRawResponse') raw () { trail.push('onBuildingRawResponse') }
}

@EventHandler('/h')
export class HookController {
  @Get('/ok') ok () { return 'ok' }
  @Get('/boom') boom () { throw new Error('boom') }
}
```

Use a **hook** for a moment of the lifecycle (startup, shutdown, observing every event) and
**middleware** to take part in handling a specific event (guard, transform). `createTestApp` does not
fire `onTerminate`: it is raised by the real adapter after the raw response is built (see
`stone-js-testing`).

## Middleware

`@Middleware(options)` **declares** a middleware class and binds it in the container under its alias.
It does **not** run by itself. Something has to attach it, and that is deliberate: the decorator says
"this class is a middleware", the developer decides where it applies.

| To run it | Write |
|---|---|
| on one route | `@Get('/x', { middleware: ['staffOnly'] })`, by alias, class or function |
| on every route of a group | `@EventHandler('/admin', { middleware: [...] })` |
| on every event, before routing | `@Middleware({ alias, global: true })` |
| on every route, after it is matched | `@Middleware({ alias, layer: 'router' })`: the only layer that can read the route |

Other options: `priority` (lower runs first), `alias`, `params`, `singleton`. A middleware is
`handle(event, next)`: call `next(event)` to continue, return a response to stop, change the event
before or the response after. Declared but never attached means never executed, with no warning.

```ts recipe=middleware-forms
import { Middleware, NextMiddleware, StoneApp } from '@stone-js/core'
import { IncomingHttpEvent, jsonHttpResponse } from '@stone-js/http-core'
import { NodeHttp } from '@stone-js/node-http-adapter'
import { EventHandler, Get, Routing } from '@stone-js/router'

@NodeHttp()
@Routing()
@StoneApp({ name: 'middleware' })
export class Application {}

@Middleware({ alias: 'stamp', global: true })
export class Stamp {
  async handle (event: IncomingHttpEvent, next: NextMiddleware<IncomingHttpEvent>) {
    event.setMetadataValue('stamp', 'global')
    return await next(event)
  }
}

@Middleware({ alias: 'staffOnly' })
export class StaffOnly {
  async handle (event: IncomingHttpEvent, next: NextMiddleware<IncomingHttpEvent>) {
    if (event.getHeader('x-staff') === undefined) {
      return jsonHttpResponse({ error: 'staff only' }, 403) // stop here, the handler never runs
    }
    return await next(event)
  }
}

@Middleware({ alias: 'neverAttached' })
export class NeverAttached {
  async handle (event: IncomingHttpEvent, next: NextMiddleware<IncomingHttpEvent>) {
    event.setMetadataValue('neverAttached', true)
    return await next(event)
  }
}

const tag = async (event: IncomingHttpEvent, next: NextMiddleware<IncomingHttpEvent>) => {
  event.setMetadataValue('tag', 'function')
  return await next(event)
}

@EventHandler('/m')
export class MiddlewareController {
  @Get('/open', { middleware: [tag] })
  open (event: IncomingHttpEvent) { return event.metadata }

  @Get('/staff', { middleware: ['staffOnly'] })
  staff () { return 'welcome' }
}
```

### Imperative middleware

`defineMiddleware(module, options)` is **not** the counterpart of a declared `@Middleware`: it writes to
the kernel's own list, so what it registers runs for **every event**, whatever its options. To run a
middleware on some routes only, pass the function or the class **itself** in the route's `middleware`
array, and do not also register it with `defineMiddleware` (a class registered by both ran twice). A
route cannot name a function or a factory by alias: `PipelineError: No method "handle" exists on pipe
"<alias>"`.

```js recipe=middleware-imperative
import { defineMiddleware, defineStoneApp } from '@stone-js/core'
import { jsonHttpResponse } from '@stone-js/http-core'
import { nodeHttpAdapterBlueprint } from '@stone-js/node-http-adapter'
import { defineRoutes, routerBlueprint } from '@stone-js/router'

export const Application = defineStoneApp({ name: 'imperative-middleware' }, [routerBlueprint, nodeHttpAdapterBlueprint])

// Every event, before routing.
export const stamp = defineMiddleware(async (event, next) => {
  event.setMetadataValue('stamp', 'every event')
  return await next(event)
}, { alias: 'stamp' })

// Only the routes that list it: the function itself, not an alias.
const staffOnly = async (event, next) => {
  return event.getHeader('x-staff') === undefined ? jsonHttpResponse({ error: 'staff only' }, 403) : await next(event)
}

export const routes = defineRoutes([
  [(event) => event.metadata, { path: '/open', method: 'GET' }],
  [(event) => event.metadata, { path: '/staff', method: 'GET', middleware: [staffOnly] }]
])
```

## Service providers

A provider adds bindings to the container. `register()` binds, `boot()` starts what needs the others.
Both run **for every event**, because the container is per event: keep them idempotent and cheap, and
put once-per-process work in `@Hook('onStart')`. A provider is a class with `@Provider()` or a factory
`defineServiceProvider((container) => ({ register, boot }))`; never a plain function.

```ts recipe=providers-lifecycle
import { defineServiceProvider, IContainer, Provider, StoneApp } from '@stone-js/core'
import { NodeHttp } from '@stone-js/node-http-adapter'
import { EventHandler, Get, Routing } from '@stone-js/router'

export const calls = { classRegister: 0, classBoot: 0, factoryRegister: 0, factoryBoot: 0 }

@NodeHttp()
@Routing()
@StoneApp({ name: 'providers' })
export class Application {}

@Provider()
export class ClassProvider {
  private readonly container: IContainer

  constructor (container: IContainer) {
    this.container = container
  }

  register () {
    calls.classRegister++
    this.container.instance('clock', { now: () => 'noon' })
  }

  boot () { calls.classBoot++ }
}

export const factoryProvider = defineServiceProvider((container: IContainer) => ({
  register: () => { calls.factoryRegister++; container.instance('zone', 'UTC') },
  boot: () => { calls.factoryBoot++ }
}))

@EventHandler('/p')
export class ProviderController {
  private readonly clock: { now: () => string }
  private readonly zone: string

  constructor ({ clock, zone }: { clock: { now: () => string }, zone: string }) {
    this.clock = clock
    this.zone = zone
  }

  @Get('/')
  show () { return { now: this.clock.now(), zone: this.zone } }
}
```

## Errors

A thrown error is routed by the **name of its class** (then each parent class, then `default`) to an
error handler. Declaring handlers, the status they must carry and the stable body of an API are in the
`stone-js-validation-and-errors` skill. Two rules belong here:

- An error handler returns a **response** (`jsonHttpResponse(body, status)`), not a plain value: a
  plain object is sent with status `200`.
- Do not catch to log and rethrow in every handler. Throw, and let one error handler answer.

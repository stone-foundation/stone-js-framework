---
name: stone-js
description: Explains the Stone.js model and the rules every other skill builds on, Application = Domain x Context, the four dimensions, three forms and two paradigms, no process state between events, the event accessors (getBody, getParam, getUser, event.metadata, and why get(key) reads a field named key), and decorator semantics (TC39 2023-11 at run time, legacy typings on purpose). Load first when writing, reviewing or debugging any Stone.js (@stone-js/*) application, when an event accessor returns undefined, when a service seems to forget its state, or when decorators throw SetupError. Holds the index of the other Stone.js skills.
---

# Stone.js: the model and the rules

An application is an **act**: `Application = Domain x Context -> Resolution`. Write the domain once
(handlers, services). The context (a Node server, a Lambda, a browser, a CLI, an edge worker) is
applied to it at run time by Stone.js. Changing where the app runs means changing the adapter, never
the domain.

| Dimension | Where it lives | What it does |
|---|---|---|
| Setup | the Blueprint (`stone.*` keys), built once before any event | one manifest of the whole configuration |
| Integration | an adapter, one package per platform | turns a raw platform cause into an `IncomingEvent`, and the response into a native effect |
| Initialization | the kernel (`@stone-js/core`) | builds a container for **one event**, runs middleware, hooks, the handler, the error handler |
| Functional | your code | handlers and services, no imposed structure |

## Rules that hold everywhere

1. **The domain never imports a platform.** A handler receives an event and returns a value. The
   adapter and the kernel build the response.
2. **Two paradigms at parity.** Declarative (decorators) and imperative (`define*` helpers) produce
   the same Blueprint. Anything one can do, the other can. Pick one per file, mix freely per project.
3. **Three forms everywhere.** A handler, middleware or error handler is a class, a factory or a
   function. The function form never receives the container. A provider cannot be a function.
4. **Every setting is a dotted `stone.*` key** on the Blueprint (see the `stone-js-config` skill).
5. **A module is activated by its decorator or by its blueprint, never a third way.**
   `@Validation()` and `validationBlueprint` mean the same thing; a `define*` fragment alone does
   nothing.
6. **ESM only** (`"type": "module"`). **Constructors are protected and objects expose
   `static create()`** inside the framework; your own classes are free.
7. **Lazy loading is the default** wherever it exists (views, optional drivers). Turn it off
   deliberately, not by habit.

## No state between events

The kernel keeps **no state between two events**. For each event it builds a fresh container, resolves
your handlers and services into it, and throws it away after the response. A "singleton" service is a
singleton **for that one event**.

```ts recipe=ephemeral-service
import { Service, StoneApp } from '@stone-js/core'
import { NodeHttp } from '@stone-js/node-http-adapter'
import { EventHandler, Get, Routing } from '@stone-js/router'

@Service({ alias: 'counter' })
export class Counter {
  private count = 0
  next (): number { return ++this.count }
}

@NodeHttp()
@Routing()
@StoneApp({ name: 'ephemeral' })
export class Application {}

@EventHandler('/count')
export class CountController {
  private readonly counter: Counter

  constructor ({ counter }: { counter: Counter }) {
    this.counter = counter
  }

  @Get('/')
  count () {
    return { count: this.counter.next() } // 1 on every request, never 2
  }
}
```

- **Do not keep request data in a field, a module variable or the Blueprint** and expect the next event
  to see it. In a Lambda it is gone; on a server a second instance never had it. Writing the Blueprint
  from a handler leaks to every later event of the process, which is the same bug.
- State that must outlive an event belongs to a **driver or a store the application chooses**: a
  database, `@stone-js/cache` (memory for development, Redis in production), a queue. The container is
  a per-event workspace, never the store.
- A field set in a constructor or a factory is safe **because** it dies with the event.

## Event accessors

The incoming event is the same abstraction on every platform. These accessors exist on an HTTP event
(`IncomingHttpEvent` from `@stone-js/http-core`); the browser event has the same family.

| You want | Write | Not |
|---|---|---|
| the whole payload | `event.getBody()` | `event.get('body')` |
| a route parameter | `event.getParam('id')` | `event.get('params').id` |
| the caller | `event.getUser()` | `event.get('user')` |
| what the adapter or a middleware stored | `event.metadata` or `event.getMetadataValue(key)` | `event.get('metadata')` |
| a header or a cookie | `event.getHeader(name)`, `event.getCookie(name)` | `event.get('authorization')` |

`event.get(key)` is **a lookup of a field named `key`**: first a route parameter, then a field of the
body, then a query string field, then metadata. It is for a value that may come from anywhere, with a
fallback (`event.get('page', 1)`). It never returns "the body", "the params" or "the metadata", unless
the payload has a field with that name. It never reads headers or cookies, on purpose: a header must
not be satisfiable by a query string.

```ts recipe=event-accessors
import { StoneApp } from '@stone-js/core'
import { NodeHttp } from '@stone-js/node-http-adapter'
import { IncomingHttpEvent } from '@stone-js/http-core'
import { EventHandler, Post, Routing } from '@stone-js/router'

@NodeHttp()
@Routing()
@StoneApp({ name: 'accessors' })
export class Application {}

@EventHandler('/users')
export class UserController {
  @Post('/:id')
  update (event: IncomingHttpEvent) {
    return {
      payload: event.getBody(), // the whole body
      id: event.getParam('id'), // a route parameter, and nothing else
      locale: event.metadata.locale, // what an adapter or a middleware stored
      user: event.getUser() ?? null, // the caller, undefined when anonymous
      title: event.get('title'), // a field NAMED title: param, body, query, then metadata
      field: event.get('body') // a field NAMED body, not the payload: undefined here
    }
  }
}
```

In tests, build a real event (`makeIncomingHttpEvent`) and never a hand-made object with a stubbed
`get`: a fake `get` makes `event.get('body')` look correct and hides the bug (see the
`stone-js-testing` skill).

On a non-HTTP event (a queue message, a timer, a raw cloud event) there are no params or body:
`event.get(key)` reads **metadata** only, and the raw platform event is `event.metadata`.

## Decorators

Decorators are **TC39 stage-3, version 2023-11**, with `Symbol.metadata`. Never `reflect-metadata`.
Injection is by **alias** (`@Service({ alias: 'tasks' })` then `constructor ({ tasks })`), not by type.

The typings and the run time are deliberately different, and that is a permanent decision:

- **At run time, 2023-11 only.** `stone build` compiles with Babel `@babel/plugin-proposal-decorators`
  at `version: '2023-11'`. A test runner must emit the same.
- **The published signatures are the legacy ones, on purpose.** The type checker only knows that
  shape for method decorators, and the framework's wrappers accept the 2023-11 call and reject the
  legacy call with a clear error. So a typed project sets `experimentalDecorators: true` in
  `tsconfig.json` **for the type checker only**: without it, `@Get(...)` fails with `TS1241`. A
  JavaScript project has no checker and needs no flag.
- The two forms are strictly either/or. Do not "fix" the typings, do not add a second signature, do not
  add `reflect-metadata`, do not remove the flag to "go standard": the application then stops
  compiling. When a snippet in a test applies a method decorator by hand, put
  `// @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose`
  on the line above.
- **esbuild reads that same flag and then emits the legacy form**, so a decorated class imported under
  a bare Vitest throws `SetupError: Class decorators must be used with the 2023-11 decorators
  proposal`. Run `stone test`, or give your own runner config the two options (see the
  `stone-js-testing` skill).

## The other skills

| Skill | Load it for |
|---|---|
| `stone-js-routing` | routes, `@EventHandler`, `@Get`/`@Post`, `@Page`, key routing, parameters, names |
| `stone-js-handlers-and-events` | handler forms, injection, the event lifecycle, hooks, middleware |
| `stone-js-config` | the Blueprint, `stone.*` keys, `@Configuration`, activating a module |
| `stone-js-validation-and-errors` | `validate`, `ValidationError`, `@ErrorHandler`, HTTP errors |
| `stone-js-auth` | authentication, tokens, policies, 401 and 403 |
| `stone-js-testing` | `stone test`, `createTestApp`, real events, replacing a service |
| `stone-js-build-and-cli` | `stone build`, `dev`, `.stone/`, bundles, plugins |
| `stone-js-common-errors` | an error message to look up: symptom, cause, fix |
| `stone-js-adapters`, `stone-js-faas` | where the app runs: Node, edge, Lambda, other clouds |
| `stone-js-react`, `stone-js-mobile`, `stone-js-i18n` | views, native apps, translations |
| `stone-js-modules` | the official modules (cache, queue, realtime, mail, and the rest) |
| `stone-js-spec-writing`, `stone-js-spec-driven`, `stone-js-review` | working from a written spec: writing it, implementing it test first, reviewing the result |

## Working with the live app

`stone mcp` (package `@stone-js/mcp-dev`) serves the framework's knowledge and introspects this app.
Call `stone_routes`, `stone_config`, `stone_adapters`, `stone_providers` and `stone_kernel` to see what
the app really declares before assuming, and `stone_search` before guessing an option name.

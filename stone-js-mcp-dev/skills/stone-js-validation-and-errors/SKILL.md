---
name: stone-js-validation-and-errors
description: Explains how to validate request input in Stone.js with @stone-js/validation (the route validation option, @Validate, the validate middleware, @ValidationSchema rule sets, zod or any Standard Schema engine, validatedBody and validatedQuery) and how to turn every failure into an answer (ValidationError, @ErrorHandler and defineErrorHandler, the http-core errors NotFoundError and HttpError, the default JSON body, the default handler). Load when adding validation to a route, choosing the status and body of an error, writing an error handler, or when invalid input answers 200 or 500 instead of an error body.
---

# Validation and errors

Validation turns untrusted input into a typed value or throws. Error handlers turn every thrown error
into the answer the client sees. The two meet at `ValidationError`.

## Validate input

Activate the module first (`@Validation()` on the app class, or `validationBlueprint` in an imperative
app). **Without it, the route `validation` option is silently ignored and an invalid body is accepted**
(see `stone-js-config`).

A route declares what it accepts. One schema means the **body**; a map names the sources.

```ts recipe=validation-routes
import { z } from 'zod'
import { Service, StoneApp } from '@stone-js/core'
import { IncomingHttpEvent } from '@stone-js/http-core'
import { NodeHttp } from '@stone-js/node-http-adapter'
import { Validate, Validation, ValidationSchema, validate } from '@stone-js/validation'
import { EventHandler, Get, Post, Routing } from '@stone-js/router'

@NodeHttp()
@Validation()
@Routing()
@StoneApp({ name: 'validation' })
export class Application {}

const NewTask = z.object({ title: z.string().min(1), done: z.boolean().default(false) })

// A schema is anything with `validate(data)`, `safeParse`, or the Standard Schema `~standard` field.
const Page = {
  validate: (data: any) => Number.isInteger(Number(data?.page)) && Number(data.page) >= 1
    ? { success: true as const, value: { page: Number(data.page) } }
    : { success: false as const, issues: [{ path: ['page'], message: 'page must be 1 or more' }] }
}

@Service({ alias: 'tags' })
export class TagService {
  known (): string[] { return ['urgent', 'later'] }
}

// A rule set is a service: it may ask for what the application provides.
@ValidationSchema('labelledTask')
export class LabelledTask {
  private readonly tags: TagService

  constructor ({ tags }: { tags: TagService }) {
    this.tags = tags
  }

  rules () {
    return { body: z.object({ tag: z.string().refine(tag => this.tags.known().includes(tag), 'unknown tag') }) }
  }
}

@EventHandler('/tasks')
export class TaskController {
  @Post('/', { validation: NewTask }) // the body
  create (event: IncomingHttpEvent) {
    return { task: event.getMetadataValue('validatedBody') }
  }

  @Get('/', { validation: { query: Page } }) // another source, by name
  list (event: IncomingHttpEvent) {
    return { query: event.getMetadataValue('validatedQuery') }
  }

  @Get('/:id', { validation: { params: z.object({ id: z.coerce.number().int() }) } })
  show (event: IncomingHttpEvent) {
    return { params: event.getMetadataValue('validatedParams') }
  }

  @Post('/labelled', { validation: 'labelledTask' }) // a rule set, by alias
  labelled () { return { ok: true } }

  @Validate({ body: NewTask }) // the same declaration, next to the method instead of in the route
  @Post('/decorated')
  decorated (event: IncomingHttpEvent) { return event.getMetadataValue('validatedBody') }

  @Post('/checked', { middleware: [validate({ body: NewTask })] }) // only checks, publishes nothing
  checked (event: IncomingHttpEvent) { return { published: event.getMetadataValue('validatedBody') ?? null } }
}
```

- The route option and `@Validate` publish the parsed value under `validatedBody`, `validatedQuery` and
  `validatedParams` (defaults applied, coerced types). Read them with
  `event.getMetadataValue('validatedBody')`. **Do not read them with `event.get('validatedBody')`**:
  `get` looks at the payload before the metadata, so a client that sends a field named
  `validatedBody` replaces what was validated.
- The `validate({ ... })` middleware only checks and throws; it publishes nothing. Use it when the
  handler reads the raw input anyway.
- A string (`validation: 'labelledTask'`) names a `@ValidationSchema` rule set. Its `rules()` returns
  one schema (the body) or a map of sources, and its constructor receives services like any class.
- Engines: a zod schema, any object implementing Standard Schema (the `~standard` field), a `safeParse`
  object, or the native `{ validate(data) }` shape shown for `Page`, which returns
  `{ success: true, value }` or `{ success: false, issues: [{ path, message }] }`.

### A failed validation is an error, not a response

Invalid input throws a `ValidationError` before the handler runs. It carries `issues` and
`toIssuesRecord()`, which maps `body.title` to its messages. It does **not** answer by itself: with no
error handler it reaches the generic one and the client gets a bare server error body, so declare a
handler and **set the status your API promises** (next section).

## Answer errors

An error handler is a class with `handle(error, event)`, selected by the **name of the error class**:
the error's own class first, then each parent class, then `default`. It must return a **response**.

```ts recipe=errors-declared
import { z } from 'zod'
import { ErrorHandler, StoneApp } from '@stone-js/core'
import { HttpError, jsonHttpResponse, NotFoundError } from '@stone-js/http-core'
import { NodeHttp } from '@stone-js/node-http-adapter'
import { Validation, ValidationError } from '@stone-js/validation'
import { EventHandler, Get, Post, Routing } from '@stone-js/router'

@NodeHttp()
@Validation()
@Routing()
@StoneApp({ name: 'errors' })
export class Application {}

// A domain error is a plain class. Its name is what handlers are matched on.
export class OutOfStock extends Error {
  readonly sku: string

  constructor (sku: string) {
    super(`No stock for ${sku}`)
    this.name = 'OutOfStock'
    this.sku = sku
  }
}

@ErrorHandler({ error: 'ValidationError' })
export class InvalidInput {
  handle (error: ValidationError) {
    return jsonHttpResponse({ errors: error.toIssuesRecord() }, 422) // the status is the API's choice
  }
}

@ErrorHandler({ error: 'OutOfStock' })
export class OutOfStockHandler {
  handle (error: OutOfStock) {
    return jsonHttpResponse({ error: 'out_of_stock', sku: error.sku }, 409)
  }
}

@EventHandler('/orders')
export class OrderController {
  @Post('/', { validation: z.object({ sku: z.string().min(1) }) })
  create () { throw new OutOfStock('A1') }

  @Get('/missing') missing () { throw new NotFoundError('No such order') }
  @Get('/limited') limited () { throw new HttpError('Quota', 429) }
  @Get('/broken') broken () { throw new Error('database password is hunter2') }
}
```

- `@ErrorHandler({ error: 'A' })` or `{ error: ['A', 'B'] }`. A handler is registered per error name.
  Declaratively it is a class with `handle`; imperatively it is a class, a factory (container in, handler function out) or a function.
- A handler for a **parent** class catches the children: `ValidationError` extends `IntegrationError`,
  so `@ErrorHandler({ error: 'IntegrationError' })` also receives validation failures.
- The constructor receives the container like any class: `constructor ({ logger }) { ... }`.

### What the client gets without a handler

| Thrown | Status | Body for a client accepting JSON |
|---|---|---|
| `NotFoundError`, `BadRequestError`, `UnauthorizedError`, `ForbiddenError`, `MethodNotAllowedError` | 404, 400, 401, 403, 405 | `{ "error": "Not Found" }` and so on |
| `HttpError(message, status, headers)` | `status` | `{ "error": "<reason phrase of the status>" }` |
| any error declaring a numeric `statusCode` from 400 to 599 | that status | `{ "error": "<its message>" }` |
| anything else, including `Error` | 500 | `{ "error": "Internal Server Error" }` |

The message of an unknown error never reaches the client: `database password is hunter2` in the
recipe above is only logged. A client that prefers `text/html` or `text/plain` gets the same reason
phrase as plain text. Use these errors rather than building a response in a handler: throwing keeps
the handler about the domain and the answer in one place.

### A `default` handler sees everything unmatched

`@ErrorHandler({ error: 'default' })` replaces the generic handler for **every** error no named handler
matched, including `NotFoundError` and `HttpError`. Keep their status, or they all become your
fallback status:

```ts recipe=errors-default
import { ErrorHandler, StoneApp } from '@stone-js/core'
import { jsonHttpResponse, NotFoundError } from '@stone-js/http-core'
import { NodeHttp } from '@stone-js/node-http-adapter'
import { EventHandler, Get, Routing } from '@stone-js/router'

@NodeHttp()
@Routing()
@StoneApp({ name: 'fallback' })
export class Application {}

@ErrorHandler({ error: 'default' })
export class Fallback {
  handle (error: Error & { statusCode?: number }) {
    const status = typeof error.statusCode === 'number' ? error.statusCode : 500
    return jsonHttpResponse({ error: status >= 500 ? 'Something went wrong.' : error.message }, status)
  }
}

@EventHandler('/x')
export class Controller {
  @Get('/missing') missing () { throw new NotFoundError('No such thing') }
  @Get('/broken') broken () { throw new Error('secret') }
}
```

### Return a response, never a plain value

A handler that returns a plain object is **answered with status 200**, an error page that says success:

```ts recipe=errors-plain-value
import { ErrorHandler, StoneApp } from '@stone-js/core'
import { NodeHttp } from '@stone-js/node-http-adapter'
import { EventHandler, Get, Routing } from '@stone-js/router'

@NodeHttp()
@Routing()
@StoneApp({ name: 'plain' })
export class Application {}

@ErrorHandler({ error: 'Error' })
export class Wrong {
  handle () { return { error: 'something failed' } } // wrong: use jsonHttpResponse(body, status)
}

@EventHandler('/x')
export class Controller {
  @Get('/') fail () { throw new Error('boom') }
}
```

### Imperative handlers

```js recipe=errors-imperative
import { defineErrorHandler, defineStoneApp } from '@stone-js/core'
import { jsonHttpResponse } from '@stone-js/http-core'
import { nodeHttpAdapterBlueprint } from '@stone-js/node-http-adapter'
import { defineRoutes, routerBlueprint } from '@stone-js/router'

class DomainError extends Error {
  constructor (name, message) {
    super(message)
    this.name = name
  }
}

export const Application = defineStoneApp({ name: 'errors' }, [routerBlueprint, nodeHttpAdapterBlueprint])

// A function: (error, event) => response. No container.
export const outOfStock = defineErrorHandler(
  (error) => jsonHttpResponse({ error: 'out_of_stock', message: error.message }, 409),
  { error: 'OutOfStock' }
)

// A factory receives the container and returns that function.
export const expired = defineErrorHandler(
  ({ logger }) => (error) => { logger.warn(error.message); return jsonHttpResponse({ error: 'expired' }, 410) },
  { error: 'Expired', isFactory: true }
)

// A class has `handle` and receives the container in its constructor.
export const locked = defineErrorHandler(
  class { handle () { return jsonHttpResponse({ error: 'locked' }, 423) } },
  { error: 'Locked', isClass: true }
)

export const routes = defineRoutes([
  [() => { throw new DomainError('OutOfStock', 'No stock for Z9') }, { path: '/stock', method: 'GET' }],
  [() => { throw new DomainError('Expired', 'Link expired') }, { path: '/expired', method: 'GET' }],
  [() => { throw new DomainError('Locked', 'Locked') }, { path: '/locked', method: 'GET' }]
])
```

Keep one rule: throw from the domain, answer in a handler. A `try` and `catch` in each controller that
builds its own response puts the answer in a hundred places.

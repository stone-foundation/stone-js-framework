# OpenAPI contract from your schemas

A Stone.js starter for **a public API contract that is read off the code, not written next to it**,
the recipe from
[A public API contract, generated from the schemas you already write](https://stonejs.dev/blog/openapi-from-your-schemas).

A spec kept beside the code is a second description of the same API, and a standing job to keep the
two equal. Here there is one description, the routes you already declare, and the document is
generated from it when it is requested.

## What it shows

One endpoint, `POST /tasks`, with nothing OpenAPI-specific in it. The route says what it accepts and
what it answers, and the contract reads the same declarations that run:

```ts
@EventHandler('/tasks')
export class TaskController {
  @Post('/', {
    name: 'tasks.create',
    validation: { body: NewTask },           // enforced before the handler, published as the request body
    resource: 'task',                         // shapes the answer, published as the response
    contract: {                               // what the router cannot know
      summary: 'Create a task',
      tags: ['tasks'],
      responses: { 422: { description: 'The body failed validation.', schema: ValidationFailure } }
    }
  })
  @JsonHttpResponse(201)
  create (event: IncomingHttpEvent): Task {
    const input = event.getMetadataValue<NewTaskInput>('validatedBody') as NewTaskInput
    return createTask(input) // persist it in your own store here
  }
}
```

Three modules do the work, enabled on the application (`app/Application.ts`):

| Decorator | What it does |
|---|---|
| `@OpenApi()` | Publishes the contract: `/openapi.json`, and a Swagger UI explorer at `/docs`. It reads the routing table. |
| `@Validation()` | Makes the route's `validation` option run, and sets `validatedBody` once the schema passed. |
| `@Routing()` | The router the contract is read from. |

The rest of `app/`:

| File | Role |
|---|---|
| `schemas.ts` | `NewTask` (the request) and `ValidationFailure` (the 422 body), each used by the code and by the document. |
| `TaskResource.ts` | What leaves the API for a task. `createdAt` is on the domain task and not in the schema, so it never leaves. |
| `ValidationErrorHandler.ts` | Answers a `ValidationError` with `422` and the issues keyed by field. The status is your decision, stated once. |
| `HealthController.ts` | `GET /health`, with `contract: false` so it stays out of the document. |
| `configurations/OpenApiConfiguration.ts` | Declares the server URL the document advertises (see below). |

## Run it

```bash
npm install
npm run dev
```

It listens on port 8080. Set `PORT` when that one is taken (`PORT=3000 npm run dev`).

```bash
curl -i -X POST localhost:8080/tasks -H 'content-type: application/json' -d '{"title":"Ship it"}'
# 201, {"id":"...","title":"Ship it","done":false}

curl -i -X POST localhost:8080/tasks -H 'content-type: application/json' -d '{"title":""}'
# 422, {"message":"The given data failed validation.","errors":{"body.title":["..."]}}

curl localhost:8080/openapi.json     # the contract, for tools and agents
```

Open `http://localhost:8080/docs` for the interactive explorer.

To run the built server instead: `npm run build`, then `npm run preview` (it runs `dist/server.mjs`).

## The server URL

Left alone, the document names the host that answered, and the Node adapter does not pass the port
on, so a document fetched from `localhost:3000` would advertise `http://localhost`. The starter
declares the server instead:

- `PUBLIC_URL`, when set: the address clients call (a proxy, a gateway, a domain).
- Otherwise `http://localhost:<PORT>`, with `PORT` defaulting to 8080.

## The contract is a file you review

```bash
npm run openapi          # stone openapi export -o openapi.json
```

writes the same document to `openapi.json`, which is committed. When a schema, a route option or a
resource changes, the test below fails until you regenerate it, so a change to the public contract
shows up as a diff in the pull request instead of going unnoticed.

## Test

```bash
npm test
```

The tests boot the real application in memory with `createTestApp()` from `@stone-js/testing` and send
real events through the kernel. Nothing is mocked. They check:

- `POST /tasks`: `201` with the published shape, `422` with the field named for each kind of bad
  body, nothing leaking that the resource does not describe, nothing kept between requests, and a
  body key forged as `validatedBody` ignored.
- The document: the operation, its request and response schemas, the declared server (with `PORT`
  and `PUBLIC_URL`), `contract: false`, and the Swagger UI page.
- That the contract and the API agree: the request schema the document publishes is turned back into
  a validator, and its verdict on a set of bodies must be the API's answer to the same bodies. The
  `201` and `422` answers must match the schemas the document publishes for them.
- That `openapi.json` is the contract the app serves.

`npm run test:cvg` adds coverage.

## What this does not do

- **It stores nothing.** `createTask` is pure and the framework keeps no state between events, so
  where tasks live is your store (a database, a cache driver) behind the handler. The contract does
  not change when you add one. There is no `GET /tasks` for that reason.
- **It does not derive error responses.** The `422` is stated under `contract.responses`, with a
  schema shared with the error handler. Any other error response is yours to state the same way.
- **It publishes OpenAPI 3.0.3, and lists the contract's own routes.** `/openapi.json` and `/docs`
  appear in `paths`, and `HEAD` appears next to `GET` with the same `operationId`, which a strict
  linter flags.
- **The explorer comes from a CDN.** `/docs` loads Swagger UI from unpkg, so it needs outbound
  network access. `/openapi.json` does not.
- **The build warns once.** `stone build`, `stone dev` and `npm run openapi` print
  `no OpenAPI document found at .stone/tmp/openapi.json`. That is the typed-frontend plugin, which
  has nothing to read in a backend-only app. It is harmless.
- **`vite` is pinned to 6 in `devDependencies` on purpose.** Left to the package manager, Vitest 4
  resolves Vite 8, which ignores the decorator setting `stone test` writes, and the first decorated
  class fails with `SetupError`.

More in [OpenAPI](https://stonejs.dev/docs/extensions/openapi),
[Validation](https://stonejs.dev/docs/extensions/validation) and
[Resources](https://stonejs.dev/docs/extensions/resources).

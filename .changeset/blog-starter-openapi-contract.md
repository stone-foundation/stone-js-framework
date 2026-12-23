---
"@stone-js/blog-starters": patch
---

fix(blog-starters): the `openapi-contract` starter answers, and its contract is read off the routes

On the published 0.8.20, `POST /tasks` answered `500` on every request, valid or not. The route guarded itself with `validate({ body: NewTask })` as route middleware, which throws `Event is not bound` before the handler runs, and the handler read the body with `event.get('body')`. The starter's tests passed anyway: they replaced the framework's decorators with no-ops and called the handler with a fake event.

The starter now shows the path the article teaches:

- The route declares what it accepts and what it answers: `validation: { body: NewTask }`, `resource: 'task'`, `@JsonHttpResponse(201)`, and `contract` for the summary, tags and the `422` body. `@OpenApi()` serves `/openapi.json` and `/docs` from those declarations. The hand-written `OpenApiGenerator` document, which restated the route and claimed that "each operation references" a schema it inlined, is gone.
- The handler reads `getMetadataValue('validatedBody')`, so a `validatedBody` key forged in the request body is ignored.
- A `ValidationErrorHandler` answers `422`, and the `422` body is documented with the schema the handler sends.
- The in-memory `TaskService`, whose list was lost between events, is replaced by a pure `createTask`. The starter says plainly that persistence is the app's own store.
- The advertised server is declared from `PUBLIC_URL`, or `localhost` on `PORT`, instead of a hardcoded `http://localhost:8080` (the Node adapter does not pass the port on).
- `GET /health` carries `contract: false`, and a committed `openapi.json` (from `npm run openapi`) is checked against what the app serves.

The tests boot the real application with `createTestApp()` and assert status, body and headers, including that the request schema the document publishes predicts the API's answer to a set of bodies. `npm test` now runs `stone test`, which sets the decorator semantics. `vite` is pinned to 6 in `devDependencies`, because Vitest 4 otherwise resolves Vite 8, which ignores that setting. `@stone-js/env`, `@stone-js/resources` and `@stone-js/testing` are declared.

---
name: stone-js-common-errors
description: A lookup table of the Stone.js errors and silent misbehaviours developers hit most, each with the exact message or symptom, the real cause and the fix, grouped by topic (startup and decorators, routing, injection, configuration, validation and errors, auth, testing, build) and pointing to the skill that explains it. Load when an error message, a 404, a 403, a 200 that should be an error, a setting that has no effect, a service that is not found, a test that passes but production differs, or a build that fails needs diagnosing fast.
---

# Common errors

Look up the **exact symptom**, read the cause, apply the fix, and open the skill in the last column when
the cause is not obvious. Every row was reproduced against the framework, not copied from a guess.

## Startup and decorators

| Symptom | Cause | Fix | Skill |
|---|---|---|---|
| `SetupError: No main event handler found. Every Stone.js app must define one main event handler.` | The application has nothing to hand an event to: no `@Routing()`, no `handle(event)` method, no handler function | Add `@Routing()` (and `@EventHandler` classes), or give the application class a `handle` method | `stone-js-handlers-and-events` |
| `SetupError: Class decorators must be used with the 2023-11 decorators proposal. ...` or `Class method decorators must be used with the 2023-11 ...` or `This decorator can only be applied to class methods` | The runner (vitest, esbuild) emits **legacy** decorators because `tsconfig.json` sets `experimentalDecorators: true` for the checker | Run with `stone test`, or give vitest `esbuild: decoratorSemantics` from `@stone-js/testing/vitest`. Keep the flag in `tsconfig.json` | `stone-js-testing` |
| `ReferenceError: describe is not defined` | Bare vitest, globals off | `stone test` | `stone-js-testing` |
| `error TS1241: Unable to resolve signature of method decorator when called as an expression` (and `TS1270`) | The checker sees the legacy method-decorator typings and your tsconfig does not set `experimentalDecorators: true`. The typings are deliberate and strictly either/or with 2023-11 | Set `experimentalDecorators: true` in `tsconfig.json`. In a test file only, put `// @ts-expect-error TS1241` above the decorated method | `stone-js` |

## Routing and events

| Symptom | Cause | Fix | Skill |
|---|---|---|---|
| `404` with body `{"error":"Not Found"}` and the log line `RouteNotFoundError: Route /hello could not be found.` though `@Get('/hello')` exists | The route verb sits on a class that is not an `@EventHandler` (for example the `@StoneApp` class): it is never registered | Put routes on an `@EventHandler` class | `stone-js-routing` |
| `405` on a path that exists | The path is declared for other methods only | Declare the method, or call the right one | `stone-js-routing` |
| `404` on `/tasks/abc` for `@Get('/:id', { rules: { id: /\d+/ } })` | The rule keeps the path out of the route | Intended: loosen the rule or fix the caller | `stone-js-routing` |
| Imperative route answers `500` | A class module without `isClass: true`: the kind is never inferred in `defineRoutes` | Add `isClass: true` | `stone-js-routing` |
| Imperative route answers `200` with an empty or wrong body | A factory without `isFactory: true` is treated as the handler itself | Add `isFactory: true` | `stone-js-routing` |
| Child of an imperative group answers `404` | A `[module, options]` pair was put under `children`: a child is a definition object | Write `{ path, method, handler }` objects as children | `stone-js-routing` |
| `IntegrationError: The error handler for KeyRoutingError is not provided.` | A strict key route received a key nobody handles, and no error handler exists for `KeyRoutingError` | Declare an `@ErrorHandler` for it, or drop `strict` | `stone-js-routing` |
| `event.get('body')` is `undefined`, `event.get('id')` finds nothing | `get(key)` reads the field **named** `key` (parameter, then payload, then query, then metadata). It does not return the payload and never reads headers or cookies | `getBody()`, `getParam('id')`, `getHeader('x')`, `event.metadata` | `stone-js` |
| `event.getParam('id')` is `undefined` in a global middleware | The router has not matched yet | `await router.findParam(event, 'id')`, or use a route-layer middleware | `stone-js-routing` |
| A counter or cache in a service resets on every request | Services are built again for each event: the framework keeps no state between events | Keep inter-request state in a store the application chooses | `stone-js` |

## Injection, middleware, hooks

| Symptom | Cause | Fix | Skill |
|---|---|---|---|
| `ContainerError: Failed to resolve binding: Failed to resolve a binding with a key of type string with a value of 'x' from the service container.` (answered as a bare error) | Nothing is bound under `x`: `@Service()` has no `{ alias: 'x' }`, or the class is not exported from `app/` | `@Service({ alias: 'x' })` | `stone-js-handlers-and-events` |
| A `@Middleware` class never runs | `@Middleware()` only **declares**. Nothing attached it | Attach it: route `middleware: ['alias']`, a group, or `global: true` | `stone-js-handlers-and-events` |
| `PipelineError: No method "handle" exists on pipe "x"` | A route lists the alias `x`, and the alias resolves to a function or a factory, which has no `handle` | Pass the function itself in `middleware: [fn]`, or make it a class | `stone-js-handlers-and-events` |
| A middleware registered with `defineMiddleware` runs on every route, or twice | `defineMiddleware` writes to the kernel list (every event), and the route listed it again | Register it with `defineMiddleware` **or** list it on the route, not both | `stone-js-handlers-and-events` |

## Configuration

| Symptom | Cause | Fix | Skill |
|---|---|---|---|
| A route option (`validation`, `auth`, `authz`) does nothing: an invalid body answers `200`, a protected route answers an anonymous caller | The module is not activated; its options are ignored without a word | Activate it by its decorator **or** its blueprint | `stone-js-config` |
| Every route naming a policy answers `403` with `no policy is registered under that name` | A configuration did `blueprint.set('stone.authz', {...})`: `set` on an object **replaces** the bucket and drops the registered policies | Set a leaf (`stone.authz.resolveAbility`) or use `add` | `stone-js-config` |
| A setting changes from one request to the next | A handler wrote to the Blueprint, which outlives the event | Write the Blueprint before startup only, in a `@Configuration` | `stone-js-config` |
| A `@Configuration` value is read once and never moves | Configurations run once at assembly | `@Configuration({ live: true })` re-applies it per event, at a cost | `stone-js-config` |

## Validation and errors

| Symptom | Cause | Fix | Skill |
|---|---|---|---|
| Invalid input answered with a bare `{"error":"Internal Server Error"}` and `ValidationError: The given data failed validation.` in the log | `ValidationError` has no handler of its own | Declare an `@ErrorHandler({ error: 'ValidationError' })` and choose the status | `stone-js-validation-and-errors` |
| An error page answers success (`200`) | The error handler returned a plain object, which is a successful body | Return `jsonHttpResponse(body, status)` | `stone-js-validation-and-errors` |
| `TypeError: this.resolveErrorHandler(...).handle is not a function` | A factory error handler returned a response instead of a handler function | A factory is `(container) => (error, event) => response` | `stone-js-validation-and-errors` |
| After adding a `default` error handler every 404 and 401 became the fallback status | A `default` handler receives every unmatched error, `NotFoundError` and `HttpError` included | Read `error.statusCode` and keep it | `stone-js-validation-and-errors` |
| `event.get('validatedBody')` returns what the client sent | A body field named `validatedBody` wins over the metadata in `get` | `event.getMetadataValue('validatedBody')` | `stone-js-validation-and-errors` |

## Authentication and authorization

| Symptom | Cause | Fix | Skill |
|---|---|---|---|
| `401` `Authentication required.` | No valid claims on a route that declares `auth` | Send `Authorization: Bearer <jwt>` | `stone-js-auth` |
| `401` `Invalid or expired token.` on a **public** route | A token is verified as soon as it is sent, required or not | Send a valid token or none | `stone-js-auth` |
| `403` `Missing required scope(s): tasks:write.` | The token's `scope` claim lacks it | Issue the scope | `stone-js-auth` |
| `403` `You are not allowed to delete Task.` for **everyone**, admin included | `@Auth` is written above `@Authz`, so the ability is built before the token is read | Write `@Authz` above `@Auth` (an imperative app lists `authBlueprint` first) | `stone-js-auth` |
| `403` `The policy 'x' denied this request.` | The policy returned `false` | Fix the policy | `stone-js-auth` |

## Testing

| Symptom | Cause | Fix | Skill |
|---|---|---|---|
| `response.statusCode` is `undefined` and the content is an object | The application has no adapter decorator, so no HTTP response type | Add `@NodeHttp()` (or the adapter you target) to the application class | `stone-js-testing` |
| A fake given to `bindings` is ignored | The service is a class declared with `@Service({ alias })`: the alias keeps pointing at the class | Boot with `modules` and leave the real class out | `stone-js-testing` |
| A hook on `onTerminate` never fires in tests | The test adapter does not raise it | Cover it with a real run | `stone-js-testing` |
| A handler test passes, the route fails | The test used a hand-made `{ get }` event | Build a real event with `makeIncomingHttpEvent` | `stone-js-testing` |

## Build

| Symptom | Cause | Fix | Skill |
|---|---|---|---|
| `RollupError: Could not resolve "./helper.mjs" from ".stone/tmp/server.mjs"` | The root `server.mjs` is copied into `.stone/tmp/`, so a relative import breaks | package.json `imports` alias (`#helper`), or move the code under `app/` | `stone-js-build-and-cli` |
| `output` in `stone.config.mjs` is ignored, `dist/server.mjs` is written | The key is nested under `builder`; only flat keys count | `defineBuilderConfig({ output: 'api.mjs' })` | `stone-js-build-and-cli` |
| Strange build errors after a failed build | A failed build leaves `.stone/tmp` behind | `stone cache-clear` | `stone-js-build-and-cli` |

# @stone-js/mcp

## 0.8.21

### Patch Changes

- 56ebf8e: fix(authz): the policy samples in the documentation run, and the tests of mcp type-check

  The two policy samples in `@stone-js/authz` read the route parameter with `event.get('id')`. A policy runs as route middleware, before the router has bound the route's parameters, so that call throws (`Event is not bound`) and the request answers 500 for every caller, the author included. The samples now ask the router, `router.findParam(event, 'id')`. Three more samples were wrong in the same way: `@Policy` defined a method nothing calls (`update (user, post)`, where the framework calls `authorize (event)`), `@Authz` destructured the user that `resolveAbility` receives whole, and `constructor ({ authz })` named a service that is bound as `authorizer`. Each sample is now mounted on a real application and called by real requests.

  Only documentation comments and tests change, so nothing behaves differently once installed. The tests of `@stone-js/mcp` also type-check now: `tsc --noEmit` over the package goes from 17 errors to none.

- c3a3ebf: fix(mcp): a tool announces the arguments its route reads

  Behaviour change: `tools/list` now announces more arguments for a route that validates a query or names its body in a map of sources, and it announces the path parameters of a route that validates a bare schema.

  An agent only knows what `tools/list` says. A route validating `{ query: Schema }`, or a schema class whose `rules()` answers a map of sources, was announced with its path parameters alone: the agent called it without the query fields, and was told "The given data failed validation." with no field name. The same happened to `{ body: Schema }`, and the other way round a bare `validation: Schema` (the body) was announced without the path parameters, so the agent never learned which organisation or record the call was about and the route then failed to match.

  The input schema is now what the route reads, from what the call can deliver. Arguments travel as they always have: path parameters fill the path, and the rest goes in the body for `POST`, `PUT` and `PATCH` and in the query string for any other method. So a tool announces its path parameters plus the fields of the `body` schema, plus the fields of the `query` schema when the method carries no body. A `params` schema refines the description of the path parameters. `required` is the union of the path parameters and the required fields. A `query` schema on a method that carries a body is not announced, because the call has no way to put an argument there; announcing it would promise a field the route never receives.

  An application that states `mcp.inputSchema` is unaffected, and so is one with no validation: both keep what they had. An agent that called a tool without the newly announced required fields now learns before the call that they are needed, where it used to be refused after it.

- d10436c: fix(mcp): tools/list shows the tools the caller can reach

  `tools/list` answered every caller with the whole catalogue: the name, the description and the input schema of every tool, including the ones behind `auth`, a scope, an ability or a policy. A tool call already went through the route's own chain, so the tool could not be used, but a caller who is not allowed to call a tool could still read what it is called, what it does and what data it takes. For an anonymous caller that is the shape of the whole service.

  The list is now worked out for the caller who asks. For each tool, the guards its route already declares are asked on the caller's own credentials, on an event shaped like the tool's call, and the handler is never run:

  - `auth: true` or `@Protect()`: listed for a signed-in caller. A scope (`auth: 'tasks:write'`) is listed for a caller who holds it.
  - `authz` as an ability (`{ action, subject }` or `@Can(action, subject)`): listed for a caller whose ability allows it.
  - `authz` as a policy, on a tool that takes no argument: listed for a caller the policy accepts. On a tool that takes arguments the policy may read them, so the tool stays listed and the call decides.

  A guard that cannot be asked without the call or without a side effect leaves its tool listed: a middleware an application wrote, `rateLimit`, validation. A guard that fails instead of answering does the same. Hiding a tool by mistake is worse than listing it, because the call is guarded either way. `tools/call` is unchanged: a tool that was not listed is refused by its route exactly as before.

  `stone.mcp.filter` is now called with the request being answered as a third argument, `filter(tool, route, event)`, and may return a promise. It runs after the default and can only remove more tools. An application whose existing `filter(tool, route)` ignores the third argument is unaffected.

  Behaviour change: `tools/list` no longer returns tools the caller cannot reach. An application that relied on an anonymous `tools/list` showing everything should guard the endpoint (`stone.mcp.route`) or read the list as a signed-in caller. `@stone-js/auth` and `@stone-js/authz` are now optional peer dependencies, read when installed.

- 8ed63e4: feat(types): the module keys of a route are type-checked

  A module declares what it needs on a route under its own key (`rateLimit`, `validation`, `resource`, `auth`, `authz`, `mcp`, `contract`), and the router carries it without reading it. To stay agnostic, the router's `RouteDefinition` ends in an index signature, so every one of those keys was accepted with any value. `rateLimit: { max: 5, window: 60 }` compiled although a rule requires `by`, and so did `rateLimit: { maxx: 'many', by: 42 }`. At run time the first is counted on the caller's address, which is the one thing `@stone-js/rate-limit` argues against, and `tsc` said nothing.

  Each of the seven modules now adds its own key to `RouteDefinition` from its own package, with `declare module '@stone-js/router'`, using the type the module already accepts for the same declaration on a handler (`RateLimitInput`, `RouteValidation`, `RouteResource`, `ProtectInput`, `CanInput`, `McpInput`, `OpenApiOperation | false`). The router still names nobody. A route written as a definition is now checked: `defineRoute`, `defineRoutes`, the `definitions` of a router's configuration, and the `children` of a group.

  What stays as it was:

  - A key of a module that is not installed, and any key the application adds itself, is still accepted, because the index signature is still there.
  - The options a route decorator takes (`@Post(path, options)`, `@Controller(path, options)`) are not checked yet. The router derives their type with `Omit`, which drops every named property of a type that ends in an index signature, and fixing that narrows the router's own types, so it is left for 0.9.0.
  - Nothing is imported at run time. The augmentation is a declaration file, and the JavaScript each package ships is unchanged.

  `@stone-js/router` is now an optional peer dependency of the seven packages, for types only. Install it, which every routed application already does, and the check applies. Without it nothing changes, with one exception: an application that sets `skipLibCheck` to `false` and has no router gets `TS2307` from the package's `routeDeclarations.d.ts`. Keep the router installed, or leave `skipLibCheck` on.

  An application whose routes carry a value a module does not accept now sees it as a type error. Correct the value.

  `@stone-js/resources` also accepts what its documentation and its middleware already accepted and its types did not: a resource class, `@Get('/', { resource: TaskResource })` and `@Returns(TaskResource)`. `RouteResource` and `ReturnsInput` take a class in addition to a resource and a name. Without this the new check would have refused the documented form. No exported name is added.

  Two stale mentions are corrected along the way. `@stone-js/mcp` named the route key `openapi` in its README and comments, where the key it reads has been `contract` since the rename, and a comment in `@stone-js/rate-limit` showed a rule without `by`.

  Each package now has type tests, run by `test:types` against the built declarations under `strict` and `exactOptionalPropertyTypes`, with the forms the documentation shows that must compile and the forms that must be refused.

- e57d8bb: fix(deps): glob moves past its advisory; refactor: the findings of the static analysis are cleared

  **glob.** `@stone-js/cli`, `@stone-js/filesystem`, `@stone-js/i18n` and `@stone-js/use-react` now ask for `glob@^15.0.14` (GHSA-w4g8-mp59-hhc3, low severity, fixed in 15.0.14), so that what they install is fixed too.

  **One behaviour changes, on a degenerate input.** In `@stone-js/use-view`, a head descriptor field whose value is a plain object, a class instance without `toString` or a `Map` used to be written literally as `[object Object]` (as an attribute value, or as the text of a `<script>` or `<style>`), and an object without a prototype made server serialization throw. Such a value now counts as "no value": no attribute, no text. Numbers, arrays, `URL`, `Date`, classes with a `toString` and objects with `Symbol.toPrimitive` are written as before, by one rule shared by the server and the browser.

  **One public type is wider.** `decoratorResponseCallback` of `@stone-js/http-core` accepts a callback that returns the value or a promise of it, where it accepted a promise only. Every existing call still compiles; the response decorators of the package no longer wrap their factory in an `async` function that awaited nothing. An error thrown by the factory still reaches the caller as a rejected promise.

  **Four defects of `@stone-js/mcp-dev`, found while clearing the findings.** Reading a project with `stone check` backtracked over a hostile source file (`reflect-metadata` detection was quadratic: 14 s on 450 KB, 20 ms now). A quoted server name with a dotted key (`mcp_servers."stone".command`) was not seen as a collision with the block `stone mcp --init` writes, so the file declared the server twice. An error whose `code` is a member of `Object.prototype` (`constructor`, `toString`...) was taken for a code `stone check` knows. And `bootForCheck`, which promises never to throw, threw on circular or BigInt metadata, on a thrown value with no text form, on `throw null`, and on a getter that throws.

  **The rest changes nothing observable**: long functions of `@stone-js/cli` (the import scanner), `@stone-js/openapi` (the 3.0 dialect step), `@stone-js/mcp-dev` (the config snapshot and the route walk) and `@stone-js/use-view` (the head merge) are split into named steps, with their output compared before and after; nested ternaries and template literals are flattened; `String.raw`, `Set` lookups and `.at()` replace their longer forms; `@stone-js/realtime` names a failed connection as an `Error` and types `reconnect` without a redundant `undefined`; `@stone-js/cache` hands the decorated method to the store as it is.

- Updated dependencies [8a8bbf4]
- Updated dependencies [4426424]
- Updated dependencies [f5feb53]
- Updated dependencies [56ebf8e]
- Updated dependencies [800d94a]
- Updated dependencies [e7be925]
- Updated dependencies [a15b7e7]
- Updated dependencies [91cfdeb]
- Updated dependencies [a5dd947]
- Updated dependencies [b3675c0]
- Updated dependencies [253cf8f]
- Updated dependencies [3e4bfb2]
- Updated dependencies [e7b723d]
- Updated dependencies [159507e]
- Updated dependencies [76e57d5]
- Updated dependencies [06c8bca]
- Updated dependencies [763250b]
- Updated dependencies [262a188]
- Updated dependencies [0bff285]
- Updated dependencies [9aa2f86]
- Updated dependencies [541a050]
- Updated dependencies [84eec7c]
- Updated dependencies [d4bfa9b]
- Updated dependencies [829ab1e]
- Updated dependencies [4f43faa]
- Updated dependencies [796acb4]
- Updated dependencies [73fd240]
- Updated dependencies [916f792]
- Updated dependencies [5771a10]
- Updated dependencies [c5e895c]
- Updated dependencies [8ed63e4]
- Updated dependencies [7581329]
- Updated dependencies [9b07a4e]
- Updated dependencies [dbbe0bf]
- Updated dependencies [4823864]
- Updated dependencies [dbbe0bf]
- Updated dependencies [b1826b0]
- Updated dependencies [3606b86]
- Updated dependencies [834ef64]
- Updated dependencies [7e668b2]
- Updated dependencies [e57d8bb]
- Updated dependencies [2b3cb1b]
- Updated dependencies [06ceeb7]
- Updated dependencies [f49e091]
- Updated dependencies [fd3d5c0]
  - @stone-js/auth@0.8.21
  - @stone-js/authz@0.8.21
  - @stone-js/core@0.8.21
  - @stone-js/http-core@0.8.21
  - @stone-js/config@0.8.21
  - @stone-js/router@0.8.21
  - @stone-js/openapi@0.8.21

## 0.8.20

### Patch Changes

- 4cbaf6e: fix(mcp): a tool call is made by the caller who made the request

  A tool call reaches its route through `router.dispatch()` on a new event. That event carried the caller's headers and cookies, but not what the kernel had already established about them: who they are (`auth`), what they may do (`ability`), their locale and translator. The kernel's middleware does not run a second time on it, so the route saw nobody.

  The effect depended on how the route is protected:

  - A route that requires an authenticated caller (`auth: true`) or an ability (`authz`) refused a valid caller with "Authentication required.".
  - A policy that decides by the caller's identity, for example one that refuses a suspended account whose token is still valid, had no identity to refuse. Over HTTP the route answered 403; through the MCP endpoint it was served.

  The new event now carries the metadata and the user resolver of the request it stands for. A caller who is refused over HTTP is refused through MCP, and a valid caller is served.

  An application that exposes tools through `@stone-js/mcp` and protects routes with `@stone-js/auth` or `@stone-js/authz` should update.

  The new test boots a real application (the kernel, the router, `@stone-js/auth`, `@stone-js/authz` and the MCP module), signs two real tokens, and compares what the same route answers over HTTP and through the agent endpoint. To run it, this package now has `@stone-js/auth`, `@stone-js/authz` and `@stone-js/testing` as development dependencies.

  - @stone-js/openapi@0.8.20
  - @stone-js/http-core@0.8.20
  - @stone-js/core@0.8.20
  - @stone-js/config@0.8.20

## 0.8.19

### Patch Changes

- 6b76c36: fix(mcp): read the option the ecosystem publishes, and derive the answer's shape

  **Two packages of the same version disagreed on a name.** `@stone-js/mcp` derived a tool's description from `route.getOption('openapi')`, while `@stone-js/openapi` publishes its contract under `contract` (its own `CONTRACT_OPTION`), renamed so a specification's name would not sit in the router's vocabulary. An application declaring `contract:` on two hundred routes therefore had every one of its tools exposed **without a description**, silently, because nothing here was looking at the right key. Reported by a pilot reading the code. Two tests encoded the old name, which is how it survived.

  **And the answer's shape is derived now, not only stated.** `outputSchema` used to come from `mcp.outputSchema` or nothing at all. It now falls back to the resource the route publishes, through `@Returns` or the route's own `resource`, read and converted by `@stone-js/openapi`: the same package that builds the document a human reads, so a tool and a contract describing the same answer cannot describe it differently. A resource named rather than pointed at is resolved through `stone.resources.registry`, the registry the runtime projects through, so a tool describes the shape a caller actually gets.

  Three limits, on purpose:

  - **Only an object schema is published.** MCP carries structured output as an object, and a resource answering a bare array is a real thing; wrapping it would invent a shape the application never declared. That route gets no `outputSchema`, which stays the honest answer.
  - **The declaration still wins.** `mcp.outputSchema` overrides the derivation, as it does for every other field.
  - **`@stone-js/openapi` remains optional.** Without it the derivation does not happen, a debug line says so, and the tool works.

- Updated dependencies [6b76c36]
- Updated dependencies [cb52a51]
- Updated dependencies [865579c]
  - @stone-js/core@0.8.19
  - @stone-js/http-core@0.8.19
  - @stone-js/openapi@0.8.19
  - @stone-js/config@0.8.19

## 0.8.18

### Patch Changes

- Updated dependencies [9ba6f7b]
  - @stone-js/http-core@0.8.18
  - @stone-js/core@0.8.18
  - @stone-js/config@0.8.18
  - @stone-js/openapi@0.8.18

## 0.8.17

### Patch Changes

- 07b3cc9: fix: the security audit follows the lockfiles, and a few smells go with it

  A vulnerable transitive `uuid` sat in the monorepo starter, seen by Dependabot and by nothing else. Two separate holes let it, and both are measured rather than assumed.

  **The audit only looked at the root.** A starter with its own lockfile resolves independently: the root's `pnpm.overrides` never reached it, so the `uuid@<11.1.1` pin that protects every other package did nothing there. The audit now follows the **lockfiles** rather than the workspace, through `scripts/audit-lockfiles.mjs`, and CI runs the same script as `pnpm run audit:ci` so the two cannot drift. Verified by pointing it at the vulnerable lockfile: it fails and names the path, `apps__mobile>expo>@expo/config-plugins>xcode>uuid`.

  **The threshold was above the advisory.** `pnpm audit` classifies this one `moderate`, so a gate at `high` would never have stopped it, wherever it ran. Measured before changing it: the repository is clean at `low`, so `moderate` costs nothing today and catches the class that got through.

  Nothing local ran the audit either, so there is now a `pre-push` hook for it alone, seconds against the registry, and a `pnpm run verify` that bundles the whole pre-push gauntlet for when you want all of it.

  Also, twelve reported smells, each a real one. Four object literals used as default parameters, rebuilt on every call and now named values. `String(value)` on an `unknown` in two places, where an object would have landed as `[object Object]` in a message somebody reads or in a URL that matches no route: both now leave the placeholder, visibly unfinished. A nested template literal, a nested ternary, two verbose character classes, and an import that existed only to be re-exported.

- 77ac39f: feat: your routes as tools an AI agent can call

  `@stone-js/mcp` exposes an application's existing routes over the Model Context Protocol. **A tool is a route that said so:**

  ```ts
  @Post('/notes', { mcp: 'create-note' })
  create (event: IncomingHttpEvent) { }
  ```

  Nothing is registered twice and nothing is described twice. `tools/list` is derived from the router, and a `tools/call` is dispatched **back into the router**, so the rate limit, the authentication, the authorization and the validation that guard the route are the ones that guard the tool. That is the whole permission model, and it is deliberately not a model: a module that called the handler directly would turn every annotated route into a way around its own guard, and nothing would report it. The caller's headers travel with the call, so the bearer an agent was given is the bearer the route authenticates. An agent acts for someone, and that someone is the principal.

  **It is one POST route.** No socket, no event stream, no session: the client posts JSON-RPC, the server answers JSON, the connection closes. A stream is only needed for what a server sends unprompted, and an API exposing its own routes sends none of it. So this runs unchanged on a long-lived Node server, on a Lambda, or at the edge.

  Everything a tool needs is derived from what the application already declared, and every source is optional. The name falls back to the route's name, the description to its `openapi` summary, the input schema to its validation schema converted through `@stone-js/openapi` (an optional peer), and failing that to the route's own path parameters. An application with the full stack writes almost nothing; one with none of it still gets working tools. A tool with no description is exposed **and logged**, because an agent reading a bare name will guess, and it guesses worst on the routes that write; `stone.mcp.requireDescription` leaves those out instead.

  Declared on the route, or on the handler with `@Tool`, the same shape as `@Validate` and `@Returns`. Activated by `@Mcp()` or by `mcpBlueprint`, never a third helper. The endpoint is a route, so it is protected like one, through `stone.mcp.route`.

- Updated dependencies [07b3cc9]
  - @stone-js/core@0.8.17
  - @stone-js/http-core@0.8.17
  - @stone-js/openapi@0.8.17
  - @stone-js/config@0.8.17

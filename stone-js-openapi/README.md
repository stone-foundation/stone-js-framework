# Stone.js · OpenAPI

[![npm license](https://img.shields.io/npm/l/@stone-js/openapi)](https://opensource.org/licenses/MIT)
[![npm version](https://img.shields.io/npm/v/@stone-js/openapi)](https://www.npmjs.com/package/@stone-js/openapi)
[![npm downloads](https://img.shields.io/npm/dm/@stone-js/openapi)](https://www.npmjs.com/package/@stone-js/openapi)
![Maintenance](https://img.shields.io/maintenance/yes/2026)
[![CI](https://github.com/stone-foundation/stone-js-framework/actions/workflows/ci.yml/badge.svg)](https://github.com/stone-foundation/stone-js-framework/actions/workflows/ci.yml)
[![Release](https://github.com/stone-foundation/stone-js-framework/actions/workflows/release.yml/badge.svg)](https://github.com/stone-foundation/stone-js-framework/actions/workflows/release.yml)
[![Quality Gate Status](https://sonarcloud.io/api/project_badges/measure?project=stone-foundation_stone-js-framework&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=stone-foundation_stone-js-framework)
[![Coverage](https://sonarcloud.io/api/project_badges/measure?project=stone-foundation_stone-js-framework&metric=coverage)](https://sonarcloud.io/summary/new_code?id=stone-foundation_stone-js-framework)
[![Security Policy](https://img.shields.io/badge/Security-Policy-blue.svg)](https://github.com/stone-foundation/stone-js-framework/blob/main/SECURITY.md)
[![CodeQL](https://github.com/stone-foundation/stone-js-framework/actions/workflows/github-code-scanning/codeql/badge.svg)](https://github.com/stone-foundation/stone-js-framework/security/code-scanning)
[![Dependabot Status](https://img.shields.io/badge/Dependabot-enabled-brightgreen.svg)](https://github.com/stone-foundation/stone-js-framework/network/updates)
[![Conventional Commits](https://img.shields.io/badge/Conventional%20Commits-1.0.0-yellow.svg)](https://conventionalcommits.org)

> Framework-agnostic OpenAPI 3.0 for Stone.js. Derive a public contract from your Zod schemas and routes, serve it (JSON + Swagger UI), and generate typed frontend clients from it.

Part of **[Stone.js](https://stonejs.dev)**, the reference implementation of the
[Continuum Architecture](https://evens-stone.github.io/continuum-manifesto/manifesto): write your
domain once, and the context (runtime, protocol, caller) applies to it at run time.

## Install

```bash
npm i @stone-js/openapi
```

## Usage

```ts
import { OpenApiGenerator, swaggerUiHtml } from '@stone-js/openapi'
import { NewTask } from './schemas'   // your Zod / Standard Schema

export const spec = OpenApiGenerator
  .create({ title: 'Tasks API', version: '1.0.0' })
  .addServer('http://localhost:8080')
  .addSchema('NewTask', NewTask)      // schema -> JSON Schema, automatically
  .addPath('post', '/tasks', { request: { body: NewTask }, responses: { 201: { description: 'Created' } } })
  .build()

// Serve spec as JSON from one route, and swaggerUiHtml('/openapi.json') as HTML from another.
```

## Serving the contract

One line and the contract serves itself, at `/openapi.json` with an explorer at `/docs`. Enable it
the way every Stone.js module is enabled, with its decorator or with its blueprint:

```ts
import { OpenApi } from '@stone-js/openapi'
import { StoneApp } from '@stone-js/core'

@OpenApi({ info: { title: 'Tasks', version: '1.0.0' } })
@StoneApp({ name: 'my-app' })
export class Application {}
```

```ts
import { defineStoneApp } from '@stone-js/core'
import { openApiBlueprint } from '@stone-js/openapi'

export const Application = defineStoneApp(handler, { name: 'my-app' }, [openApiBlueprint])
```

Configure it afterwards from a `@Configuration` class or `defineConfig`, under `stone.openapi`:

```ts
export const AppConfig = defineConfig((blueprint) => blueprint.set('stone.openapi', {
  info: { title: 'Tasks', version: '1.0.0' },
  routes: [
    { path: '/tasks', method: 'get', openapi: { summary: 'List tasks' } }
  ]
}))
```

Everything under `stone.openapi` is optional:

| Key | Default | What it does |
|---|---|---|
| `info` | `{ title: 'API', version: '1.0.0' }` | Document metadata |
| `route` | `{ json: '/openapi.json', docs: '/docs' }` | Where the contract is served, and who may read it. A string is the path of the document; an object names the two routes, each a path, `false` to leave it out (`docs: false` serves the JSON only), or an object with its `path` and any route option (`auth`, `authz`, `rateLimit`, `middleware`) |
| `routes` | `[]` | Routes to describe |
| `document` | none | A pre-built document, when your app assembles its own |
| `servers` | the origin that answered | Server URLs to advertise |
| `swaggerUi` | `{}` | Explorer rendering options: `title`, `version`, `specUrl` |

**The explorer loads one exact release of `swagger-ui-dist` from unpkg, with its integrity digest**
(`integrity` and `crossorigin` on the script and the stylesheet), so the browser refuses a file that is not
that release. A `swaggerUi.version` of your own is loaded without a digest, since a digest belongs to one
release's files.

**The document and the explorer are served to anyone who can reach the application by default**, and they describe
every route of the API: the specification of an API is what its clients are written from. The document is rebuilt
from the routing table on each request, and nothing is kept between two of them.

**To protect them, protect their routes, like any other.** Each of the two routes of `stone.openapi.route` takes,
next to its `path`, whatever a route definition takes, and this module has no permission option of its own:

```ts
blueprint.set('stone.openapi.route', {
  json: { path: '/contract.json', auth: true },  // a signed-in caller reads the document
  docs: false                                     // and the explorer is not served
})
```

A route guard such as `auth: true` needs the module that enforces it: an application that declares one with
nothing enabled to enforce it does not start, instead of serving the contract to anybody. For a guard of your own,
give the route a `middleware` that answers `401` or `403`.

**The advertised server URL is the origin that answered**, port included, not a value frozen at build
time: the same artefact runs behind a local port, a load balancer and an API Gateway stage, and a
hardcoded URL is wrong for at least two of them. Declare `servers` to override that.

## What the document contains, and what it does not

The document is **OpenAPI 3.0.3**. A schema written for a later JSON Schema draft is said the 3.0 way
(`nullable: true` for a `null` in a type list, `example` for `examples`, a one-value `enum` for `const`,
boolean `exclusiveMinimum` and `exclusiveMaximum`), so the document is one a 3.0 tool accepts.

It is derived from the routing table, and it contains:

- one operation per route: its method, its path with `{param}` segments, and the path parameters the
  template declares. A route with an optional segment (`/:lang?/about`) is documented on both paths.
- the `operationId` from the route name. It is unique: when two operations carry one name (a
  definition answering two methods, an optional segment), the first keeps it and a later one takes its
  method as a suffix (`tasks.list.head`).
- the request, from the route's `validation` (or `@Validate()`): body, query and headers.
- the response, from the route's `resource` (or `@Returns()`): the schema the resource publishes,
  under the status the route answers with. A `GET` is documented as an **array** of it when the router
  also serves one item below it (`/tasks` next to `/tasks/:id`), because that is how a resource answers
  a list. A list the router gives no sign of is stated with `collection: true` on the response, and a
  path that is one thing, `/me`, stays one thing.
- `security`, from `auth` or `authz`, with the scheme **defined** under `components.securitySchemes`
  (an `http` `bearer` scheme, named `bearerAuth` or whatever `securityScheme` says).
- `servers`: the origin that answered, with the port the caller used.

It does not contain:

- the module's own routes, `/openapi.json` and `/docs`. They are how the document is served, not part of
  what it describes. To document one anyway, describe it under `stone.openapi.routes`.
- the `HEAD` the router adds to every `GET`. A `HEAD` your application declared is documented.
- a route that declares `contract: false`.
- error responses, unless you state them under `contract`.
- a response whose resource could not be read, or a payload whose schema could not be described. They are
  reported on the console (or on standard error from the command) rather than dropped silently.
- a schema from a validation library that has no JSON Schema conversion available to this module, Valibot
  for one. It is published as a placeholder, `{ description, 'x-stone-unconverted': 'valibot' }`: a valid
  schema that says it was not described, which is not the same as "accepts anything". A library that
  answers Standard JSON Schema (`~standard.jsonSchema`) is converted through it.
- a security scheme other than bearer. A requirement you wrote by hand naming a scheme nothing defines
  is reported.
- the status a route answers with when it declares no `resource`: such a route is documented as a plain
  `200 OK`. State the status under `contract.responses`.

## Documentation

Full documentation: **[stonejs.dev/docs/extensions/openapi](https://stonejs.dev/docs/extensions/openapi)**.

## License

[MIT](https://opensource.org/licenses/MIT) © Evens Pierre ("Mr. Stone") and the Stone.js contributors.

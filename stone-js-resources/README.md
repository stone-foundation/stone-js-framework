# Stone.js · Resources

[![npm license](https://img.shields.io/npm/l/@stone-js/resources)](https://opensource.org/licenses/MIT)
[![npm version](https://img.shields.io/npm/v/@stone-js/resources)](https://www.npmjs.com/package/@stone-js/resources)
[![npm downloads](https://img.shields.io/npm/dm/@stone-js/resources)](https://www.npmjs.com/package/@stone-js/resources)
![Maintenance](https://img.shields.io/maintenance/yes/2026)
[![CI](https://github.com/stone-foundation/stone-js-framework/actions/workflows/ci.yml/badge.svg)](https://github.com/stone-foundation/stone-js-framework/actions/workflows/ci.yml)
[![Release](https://github.com/stone-foundation/stone-js-framework/actions/workflows/release.yml/badge.svg)](https://github.com/stone-foundation/stone-js-framework/actions/workflows/release.yml)
[![Quality Gate Status](https://sonarcloud.io/api/project_badges/measure?project=stone-foundation_stone-js-framework&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=stone-foundation_stone-js-framework)
[![Coverage](https://sonarcloud.io/api/project_badges/measure?project=stone-foundation_stone-js-framework&metric=coverage)](https://sonarcloud.io/summary/new_code?id=stone-foundation_stone-js-framework)
[![Security Policy](https://img.shields.io/badge/Security-Policy-blue.svg)](https://github.com/stone-foundation/stone-js-framework/blob/main/SECURITY.md)
[![CodeQL](https://github.com/stone-foundation/stone-js-framework/actions/workflows/github-code-scanning/codeql/badge.svg)](https://github.com/stone-foundation/stone-js-framework/security/code-scanning)
[![Dependabot Status](https://img.shields.io/badge/Dependabot-enabled-brightgreen.svg)](https://github.com/stone-foundation/stone-js-framework/network/updates)
[![Conventional Commits](https://img.shields.io/badge/Conventional%20Commits-1.0.0-yellow.svg)](https://conventionalcommits.org)

> Framework-agnostic API resources for Stone.js. Shape what your domain exposes — sparse fieldsets, conditional fields, includes and envelopes — decoupled from controllers, the same on backend and frontend.

Part of **[Stone.js](https://stonejs.dev)**, the reference implementation of the
[Continuum Architecture](https://evens-stone.github.io/continuum-manifesto/manifesto): write your
domain once, and the context (runtime, protocol, caller) applies to it at run time.

## Install

```bash
npm i @stone-js/resources
```

## Usage

Enable it with `@Resources()` or `resourcesBlueprint`. An application that declares `resource` on a route, or
`@Returns` on a handler, without enabling the module does not start: it fails at startup, naming the route,
instead of returning the whole model.

A resource is a schema: what the schema describes leaves, and nothing else does. The schema is the one your application
already validates with (Zod here; any Standard Schema, or anything with `safeParse`, `parse` or `validate`, works).

```ts
import { z } from 'zod'
import { defineResource } from '@stone-js/resources'

// Shape what your domain exposes. A field the model gains later, a password hash or an internal flag, is not
// described here, so it cannot leak by being forgotten.
export const TaskResource = defineResource({
  schema: z.object({
    id: z.number(),
    title: z.string(),
    createdAt: z.string()
  })
})
```

Project a model, a collection, or a `{ data, meta }` envelope with it. A caller narrows the output to a sparse
fieldset with `fields`:

```ts
await TaskResource.item(task)                              // { id, title, createdAt }
await TaskResource.item(task, { fields: ['id', 'title'] }) // { id, title }
await TaskResource.collection(tasks)
await TaskResource.response(tasks, {}, { total: tasks.length })
```

## Resources by name

A route can name a resource instead of importing it. Register the resources once, under
`stone.resources.registry`, then name one on the route.

```ts
import { z } from 'zod'
import { defineConfig } from '@stone-js/core'
import { defineResource } from '@stone-js/resources'

const user = defineResource({ schema: z.object({ id: z.number(), name: z.string() }) })

export const Registry = defineConfig((blueprint) => {
  blueprint.set('stone.resources.registry', { user })
})
```

```ts
// On a route definition:
{ path: '/users/:id', method: 'GET', resource: 'user' }

// Or on a handler method:
@Get('/users/:id')
@Returns('user')
show (event) { /* ... */ }
```

A class declared with `@ApiResource('user')` registers itself under that name.

A name that nobody registered stops the application **at startup**, with a message that names the
route, the name it asks for and the names that exist, instead of answering 500 to the first request.
The check runs once the whole configuration has been applied (`afterConfigure` included). It is
left to the first request when the application declares live configurations
(`@Configuration({ live: true })`), because those may register names per event.

## Documentation

Full documentation: **[stonejs.dev/docs/extensions/resources](https://stonejs.dev/docs/extensions/resources)**.

## License

[MIT](https://opensource.org/licenses/MIT) © Evens Pierre ("Mr. Stone") and the Stone.js contributors.

# Stone.js · Validation

[![npm license](https://img.shields.io/npm/l/@stone-js/validation)](https://opensource.org/licenses/MIT)
[![npm version](https://img.shields.io/npm/v/@stone-js/validation)](https://www.npmjs.com/package/@stone-js/validation)
[![npm downloads](https://img.shields.io/npm/dm/@stone-js/validation)](https://www.npmjs.com/package/@stone-js/validation)
![Maintenance](https://img.shields.io/maintenance/yes/2026)
[![CI](https://github.com/stone-foundation/stone-js-framework/actions/workflows/ci.yml/badge.svg)](https://github.com/stone-foundation/stone-js-framework/actions/workflows/ci.yml)
[![Release](https://github.com/stone-foundation/stone-js-framework/actions/workflows/release.yml/badge.svg)](https://github.com/stone-foundation/stone-js-framework/actions/workflows/release.yml)
[![Quality Gate Status](https://sonarcloud.io/api/project_badges/measure?project=stone-foundation_stone-js-framework&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=stone-foundation_stone-js-framework)
[![Coverage](https://sonarcloud.io/api/project_badges/measure?project=stone-foundation_stone-js-framework&metric=coverage)](https://sonarcloud.io/summary/new_code?id=stone-foundation_stone-js-framework)
[![Security Policy](https://img.shields.io/badge/Security-Policy-blue.svg)](https://github.com/stone-foundation/stone-js-framework/blob/main/SECURITY.md)
[![CodeQL](https://github.com/stone-foundation/stone-js-framework/actions/workflows/github-code-scanning/codeql/badge.svg)](https://github.com/stone-foundation/stone-js-framework/security/code-scanning)
[![Dependabot Status](https://img.shields.io/badge/Dependabot-enabled-brightgreen.svg)](https://github.com/stone-foundation/stone-js-framework/network/updates)
[![Conventional Commits](https://img.shields.io/badge/Conventional%20Commits-1.0.0-yellow.svg)](https://conventionalcommits.org)

> Framework-agnostic input validation for Stone.js. Define a schema once (Zod, Valibot, ArkType — anything Standard Schema) and validate it identically on the backend and the frontend.

Part of **[Stone.js](https://stonejs.dev)**, the reference implementation of the
[Continuum Architecture](https://evens-stone.github.io/continuum-manifesto/manifesto): write your
domain once, and the context (runtime, protocol, caller) applies to it at run time.

## Install

```bash
npm i @stone-js/validation
```

## Enabling it

Like every Stone.js module, it is enabled in one of two ways, and configured afterwards under
`stone.validation`. It registers the validation provider, so the validator is injectable and the route decorators resolve.

```ts
import { Validation } from '@stone-js/validation'
import { StoneApp } from '@stone-js/core'

@Validation()
@StoneApp({ name: 'my-app' })
export class Application {}
```

```ts
import { defineStoneApp } from '@stone-js/core'
import { validationBlueprint } from '@stone-js/validation'

export const Application = defineStoneApp({ name: 'my-app' }, [validationBlueprint])
```

Configure it from a `@Configuration` class or `defineConfig`:

```ts
export const AppConfig = defineConfig((blueprint) => blueprint.set('stone.validation', { /* ... */ }))
```

Enabling it is what makes `validation` on a route, and `@Validate` on a handler, run. An application that declares
either without enabling this module does not start: it fails at startup, naming the route, instead of serving the
route with an input nobody checked.

## Usage

```ts
import { z } from 'zod'
import { EventHandler, Post } from '@stone-js/router'

export const NewTask = z.object({ title: z.string().min(1).max(120) })

@EventHandler('/tasks')
export class TaskController {
  // A malformed body is refused with a `ValidationError` before the handler runs. Same schema validates the form.
  @Post('/', { validation: NewTask })
  create (event) { return event.getMetadataValue('validatedBody') }
}
```

The handler reads what the schema produced (it coerces and strips) with `getMetadataValue`. Do not read it with
`event.get('validatedBody')`: `get` looks a field up in the request first, and a client can send one called that.
A request that carries a field named like a validated value is refused with a `ValidationError` that names it.

### What a failed validation answers

`ValidationError` carries `statusCode = 422`, the way `AuthorizationError` carries `403`. An HTTP
application therefore answers `422 Unprocessable Entity` with no error handler of its own. The default
body is the error message and its code, `{ "error": "The given data failed validation.", "code": "VALIDATION_FAILED" }`;
the field errors are on `error.issues` and `error.toIssuesRecord()`.
To change the format (for instance a problem+json body that lists the fields), register an error
handler for `ValidationError`: a handler of the application always wins over the default.

## Rule sets by name

A route can name a rule set instead of importing its schemas. Register the rule sets once, under
`stone.validation.schemas`, then name one on the route.

```ts
import { z } from 'zod'
import { defineConfig } from '@stone-js/core'

export const Rules = defineConfig((blueprint) => {
  blueprint.set('stone.validation.schemas', {
    createOrder: { body: z.object({ title: z.string().min(1) }) }
  })
})
```

```ts
// On a route definition:
{ path: '/orders', method: 'POST', validation: 'createOrder' }

// Or on a handler method:
@Post('/orders')
@Validate('createOrder')
create (event) { /* ... */ }
```

A class declared with `@ValidationSchema('createOrder')` registers itself under that name.

A name that nobody registered stops the application **at startup**, with a message that names the
route, the name it asks for and the names that exist, instead of answering 500 to the first request.
The check runs once the whole configuration has been applied (`afterConfigure` included). It is
left to the first request when the application declares live configurations
(`@Configuration({ live: true })`), because those may register names per event.

## Documentation

Full documentation: **[stonejs.dev/docs/extensions/validation](https://stonejs.dev/docs/extensions/validation)**.

## License

[MIT](https://opensource.org/licenses/MIT) © Evens Pierre ("Mr. Stone") and the Stone.js contributors.

# Stone.js · Authorization

[![npm license](https://img.shields.io/npm/l/@stone-js/authz)](https://opensource.org/licenses/MIT)
[![npm version](https://img.shields.io/npm/v/@stone-js/authz)](https://www.npmjs.com/package/@stone-js/authz)
[![npm downloads](https://img.shields.io/npm/dm/@stone-js/authz)](https://www.npmjs.com/package/@stone-js/authz)
![Maintenance](https://img.shields.io/maintenance/yes/2026)
[![CI](https://github.com/stone-foundation/stone-js-framework/actions/workflows/ci.yml/badge.svg)](https://github.com/stone-foundation/stone-js-framework/actions/workflows/ci.yml)
[![Release](https://github.com/stone-foundation/stone-js-framework/actions/workflows/release.yml/badge.svg)](https://github.com/stone-foundation/stone-js-framework/actions/workflows/release.yml)
[![Quality Gate Status](https://sonarcloud.io/api/project_badges/measure?project=stone-foundation_stone-js-framework&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=stone-foundation_stone-js-framework)
[![Coverage](https://sonarcloud.io/api/project_badges/measure?project=stone-foundation_stone-js-framework&metric=coverage)](https://sonarcloud.io/summary/new_code?id=stone-foundation_stone-js-framework)
[![Security Policy](https://img.shields.io/badge/Security-Policy-blue.svg)](https://github.com/stone-foundation/stone-js-framework/blob/main/SECURITY.md)
[![CodeQL](https://github.com/stone-foundation/stone-js-framework/actions/workflows/github-code-scanning/codeql/badge.svg)](https://github.com/stone-foundation/stone-js-framework/security/code-scanning)
[![Dependabot Status](https://img.shields.io/badge/Dependabot-enabled-brightgreen.svg)](https://github.com/stone-foundation/stone-js-framework/network/updates)
[![Conventional Commits](https://img.shields.io/badge/Conventional%20Commits-1.0.0-yellow.svg)](https://conventionalcommits.org)

> Framework-agnostic, isomorphic authorization for Stone.js built on CASL. RBAC + ABAC with the same rules on the backend and the frontend — define abilities once, guard routes and shape the UI.

Part of **[Stone.js](https://stonejs.dev)**, the reference implementation of the
[Continuum Architecture](https://evens-stone.github.io/continuum-manifesto/manifesto): write your
domain once, and the context (runtime, protocol, caller) applies to it at run time.

## Install

```bash
npm i @stone-js/authz
```

## Enabling it

Like every Stone.js module, it is enabled in one of two ways, and configured afterwards under
`stone.authz`. It registers the authorization provider and the kernel middleware that builds the caller's abilities.
The abilities are built after `@stone-js/auth` has authenticated the request, whichever of the two modules you enable first.

```ts
import { Authz } from '@stone-js/authz'
import { StoneApp } from '@stone-js/core'

@Authz()
@StoneApp({ name: 'my-app' })
export class Application {}
```

```ts
import { defineStoneApp } from '@stone-js/core'
import { authzBlueprint } from '@stone-js/authz'

export const Application = defineStoneApp({ name: 'my-app' }, [authzBlueprint])
```

Configure it from a `@Configuration` class or `defineConfig`:

```ts
export const AppConfig = defineConfig((blueprint) => blueprint.set('stone.authz', { /* ... */ }))
```

Enabling it is what makes `authz` on a route, and `@Can` on a handler, hold. An application that declares either
without enabling this module does not start: it fails at startup, naming the route, instead of serving it to
everyone.

## Usage

```ts
import { authorize } from '@stone-js/authz'
import { EventHandler, Patch } from '@stone-js/router'

@EventHandler('/posts')
export class PostController {
  // CASL-backed guard: 403 unless the principal may 'update' this 'Post'.
  @Patch('/:id', { middleware: [authorize('update', 'Post')] })
  update (event) { /* ... */ }
}

// The same ability rules run on the backend and in the frontend (isomorphic).
```

The ability of a caller is built by the `AbilityResolver` you set under `stone.authz.resolveAbility`: a function of
your own user that returns an `AppAbility`.

```ts
import { Authz, defineAbility } from '@stone-js/authz'
import { StoneApp } from '@stone-js/core'

interface User { id: string, role: string }

export const abilityFor = (user?: User) => defineAbility((can) => {
  can('read', 'Post')
  can('update', 'Post', { authorId: user?.id })
})

@Authz({ resolveAbility: abilityFor })
@StoneApp({ name: 'my-app' })
export class Application {}
```

## Documentation

Full documentation: **[stonejs.dev/docs/extensions/authorization](https://stonejs.dev/docs/extensions/authorization)**.

## License

[MIT](https://opensource.org/licenses/MIT) © Evens Pierre ("Mr. Stone") and the Stone.js contributors.

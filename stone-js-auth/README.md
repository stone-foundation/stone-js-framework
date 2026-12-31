# Stone.js · Auth

[![npm license](https://img.shields.io/npm/l/@stone-js/auth)](https://opensource.org/licenses/MIT)
[![npm version](https://img.shields.io/npm/v/@stone-js/auth)](https://www.npmjs.com/package/@stone-js/auth)
[![npm downloads](https://img.shields.io/npm/dm/@stone-js/auth)](https://www.npmjs.com/package/@stone-js/auth)
![Maintenance](https://img.shields.io/maintenance/yes/2026)
[![CI](https://github.com/stone-foundation/stone-js-framework/actions/workflows/ci.yml/badge.svg)](https://github.com/stone-foundation/stone-js-framework/actions/workflows/ci.yml)
[![Release](https://github.com/stone-foundation/stone-js-framework/actions/workflows/release.yml/badge.svg)](https://github.com/stone-foundation/stone-js-framework/actions/workflows/release.yml)
[![Quality Gate Status](https://sonarcloud.io/api/project_badges/measure?project=stone-foundation_stone-js-framework&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=stone-foundation_stone-js-framework)
[![Coverage](https://sonarcloud.io/api/project_badges/measure?project=stone-foundation_stone-js-framework&metric=coverage)](https://sonarcloud.io/summary/new_code?id=stone-foundation_stone-js-framework)
[![Security Policy](https://img.shields.io/badge/Security-Policy-blue.svg)](https://github.com/stone-foundation/stone-js-framework/blob/main/SECURITY.md)
[![CodeQL](https://github.com/stone-foundation/stone-js-framework/actions/workflows/github-code-scanning/codeql/badge.svg)](https://github.com/stone-foundation/stone-js-framework/security/code-scanning)
[![Dependabot Status](https://img.shields.io/badge/Dependabot-enabled-brightgreen.svg)](https://github.com/stone-foundation/stone-js-framework/network/updates)
[![Conventional Commits](https://img.shields.io/badge/Conventional%20Commits-1.0.0-yellow.svg)](https://conventionalcommits.org)

> Framework-agnostic, edge-native authentication for Stone.js. Stateless JWT/OAuth (access, id, refresh) built on jose — sign and verify tokens on Node, browser, Deno, Bun and the edge, with remote JWKS and scopes.

Part of **[Stone.js](https://stonejs.dev)**, the reference implementation of the
[Continuum Architecture](https://evens-stone.github.io/continuum-manifesto/manifesto): write your
domain once, and the context (runtime, protocol, caller) applies to it at run time.

## Install

```bash
npm i @stone-js/auth
```

## Enabling it

Like every Stone.js module, it is enabled in one of two ways, and configured afterwards under
`stone.auth`. It registers the authentication provider and the kernel middleware that verifies every request.

```ts
import { Auth } from '@stone-js/auth'
import { StoneApp } from '@stone-js/core'

@Auth({ secret: getString('JWT_SECRET'), issuer: 'https://issuer.example', audience: 'my-api' })
@StoneApp({ name: 'my-app' })
export class Application {}
```

```ts
import { defineStoneApp } from '@stone-js/core'
import { authBlueprint } from '@stone-js/auth'

export const Application = defineStoneApp({ name: 'my-app' }, [authBlueprint])
```

Configure it from a `@Configuration` class or `defineConfig`:

```ts
export const AppConfig = defineConfig((blueprint) => blueprint.set('stone.auth', { /* ... */ }))
```

Enabling it is what makes `auth` on a route, and `@Protect` on a handler, hold. An application that declares
either without enabling this module does not start: it fails at startup, naming the route, instead of serving it
to everyone. The same goes for `@Protect` on the one handler of an application that has no router: nothing
dispatches to it by route, so enable the router with `@Routing()` or `routerBlueprint`.

A route that declares `auth` over a handler that declares `@Protect` is asked both: the scopes add up and the
strictest guard wins, as for a group and the routes inside it.

## Usage

```ts
import { requireAuth, requireScopes } from '@stone-js/auth'
import { EventHandler, Get, Post } from '@stone-js/router'

@EventHandler('/tasks')
export class TaskController {
  @Get('/', { middleware: [requireAuth()] })                   // 401 when anonymous
  list () { /* ... */ }

  @Post('/', { middleware: [requireScopes('tasks:write')] })   // 403 without the scope
  create (event) { /* ... */ }
}

// Enabled with @Auth() (or authBlueprint) on the application; the signing strategy is
// configured from a @Configuration: blueprint.set('stone.auth.secret', getString('JWT_SECRET'))
```

### A group holds for every route inside it

`auth` on a group applies to each of its routes, and a route can only add to it. The scopes the route
names are required **on top of** the group's, and `auth: true` on a route inside a group that
requires `admin` still requires `admin`:

```ts
defineRoutes([
  {
    path: '/admin',
    auth: 'admin',                                   // every route below needs the `admin` scope
    children: [
      { path: '/users', method: 'GET', handler, auth: true },       // signed in AND admin
      { path: '/reports', method: 'GET', handler, auth: 'reports' } // admin AND reports
    ]
  }
])
```

The same holds for a controller: `@Controller('/admin', { auth: 'admin' })` and `@Get('/users', { auth: true })`.

An anonymous caller is answered `401` with a `WWW-Authenticate: Bearer` header, the scheme this module
reads credentials with; a caller who is signed in but lacks a scope is answered `403`.

An event that is not an HTTP request (a command, a queued job) carries no `Authorization` header, so it
is not authenticated and goes through: this module protects what it can read.

### Mapping the token to your own user

The verified claims describe the token, not your application's principal. `resolveUser` turns one
into the other, and it may be **asynchronous**: resolving a principal usually hits a store, and
that first lookup is often where the account gets provisioned.

```ts
blueprint.set('stone.auth.resolveUser', async (claims, event) => {
  // The request the token arrived on is the second argument: what a first account needs and a
  // token does not carry (the channel, the address, the language) is read from it.
  return await users.findOrCreateBySubject(claims.sub, { language: event.getHeader('accept-language') })
})
```

The resolved value is what `event.getUser()` returns for the rest of the request. A resolver that
only needs the claims can take just the first argument, a synchronous resolver works exactly the
same way, and omitting the option entirely uses the raw claims.

## Documentation

Full documentation: **[stonejs.dev/docs/extensions/auth](https://stonejs.dev/docs/extensions/auth)**.

## License

[MIT](https://opensource.org/licenses/MIT) © Evens Pierre ("Mr. Stone") and the Stone.js contributors.

# Stone.js - Router

[![npm license](https://img.shields.io/npm/l/@stone-js/router)](https://opensource.org/licenses/MIT)
[![npm version](https://img.shields.io/npm/v/@stone-js/router)](https://www.npmjs.com/package/@stone-js/router)
[![npm downloads](https://img.shields.io/npm/dm/@stone-js/router)](https://www.npmjs.com/package/@stone-js/router)
![Maintenance](https://img.shields.io/maintenance/yes/2026)
[![CI](https://github.com/stone-foundation/stone-js-framework/actions/workflows/ci.yml/badge.svg)](https://github.com/stone-foundation/stone-js-framework/actions/workflows/ci.yml)
[![Release](https://github.com/stone-foundation/stone-js-framework/actions/workflows/release.yml/badge.svg)](https://github.com/stone-foundation/stone-js-framework/actions/workflows/release.yml)
[![Quality Gate Status](https://sonarcloud.io/api/project_badges/measure?project=stone-foundation_stone-js-framework&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=stone-foundation_stone-js-framework)
[![Coverage](https://sonarcloud.io/api/project_badges/measure?project=stone-foundation_stone-js-framework&metric=coverage)](https://sonarcloud.io/summary/new_code?id=stone-foundation_stone-js-framework)
[![Security Policy](https://img.shields.io/badge/Security-Policy-blue.svg)](https://github.com/stone-foundation/stone-js-framework/blob/main/SECURITY.md)
[![CodeQL](https://github.com/stone-foundation/stone-js-framework/actions/workflows/github-code-scanning/codeql/badge.svg)](https://github.com/stone-foundation/stone-js-framework/security/code-scanning)
[![Dependabot Status](https://img.shields.io/badge/Dependabot-enabled-brightgreen.svg)](https://github.com/stone-foundation/stone-js-framework/network/updates)
[![Conventional Commits](https://img.shields.io/badge/Conventional%20Commits-1.0.0-yellow.svg)](https://conventionalcommits.org)

Stone.js router for both Node.js and browser environments, designed for serverless applications.

---

## Overview

**Stone Router** is a high-performance, universal router designed to work seamlessly across **Node.js** and **browser environments**. As a core part of the [Stone.js](https://stonejs.dev) framework, it enables robust, declarative, and composable route handling for **serverless**, **SSR**, and **SPA** applications.

## Key Features

- **Universal**: Works on both backend and frontend (Node.js, browsers, SSR apps, native mobile).
- **Pluggable navigation**: matching and path generation are platform-independent; only the navigation effect is delegated, under `stone.router.navigator`, so the History API is a default rather than a requirement.
- **Composable**: Supports route builders, chaining, and nested route structures.
- **Context-Aware**: Routes are designed to respond to the execution context.
- **Type-Safe & Declarative**: Built with TypeScript-first principles.
- **Fast & Lightweight**: Optimized for high-performance and minimal overhead.
- **Model Binding**: Automatically inject models and bindings into routes.
- **Flexible Middleware System**: Apply middleware globally or per route.
- **Regex and Dynamic Params**: Advanced matching for custom use cases.
- **Error Handling & Fallbacks**: Integrated with the event lifecycle.
- **Smart Defaults**: Supports defaults, route rules, redirect handling, etc.
- **Key routing (light)**: `@KeyRouting()`, the event-routing sibling of `@Routing()`, routes events by a key (bus events, realtime gateways, CLI commands) instead of a path. It works next to `@Routing()` in the same application (a keyed event goes to its key route, an HTTP request to its path route), and is tree-shaken away when unused.

## Installation

```bash
npm install @stone-js/router
```

> [!IMPORTANT]
> This package is **pure ESM**. Ensure your `package.json` includes `"type": "module"` or configure your bundler appropriately.

## Usage

Stone Router exposes a functional/declarative API that allows defining, composing, and dispatching routes easily. 
It is designed to be used in both server and client contexts, making it ideal for modern web applications that require a unified routing solution.
It fully integrates with the **event system** of Stone.js through `IncomingEvent` and `OutgoingResponse`.

```ts
import { IncomingEvent } from '@stone-js/core'
import { defineRoutes } from '@stone-js/router'

export const routes = defineRoutes([
  {
    method: 'GET',
    path: '/users/:id',
    handler: async (event: IncomingEvent) => {
      return { body: `User ID: ${event.get('id') }` }
    }
  }
])
```

## Handlers and middleware written with `defineRoutes`

A handler is a function of the event (an `IIncomingEvent`), a class, or a factory. A factory receives the container
and reads what it needs by name, so it can destructure the bindings it uses (`isFactory: true` says it is one):

```js
import { defineRoutes } from '@stone-js/router'

const listTasks = ({ tasks }) => () => tasks.list()

export const routes = defineRoutes([
  [listTasks, { path: '/tasks', method: 'GET', isFactory: true }]
])
```

The `middleware` of a route takes any `MixedPipe` (a function, a class, or an object with a `module`), written for
any event and any response. The guards of `@stone-js/auth`, `@stone-js/authz` and `@stone-js/validation` are accepted
on a route written with `defineRoutes` as they are on a decorator.

## Route options that a module enforces

A route may declare `auth`, `authz`, `validation`, `rateLimit` or `resource`, and a handler may carry `@Protect`,
`@Can`, `@Validate`, `@Throttle` or `@Returns`. The router carries those declarations and never reads them: the
module that owns them does, and only once it is enabled. An application that declares one without enabling its
module does not start. It fails with a `SetupError` that names the route, what it declares and the package to
enable (its decorator, or its blueprint), instead of serving the route as if it declared nothing.

An option that is not in that list is yours, and is never checked. If something else enforces one of the listed
names, a middleware of your own or a gateway in front of the application, say so, and the router lets it through:

```ts
import { defineStoneApp } from '@stone-js/core'
import { routerBlueprint } from '@stone-js/router'

export const Application = defineStoneApp({ name: 'my-app' }, [
  routerBlueprint,
  { stone: { router: { enforcedOptions: ['auth'] } } }
])
```

A module of your own joins the same way: it lists its option under `stone.router.guardedOptions`, with the
`package` and the way to `activate` it, and claims it under `stone.router.enforcedOptions` from its own blueprint.

## Learn More

This package is part of the Stone.js ecosystem, a modern JavaScript framework built around the Continuum Architecture.

Explore the full documentation: [https://stonejs.dev](https://stonejs.dev)

## API documentation

* [API](https://stonejs.dev/api)

## Contributing

See [Contributing Guide](https://github.com/stone-foundation/stone-js-framework/blob/main/CONTRIBUTING.md)
# Stone.js - Alibaba FC Adapter

[![npm license](https://img.shields.io/npm/l/@stone-js/alibaba-fc-adapter)](https://opensource.org/licenses/MIT)
[![npm version](https://img.shields.io/npm/v/@stone-js/alibaba-fc-adapter)](https://www.npmjs.com/package/@stone-js/alibaba-fc-adapter)
[![npm downloads](https://img.shields.io/npm/dm/@stone-js/alibaba-fc-adapter)](https://www.npmjs.com/package/@stone-js/alibaba-fc-adapter)
![Maintenance](https://img.shields.io/maintenance/yes/2026)
[![CI](https://github.com/stone-foundation/stone-js-framework/actions/workflows/ci.yml/badge.svg)](https://github.com/stone-foundation/stone-js-framework/actions/workflows/ci.yml)
[![Release](https://github.com/stone-foundation/stone-js-framework/actions/workflows/release.yml/badge.svg)](https://github.com/stone-foundation/stone-js-framework/actions/workflows/release.yml)
[![Quality Gate Status](https://sonarcloud.io/api/project_badges/measure?project=stone-foundation_stone-js-framework&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=stone-foundation_stone-js-framework)
[![Coverage](https://sonarcloud.io/api/project_badges/measure?project=stone-foundation_stone-js-framework&metric=coverage)](https://sonarcloud.io/summary/new_code?id=stone-foundation_stone-js-framework)
[![Security Policy](https://img.shields.io/badge/Security-Policy-blue.svg)](https://github.com/stone-foundation/stone-js-framework/blob/main/SECURITY.md)
[![CodeQL](https://github.com/stone-foundation/stone-js-framework/actions/workflows/github-code-scanning/codeql/badge.svg)](https://github.com/stone-foundation/stone-js-framework/security/code-scanning)
[![Dependabot Status](https://img.shields.io/badge/Dependabot-enabled-brightgreen.svg)](https://github.com/stone-foundation/stone-js-framework/network/updates)
[![Conventional Commits](https://img.shields.io/badge/Conventional%20Commits-1.0.0-yellow.svg)](https://conventionalcommits.org)

The **Alibaba FC Adapter** lets your Stone.js application run on **event-driven** Alibaba Cloud Function Compute, beyond HTTP. It normalizes any non-HTTP trigger (OSS, MNS, Timer, EventBridge, Log) into a Stone.js `IncomingEvent`, fully aligned with the Continuum Architecture.

> For **HTTP-triggered** functions, use [`@stone-js/alibaba-fc-http-adapter`](https://www.npmjs.com/package/@stone-js/alibaba-fc-http-adapter).

---

## Introduction

In Stone.js, **adapters** are the translation layer between a platform and your domain. This adapter targets the non-HTTP FC triggers: the function is invoked with `(event, context)`, and the adapter turns that into a standardized `IncomingEvent`, runs it through your kernel, and returns a raw response. FC hands a Node.js event function its payload as a `Buffer`, which is not an object of properties, so the event's metadata stays empty: read the payload from `event.source.rawEvent`, for instance `JSON.parse(event.source.rawEvent.toString())`, and dispatch on the trigger from there. (When the payload is already an object, its properties are the metadata.) The invocation context is on `event.source.rawContext`.

It does **not** own a server: `run()` returns the `(event, context)` handler FC invokes.

## Installation

```bash
npm install @stone-js/alibaba-fc-adapter
# or
pnpm add @stone-js/alibaba-fc-adapter
# or
yarn add @stone-js/alibaba-fc-adapter
```

> Requires `@stone-js/core` and `@stone-js/env` as peer dependencies.

## Usage

Declarative (decorator):

```ts
import { StoneApp, IncomingEvent, IEventHandler } from '@stone-js/core'
import { AlibabaFc } from '@stone-js/alibaba-fc-adapter'

@AlibabaFc()
@StoneApp({ name: 'workers' })
export class Application implements IEventHandler<IncomingEvent> {
  async handle (event: IncomingEvent) {
    const payload = JSON.parse((event.source.rawEvent as Buffer).toString())
    return { trigger: payload.triggerName }
  }
}
```

Imperative (blueprint):

```ts
import { defineStoneApp, IncomingEvent } from '@stone-js/core'
import { alibabaFcAdapterBlueprint } from '@stone-js/alibaba-fc-adapter'

const handler = async (event: IncomingEvent) => {
  const payload = JSON.parse((event.source.rawEvent as Buffer).toString())
  return { trigger: payload.triggerName }
}

export const App = defineStoneApp(handler, { name: 'workers' }, [alibabaFcAdapterBlueprint])
```

`run()` returns the `(event, context)` handler FC invokes. This package is an ES module, so the function entry is one too (pass `App` instead of `Application` with the imperative form):

```ts
import { stoneApp } from '@stone-js/core'
import { Application } from './Application'

export const handler = await stoneApp({ modules: [Application] }).run()
```

### What your handler returns

When your handler returns an object, its properties are the result of the invocation. A handler that returns nothing answers with an empty response. A value that is not a plain object (a string, a number, an array) is not forwarded.

```ts
import { StoneApp, IncomingEvent, IEventHandler } from '@stone-js/core'
import { AlibabaFc } from '@stone-js/alibaba-fc-adapter'

@StoneApp()
@AlibabaFc()
export class Application implements IEventHandler<IncomingEvent> {
  async handle (event: IncomingEvent) {
    return { status: 'processed', steps: ['extract', 'load'] }
  }
}
```

### Failures and retries

FC treats an event invocation as **failed** only when the handler rejects, which is what triggers FC's retry and dead-letter policy. When your handler throws, the adapter handles the error as usual (hooks, error handlers, logging, `onTerminate`) and then rejects with the **original error**, so the platform sees the failure.

An app that reports its failures itself can opt out with `rethrowOnError: false`. The invocation then resolves with the error handler's response (`{ statusCode: 500 }` by default) instead of failing:

```ts
import { StoneApp, IncomingEvent, IEventHandler } from '@stone-js/core'
import { AlibabaFc } from '@stone-js/alibaba-fc-adapter'

@StoneApp()
@AlibabaFc({ rethrowOnError: false })
export class Application implements IEventHandler<IncomingEvent> {
  async handle (event: IncomingEvent) {
    // Failures are yours to report: nothing rejects the invocation
    return { status: 'processed' }
  }
}
```

With the imperative API, set the option on the current adapter:

```ts
import { defineStoneApp, defineConfig, IncomingEvent, IBlueprint } from '@stone-js/core'
import { ALIBABA_FC_PLATFORM, alibabaFcAdapterBlueprint } from '@stone-js/alibaba-fc-adapter'

const handler = async (event: IncomingEvent) => {
  return { status: 'processed' }
}

export const App = defineStoneApp(handler, {}, [alibabaFcAdapterBlueprint])

export const AppConfig = defineConfig({
  afterConfigure (blueprint: IBlueprint) {
    if (blueprint.is('stone.adapter.platform', ALIBABA_FC_PLATFORM)) {
      blueprint.set('stone.adapter.rethrowOnError', false)
    }
  }
})
```

> The option belongs to the adapter configuration, so its key is `stone.adapter.rethrowOnError`, and `rethrowOnError` in the decorator options.

## Documentation

See the [official documentation](https://stonejs.dev/docs/adapters/alibaba-fc) for the full guide.

## License

[MIT](./LICENSE)

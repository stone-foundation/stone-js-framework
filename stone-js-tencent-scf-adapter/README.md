# Stone.js - Tencent SCF Adapter

[![npm license](https://img.shields.io/npm/l/@stone-js/tencent-scf-adapter)](https://opensource.org/licenses/MIT)
[![npm version](https://img.shields.io/npm/v/@stone-js/tencent-scf-adapter)](https://www.npmjs.com/package/@stone-js/tencent-scf-adapter)
[![npm downloads](https://img.shields.io/npm/dm/@stone-js/tencent-scf-adapter)](https://www.npmjs.com/package/@stone-js/tencent-scf-adapter)
![Maintenance](https://img.shields.io/maintenance/yes/2026)
[![CI](https://github.com/stone-foundation/stone-js-framework/actions/workflows/ci.yml/badge.svg)](https://github.com/stone-foundation/stone-js-framework/actions/workflows/ci.yml)
[![Release](https://github.com/stone-foundation/stone-js-framework/actions/workflows/release.yml/badge.svg)](https://github.com/stone-foundation/stone-js-framework/actions/workflows/release.yml)
[![Quality Gate Status](https://sonarcloud.io/api/project_badges/measure?project=stone-foundation_stone-js-framework&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=stone-foundation_stone-js-framework)
[![Coverage](https://sonarcloud.io/api/project_badges/measure?project=stone-foundation_stone-js-framework&metric=coverage)](https://sonarcloud.io/summary/new_code?id=stone-foundation_stone-js-framework)
[![Security Policy](https://img.shields.io/badge/Security-Policy-blue.svg)](https://github.com/stone-foundation/stone-js-framework/blob/main/SECURITY.md)
[![CodeQL](https://github.com/stone-foundation/stone-js-framework/actions/workflows/github-code-scanning/codeql/badge.svg)](https://github.com/stone-foundation/stone-js-framework/security/code-scanning)
[![Dependabot Status](https://img.shields.io/badge/Dependabot-enabled-brightgreen.svg)](https://github.com/stone-foundation/stone-js-framework/network/updates)
[![Conventional Commits](https://img.shields.io/badge/Conventional%20Commits-1.0.0-yellow.svg)](https://conventionalcommits.org)

The **Tencent SCF Adapter** lets your Stone.js application run on **event-driven** Tencent Cloud Serverless Cloud Function, beyond HTTP. It normalizes any non-HTTP trigger (COS, CMQ/TDMQ, Timer, CKafka) into a Stone.js `IncomingEvent`, fully aligned with the Continuum Architecture.

> For **HTTP-triggered** functions, use [`@stone-js/tencent-scf-http-adapter`](https://www.npmjs.com/package/@stone-js/tencent-scf-http-adapter).

---

## Introduction

In Stone.js, **adapters** are the translation layer between a platform and your domain. This adapter targets the non-HTTP SCF triggers: the function is invoked with `(event, context)`, and the adapter turns that into a standardized `IncomingEvent`, runs it through your kernel, and returns a raw response. The event payload is exposed on the event metadata, so one handler can dispatch on the trigger.

It does **not** own a server: `run()` returns the `(event, context)` handler SCF invokes.

## Installation

```bash
npm install @stone-js/tencent-scf-adapter
# or
pnpm add @stone-js/tencent-scf-adapter
# or
yarn add @stone-js/tencent-scf-adapter
```

> Requires `@stone-js/core` and `@stone-js/env` as peer dependencies.

## Usage

Declarative (decorator):

```ts
import { StoneApp } from '@stone-js/core'
import { TencentScf } from '@stone-js/tencent-scf-adapter'

@TencentScf()
@StoneApp({ name: 'workers' })
export class Application {}
```

Imperative (blueprint):

```ts
import { defineStoneApp } from '@stone-js/core'
import { tencentScfAdapterBlueprint } from '@stone-js/tencent-scf-adapter'

export const App = defineStoneApp({ name: 'workers' }, [tencentScfAdapterBlueprint])
```

`run()` returns the `(event, context)` handler SCF invokes:

```ts
// index.js — the SCF function entry
exports.main_handler = await stoneApp.run()
```

### What your handler returns

When your handler returns an object, its properties are the result of the invocation. A handler that returns nothing answers with an empty response. A value that is not a plain object (a string, a number, an array) is not forwarded.

```ts
import { StoneApp, IncomingEvent, IEventHandler } from '@stone-js/core'
import { TencentScf } from '@stone-js/tencent-scf-adapter'

@StoneApp()
@TencentScf()
export class Application implements IEventHandler<IncomingEvent> {
  async handle (event: IncomingEvent) {
    return { trigger: event.get<string>('TriggerName'), status: 'processed' }
  }
}
```

### Failures and retries

SCF treats an event invocation as **failed** only when the handler rejects, which is what triggers SCF's retry and dead-letter policy. When your handler throws, the adapter handles the error as usual (hooks, error handlers, logging, `onTerminate`) and then rejects with the **original error**, so the platform sees the failure.

An app that reports its failures itself can opt out with `rethrowOnError: false`. The invocation then resolves with the error handler's response (`{ statusCode: 500 }` by default) instead of failing:

```ts
import { StoneApp, IncomingEvent, IEventHandler } from '@stone-js/core'
import { TencentScf } from '@stone-js/tencent-scf-adapter'

@StoneApp()
@TencentScf({ rethrowOnError: false })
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
import { TENCENT_SCF_PLATFORM, tencentScfAdapterBlueprint } from '@stone-js/tencent-scf-adapter'

const handler = async (event: IncomingEvent) => {
  return { status: 'processed' }
}

export const App = defineStoneApp(handler, {}, [tencentScfAdapterBlueprint])

export const AppConfig = defineConfig({
  afterConfigure (blueprint: IBlueprint) {
    if (blueprint.is('stone.adapter.platform', TENCENT_SCF_PLATFORM)) {
      blueprint.set('stone.adapter.rethrowOnError', false)
    }
  }
})
```

> The option belongs to the adapter configuration, so its key is `stone.adapter.rethrowOnError`, and `rethrowOnError` in the decorator options.

## Documentation

See the [official documentation](https://stonejs.dev/docs/adapters/tencent-scf) for the full guide.

## License

[MIT](./LICENSE)

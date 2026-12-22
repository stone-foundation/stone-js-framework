# Stone.js - Azure Functions Adapter

[![npm license](https://img.shields.io/npm/l/@stone-js/azure-functions-adapter)](https://opensource.org/licenses/MIT)
[![npm version](https://img.shields.io/npm/v/@stone-js/azure-functions-adapter)](https://www.npmjs.com/package/@stone-js/azure-functions-adapter)
[![npm downloads](https://img.shields.io/npm/dm/@stone-js/azure-functions-adapter)](https://www.npmjs.com/package/@stone-js/azure-functions-adapter)
![Maintenance](https://img.shields.io/maintenance/yes/2026)
[![CI](https://github.com/stone-foundation/stone-js-framework/actions/workflows/ci.yml/badge.svg)](https://github.com/stone-foundation/stone-js-framework/actions/workflows/ci.yml)
[![Release](https://github.com/stone-foundation/stone-js-framework/actions/workflows/release.yml/badge.svg)](https://github.com/stone-foundation/stone-js-framework/actions/workflows/release.yml)
[![Quality Gate Status](https://sonarcloud.io/api/project_badges/measure?project=stone-foundation_stone-js-framework&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=stone-foundation_stone-js-framework)
[![Coverage](https://sonarcloud.io/api/project_badges/measure?project=stone-foundation_stone-js-framework&metric=coverage)](https://sonarcloud.io/summary/new_code?id=stone-foundation_stone-js-framework)
[![Security Policy](https://img.shields.io/badge/Security-Policy-blue.svg)](https://github.com/stone-foundation/stone-js-framework/blob/main/SECURITY.md)
[![CodeQL](https://github.com/stone-foundation/stone-js-framework/actions/workflows/github-code-scanning/codeql/badge.svg)](https://github.com/stone-foundation/stone-js-framework/security/code-scanning)
[![Dependabot Status](https://img.shields.io/badge/Dependabot-enabled-brightgreen.svg)](https://github.com/stone-foundation/stone-js-framework/network/updates)
[![Conventional Commits](https://img.shields.io/badge/Conventional%20Commits-1.0.0-yellow.svg)](https://conventionalcommits.org)

The **Azure Functions Adapter** lets your Stone.js application run on **event-driven** Azure Functions, beyond HTTP. It normalizes any non-HTTP trigger (Queue Storage, Service Bus, Event Grid, Event Hub, Timer, Blob) into a Stone.js `IncomingEvent`, fully aligned with the Continuum Architecture.

> For **HTTP-triggered** functions, use [`@stone-js/azure-functions-http-adapter`](https://www.npmjs.com/package/@stone-js/azure-functions-http-adapter).

---

## Introduction

In Stone.js, **adapters** are the translation layer between a platform and your domain. This adapter targets the non-HTTP Azure Functions triggers: the Functions host invokes your function with a trigger input and an `InvocationContext`, and the adapter turns that into a standardized `IncomingEvent`, runs it through your kernel, and returns a raw response. When the trigger input is an object (a JSON queue message, an Event Grid event, a timer), its properties are the event's metadata, so `event.get('order')` reads them and one handler can dispatch on the trigger. When it is not an object (a text message, a blob delivered as a `Buffer`), the metadata stays empty and the input is on `event.source.rawEvent`. The invocation context, `triggerMetadata` included, is on `event.source.rawContext`.

It does **not** own a server: `run()` returns the handler you register with `@azure/functions`.

## Installation

```bash
npm install @stone-js/azure-functions-adapter
# or
pnpm add @stone-js/azure-functions-adapter
# or
yarn add @stone-js/azure-functions-adapter
```

> Requires `@stone-js/core` and `@stone-js/env` as peer dependencies.

## Usage

Declarative (decorator):

```ts
import { StoneApp, IncomingEvent, IEventHandler } from '@stone-js/core'
import { AzureFunctions } from '@stone-js/azure-functions-adapter'

@AzureFunctions()
@StoneApp({ name: 'workers' })
export class Application implements IEventHandler<IncomingEvent> {
  async handle (event: IncomingEvent) {
    return { order: event.get<string>('order') }
  }
}
```

Imperative (blueprint):

```ts
import { defineStoneApp, IncomingEvent } from '@stone-js/core'
import { azureFunctionsAdapterBlueprint } from '@stone-js/azure-functions-adapter'

const handler = async (event: IncomingEvent) => {
  return { order: event.get<string>('order') }
}

export const App = defineStoneApp(handler, { name: 'workers' }, [azureFunctionsAdapterBlueprint])
```

`run()` returns the trigger handler you register with `@azure/functions` (pass `App` instead of `Application` with the imperative form):

```ts
import { app } from '@azure/functions'
import { stoneApp } from '@stone-js/core'
import { Application } from './Application'

app.storageQueue('stone', {
  queueName: 'jobs',
  connection: 'AzureWebJobsStorage',
  handler: await stoneApp({ modules: [Application] }).run()
})
```

### What your handler returns

When your handler returns an object, its properties are the response the Functions host receives, which is what an output binding (`return: output.storageQueue(...)`) takes. A handler that returns nothing answers with an empty response. A value that is not a plain object (a string, a number, an array) is not forwarded.

```ts
import { StoneApp, IncomingEvent, IEventHandler } from '@stone-js/core'
import { AzureFunctions } from '@stone-js/azure-functions-adapter'

@StoneApp()
@AzureFunctions()
export class Application implements IEventHandler<IncomingEvent> {
  async handle (event: IncomingEvent) {
    return { order: event.get<string>('order'), status: 'processed' }
  }
}
```

### Failures and retries

Azure treats a trigger invocation as **failed** only when the handler rejects, which is what triggers the trigger's retry and poison-queue policy. When your handler throws, the adapter handles the error as usual (hooks, error handlers, logging, `onTerminate`) and then rejects with the **original error**, so the platform sees the failure.

An app that reports its failures itself can opt out with `rethrowOnError: false`. The invocation then resolves with the error handler's response (`{ statusCode: 500 }` by default) instead of failing:

```ts
import { StoneApp, IncomingEvent, IEventHandler } from '@stone-js/core'
import { AzureFunctions } from '@stone-js/azure-functions-adapter'

@StoneApp()
@AzureFunctions({ rethrowOnError: false })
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
import { AZURE_FUNCTIONS_PLATFORM, azureFunctionsAdapterBlueprint } from '@stone-js/azure-functions-adapter'

const handler = async (event: IncomingEvent) => {
  return { status: 'processed' }
}

export const App = defineStoneApp(handler, {}, [azureFunctionsAdapterBlueprint])

export const AppConfig = defineConfig({
  afterConfigure (blueprint: IBlueprint) {
    if (blueprint.is('stone.adapter.platform', AZURE_FUNCTIONS_PLATFORM)) {
      blueprint.set('stone.adapter.rethrowOnError', false)
    }
  }
})
```

> The option belongs to the adapter configuration, so its key is `stone.adapter.rethrowOnError`, and `rethrowOnError` in the decorator options.

## Documentation

See the [official documentation](https://stonejs.dev/docs/adapters/azure-functions) for the full guide.

## License

[MIT](./LICENSE)

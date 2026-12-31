# Stone.js - GCP Cloud Functions Adapter

[![npm license](https://img.shields.io/npm/l/@stone-js/gcp-cloud-functions-adapter)](https://opensource.org/licenses/MIT)
[![npm version](https://img.shields.io/npm/v/@stone-js/gcp-cloud-functions-adapter)](https://www.npmjs.com/package/@stone-js/gcp-cloud-functions-adapter)
[![npm downloads](https://img.shields.io/npm/dm/@stone-js/gcp-cloud-functions-adapter)](https://www.npmjs.com/package/@stone-js/gcp-cloud-functions-adapter)
![Maintenance](https://img.shields.io/maintenance/yes/2026)
[![CI](https://github.com/stone-foundation/stone-js-framework/actions/workflows/ci.yml/badge.svg)](https://github.com/stone-foundation/stone-js-framework/actions/workflows/ci.yml)
[![Release](https://github.com/stone-foundation/stone-js-framework/actions/workflows/release.yml/badge.svg)](https://github.com/stone-foundation/stone-js-framework/actions/workflows/release.yml)
[![Quality Gate Status](https://sonarcloud.io/api/project_badges/measure?project=stone-foundation_stone-js-framework&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=stone-foundation_stone-js-framework)
[![Coverage](https://sonarcloud.io/api/project_badges/measure?project=stone-foundation_stone-js-framework&metric=coverage)](https://sonarcloud.io/summary/new_code?id=stone-foundation_stone-js-framework)
[![Security Policy](https://img.shields.io/badge/Security-Policy-blue.svg)](https://github.com/stone-foundation/stone-js-framework/blob/main/SECURITY.md)
[![CodeQL](https://github.com/stone-foundation/stone-js-framework/actions/workflows/github-code-scanning/codeql/badge.svg)](https://github.com/stone-foundation/stone-js-framework/security/code-scanning)
[![Dependabot Status](https://img.shields.io/badge/Dependabot-enabled-brightgreen.svg)](https://github.com/stone-foundation/stone-js-framework/network/updates)
[![Conventional Commits](https://img.shields.io/badge/Conventional%20Commits-1.0.0-yellow.svg)](https://conventionalcommits.org)

The **GCP Cloud Functions Adapter** lets your Stone.js application run on **event-driven** Google Cloud Functions, beyond HTTP. It normalizes any CloudEvent trigger (Pub/Sub, Cloud Storage, Eventarc, Firestore, schedulers) into a Stone.js `IncomingEvent`, fully aligned with the Continuum Architecture.

> For **HTTP-triggered** functions, use [`@stone-js/gcp-cloud-functions-http-adapter`](https://www.npmjs.com/package/@stone-js/gcp-cloud-functions-http-adapter). For **Cloud Run** (a container with a long-running server), use [`@stone-js/node-http-adapter`](https://www.npmjs.com/package/@stone-js/node-http-adapter) as-is.

---

## Introduction

In Stone.js, **adapters** are the translation layer between a platform and your domain. This adapter targets the non-HTTP Cloud Functions runtime: the Functions Framework invokes your function with a **CloudEvent**, and the adapter turns that into a standardized `IncomingEvent`, runs it through your kernel, and returns a raw response. The whole CloudEvent (its `type`, `source`, `subject`, `id`, `time` and trigger-specific `data`) is exposed on the event metadata, so one handler can dispatch on the event type.

It does **not** own a server: `run()` returns the handler you register with the Functions Framework.

## Installation

```bash
npm install @stone-js/gcp-cloud-functions-adapter
# or
pnpm add @stone-js/gcp-cloud-functions-adapter
# or
yarn add @stone-js/gcp-cloud-functions-adapter
```

> Requires `@stone-js/core` and `@stone-js/env` as peer dependencies.

## Usage

Declarative (decorator):

```ts
import { StoneApp, IncomingEvent, IEventHandler } from '@stone-js/core'
import { GcpCloudFunctions } from '@stone-js/gcp-cloud-functions-adapter'

@GcpCloudFunctions()
@StoneApp({ name: 'workers' })
export class Application implements IEventHandler<IncomingEvent> {
  async handle (event: IncomingEvent) {
    if (event.get<string>('type') === 'google.cloud.pubsub.topic.v1.messagePublished') {
      // Handle the Pub/Sub message
    }
  }
}
```

Imperative (blueprint):

```ts
import { defineStoneApp, IncomingEvent } from '@stone-js/core'
import { gcpCloudFunctionsAdapterBlueprint } from '@stone-js/gcp-cloud-functions-adapter'

const handler = async (event: IncomingEvent) => {
  if (event.get<string>('type') === 'google.cloud.pubsub.topic.v1.messagePublished') {
    // Handle the Pub/Sub message
  }
}

export const App = defineStoneApp(handler, { name: 'workers' }, [gcpCloudFunctionsAdapterBlueprint])
```

`run()` returns the CloudEvent handler you register with the Functions Framework (pass `App` instead of `Application` with the imperative form):

```ts
import * as functions from '@google-cloud/functions-framework'
import { stoneApp } from '@stone-js/core'
import { Application } from './Application'

functions.cloudEvent('stone', await stoneApp({ modules: [Application] }).run())
```

### What your handler returns

A CloudEvent function's return value is not used by the platform for an event trigger, so the adapter does not forward it: the response stays empty whatever the handler returns.

### Failures and retries

Cloud Functions treats an event-driven invocation as **failed** only when the handler rejects, which is what triggers the platform's retry policy. When your handler throws, the adapter handles the error as usual (hooks, error handlers, logging, `onTerminate`) and then rejects with the **original error**, so the platform sees the failure.

An app that reports its failures itself can opt out with `rethrowOnError: false`. The invocation then resolves with the error handler's response (`{ statusCode: 500 }` by default) instead of failing:

```ts
import { StoneApp, IncomingEvent, IEventHandler } from '@stone-js/core'
import { GcpCloudFunctions } from '@stone-js/gcp-cloud-functions-adapter'

@StoneApp()
@GcpCloudFunctions({ rethrowOnError: false })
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
import { GCP_CLOUD_FUNCTIONS_PLATFORM, gcpCloudFunctionsAdapterBlueprint } from '@stone-js/gcp-cloud-functions-adapter'

const handler = async (event: IncomingEvent) => {
  return { status: 'processed' }
}

export const App = defineStoneApp(handler, {}, [gcpCloudFunctionsAdapterBlueprint])

export const AppConfig = defineConfig({
  afterConfigure (blueprint: IBlueprint) {
    if (blueprint.is('stone.adapter.platform', GCP_CLOUD_FUNCTIONS_PLATFORM)) {
      blueprint.set('stone.adapter.rethrowOnError', false)
    }
  }
})
```

> The option belongs to the adapter configuration, so its key is `stone.adapter.rethrowOnError`, and `rethrowOnError` in the decorator options.

## Deploy

```bash
# Example: a Pub/Sub-triggered function
gcloud functions deploy workers \
  --gen2 --runtime=nodejs20 --entry-point=stone \
  --trigger-topic=my-topic
```

## Documentation

See the [official documentation](https://stonejs.dev/docs/adapters/gcp-cloud-functions) for the full guide.

## License

[MIT](./LICENSE)

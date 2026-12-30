# Stone.js - AWS Lambda Adapter

[![npm license](https://img.shields.io/npm/l/@stone-js/aws-lambda-adapter)](https://opensource.org/licenses/MIT)
[![npm version](https://img.shields.io/npm/v/@stone-js/aws-lambda-adapter)](https://www.npmjs.com/package/@stone-js/aws-lambda-adapter)
[![npm downloads](https://img.shields.io/npm/dm/@stone-js/aws-lambda-adapter)](https://www.npmjs.com/package/@stone-js/aws-lambda-adapter)
![Maintenance](https://img.shields.io/maintenance/yes/2026)
[![CI](https://github.com/stone-foundation/stone-js-framework/actions/workflows/ci.yml/badge.svg)](https://github.com/stone-foundation/stone-js-framework/actions/workflows/ci.yml)
[![Release](https://github.com/stone-foundation/stone-js-framework/actions/workflows/release.yml/badge.svg)](https://github.com/stone-foundation/stone-js-framework/actions/workflows/release.yml)
[![Quality Gate Status](https://sonarcloud.io/api/project_badges/measure?project=stone-foundation_stone-js-framework&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=stone-foundation_stone-js-framework)
[![Coverage](https://sonarcloud.io/api/project_badges/measure?project=stone-foundation_stone-js-framework&metric=coverage)](https://sonarcloud.io/summary/new_code?id=stone-foundation_stone-js-framework)
[![Security Policy](https://img.shields.io/badge/Security-Policy-blue.svg)](https://github.com/stone-foundation/stone-js-framework/blob/main/SECURITY.md)
[![CodeQL](https://github.com/stone-foundation/stone-js-framework/actions/workflows/github-code-scanning/codeql/badge.svg)](https://github.com/stone-foundation/stone-js-framework/security/code-scanning)
[![Dependabot Status](https://img.shields.io/badge/Dependabot-enabled-brightgreen.svg)](https://github.com/stone-foundation/stone-js-framework/network/updates)
[![Conventional Commits](https://img.shields.io/badge/Conventional%20Commits-1.0.0-yellow.svg)](https://conventionalcommits.org)

The **AWS Lambda Adapter** allows you to deploy any Stone.js application as a general-purpose Lambda function, not tied to HTTP. Whether you're building background jobs, event processors, queue consumers, or cron-based automation, this adapter brings the full power of Continuum Architecture to the serverless world.

---

## Introduction

In Stone.js, **adapters** connect your app to the outside world. The AWS Lambda Adapter enables your logic to run in any AWS Lambda context, triggered by SQS, EventBridge, CloudWatch, or even a custom invocation.

This adapter captures the Lambda `event` and `context`, wraps them in a consistent `IncomingEvent`, and allows you to produce a clean `OutgoingResponse`, or nothing at all, if your function is fire-and-forget.

The result? One system, one lifecycle, one architectural model, everywhere.

## Installation

```bash
npm install @stone-js/aws-lambda-adapter
```

> This package is **pure ESM**. Make sure your project uses ESM (`"type": "module"` in `package.json`) or configure your tooling accordingly.

## Usage

You can register the adapter via class decorators or programmatically using the blueprint.

### Declarative API

```ts
import { AwsLambda } from '@stone-js/aws-lambda-adapter'
import { StoneApp, IncomingEvent, IEventHandler } from '@stone-js/core'

@StoneApp()
@AwsLambda()
export class LambdaHandler implements IEventHandler<IncomingEvent> {
  async handle(event: IncomingEvent) {
    const payload = event.get<any>('payload')
    // Process message or do background work
    return { success: true, received: payload }
  }
}
```

### Imperative API

```ts
import { defineStoneApp, IncomingEvent } from '@stone-js/core'
import { awsLambdaAdapterBlueprint } from '@stone-js/aws-lambda-adapter'

const handler = async (event: IncomingEvent) => {
  const task = event.get<string>('task')
  console.log(`Processing task: ${task}`)
}

export const App = defineStoneApp(handler, {}, [awsLambdaAdapterBlueprint])
```

### What your handler returns

When your handler returns an object, its properties are the Lambda response. A queue consumer reports the records it could not process by returning `batchItemFailures`, and a function invoked directly returns its result:

```ts
import { AwsLambda } from '@stone-js/aws-lambda-adapter'
import { StoneApp, IncomingEvent, IEventHandler } from '@stone-js/core'

@StoneApp()
@AwsLambda()
export class QueueConsumer implements IEventHandler<IncomingEvent> {
  async handle(event: IncomingEvent) {
    const records = event.get<Array<{ messageId: string, body: string }>>('Records', [])
    const failed = records.filter((record) => record.body === 'poison')

    return { batchItemFailures: failed.map((record) => ({ itemIdentifier: record.messageId })) }
  }
}
```

A handler that returns nothing answers with an empty response, which is what a fire-and-forget function needs. A value that is not a plain object (a string, a number, an array) is not forwarded.

### Failures and retries

Lambda treats an invocation as **failed** only when the handler rejects. That is what triggers the retries, the dead-letter queue and the `onFailure` destination of an SQS, SNS, EventBridge or S3 trigger. When your handler throws, the adapter handles the error as usual (hooks, error handlers, logging, `onTerminate`) and then rejects with the **original error**, so the platform sees the failure.

An app that reports its failures itself, for instance with `batchItemFailures`, can opt out with `rethrowOnError: false`. The invocation then resolves with the error handler's response (`{ statusCode: 500 }` by default) instead of failing:

```ts
import { AwsLambda } from '@stone-js/aws-lambda-adapter'
import { StoneApp, IncomingEvent, IEventHandler } from '@stone-js/core'

@StoneApp()
@AwsLambda({ rethrowOnError: false })
export class LambdaHandler implements IEventHandler<IncomingEvent> {
  async handle(event: IncomingEvent) {
    // Failures are yours to report: nothing rejects the invocation
    return { batchItemFailures: [] }
  }
}
```

With the imperative API, set the option on the current adapter:

```ts
import { AWS_LAMBDA_PLATFORM, awsLambdaAdapterBlueprint } from '@stone-js/aws-lambda-adapter'
import { defineStoneApp, defineConfig, IncomingEvent, IBlueprint } from '@stone-js/core'

const handler = async (event: IncomingEvent) => {
  return { batchItemFailures: [] }
}

export const App = defineStoneApp(handler, {}, [awsLambdaAdapterBlueprint])

export const AppConfig = defineConfig({
  afterConfigure(blueprint: IBlueprint) {
    if (blueprint.is('stone.adapter.platform', AWS_LAMBDA_PLATFORM)) {
      blueprint.set('stone.adapter.rethrowOnError', false)
    }
  }
})
```

> The option belongs to the adapter configuration, so its key is `stone.adapter.rethrowOnError`, and `rethrowOnError` in the decorator options.

## What It Enables

* **General-Purpose Lambda Support**
  Process any AWS Lambda invocation, from SQS to EventBridge, without HTTP assumptions.

* **Full Continuum Integration**
  The raw Lambda event and context become cleanly wrapped in a Stone `IncomingEvent`.

* **Minimal Setup, Max Power**
  Start with a single function, scale to a complex pipeline, no boilerplate required.

* **No Vendor Lock-in**
  The logic is decoupled from Lambda. You can reuse and test it outside of AWS with zero changes.

* **Flexible Output Handling**
  Return an object (it becomes the Lambda response), throw an error (the invocation fails and Lambda retries it), or simply return `void`, your flow, your rules.

* **Lifecycle Hooks**
  Define `onStart`, `onStop`, and hook into adapter middleware.

* **First-Class TypeScript Support**
  All context and behavior are typed and autocompleted out of the box.

## Configuration Options

The AWS Lambda Adapter inherits the base Stone.js `AdapterConfig` type and adds one option of its own, `rethrowOnError`. You can configure:

| Option          | Type                                      | Description                                      |
| --------------- | ----------------------------------------- | ------------------------------------------------ |
| `default`       | `boolean`                                 | Set as the default adapter for your app          |
| `alias`         | `string`                                  | Optional name to reference this adapter          |
| `current`       | `boolean`                                 | Marks this adapter as active at runtime          |
| `middleware[]`  | `AdapterMixedPipeType[]`                  | Middleware executed during the adapter lifecycle |
| `errorHandlers` | `Record<string, MetaAdapterErrorHandler>` | Customize error response formatting or behavior  |
| `rethrowOnError` | `boolean`                                | Reject the invocation when the handler throws, so Lambda retries it. Defaults to `true` |

## Adapter Context Shape

During execution, adapter middleware and hooks receive a full context object:

```ts
interface AwsLambdaAdapterContext {
  rawEvent: unknown;              // The raw AWS Lambda event input
  rawResponse?: unknown;          // Optionally the return response (if expected)
  executionContext: LambdaContext; // AWS Lambda context object
  incomingEvent?: IncomingEvent;
  outgoingResponse?: OutgoingResponse;
  incomingEventBuilder: IAdapterEventBuilder<any, IncomingEvent>;
  rawResponseBuilder: IAdapterEventBuilder<any, any>;
  failure?: Error;                // The error the invocation will reject with (see rethrowOnError)
}
```

This allows for full introspection and control at all stages of execution, including advanced transformation and diagnostics.

## Summary

The `@stone-js/aws-lambda-adapter` bridges your system with AWS Lambda, but without compromising your architecture. Whether you're building automation scripts, stream processors, or serverless services, this adapter keeps your code structured, composable, and future-proof.

Build it once. Deploy it anywhere.

## Learn More

This package is part of the Stone.js ecosystem, a JavaScript framework for cloud-native applications built on the Continuum Architecture.

Explore the full documentation: [https://stonejs.dev](https://stonejs.dev)

## API documentation

* [API](https://stonejs.dev/api)

## Contributing

See [Contributing Guide](https://github.com/stone-foundation/stone-js-framework/blob/main/CONTRIBUTING.md)

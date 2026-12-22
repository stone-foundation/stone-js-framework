---
name: stone-js-faas
description: Explains how a Stone.js app runs as a function on AWS Lambda, Google Cloud Functions, Azure Functions, Tencent SCF or Alibaba Function Compute (packages @stone-js/aws-lambda-adapter, aws-lambda-http-adapter, gcp-cloud-functions-adapter, azure-functions-adapter, tencent-scf-adapter, alibaba-fc-adapter and their -http siblings), covering failed invocations that reject (rethrowOnError), the value a handler returns (batchItemFailures), no state between invocations, SQS, scheduled and EventBridge triggers routed by key, 400 and 413 on request bodies, cold start and externals, and testing with stoneApp().run(). Load when an app is deployed as a function, when a failed invocation is not retried, or on the error "Cannot destructure property 'SSMClient'".
---

# Stone.js on FaaS platforms

A function platform calls your exported handler once per event. The adapter turns the raw event into an
`IncomingEvent`, runs the kernel, and gives the platform back what it understands. Choosing and stacking
adapters is in `stone-js-adapters`; routing HTTP routes is in `stone-js-routing`.

## The adapters

| Platform | Non-HTTP trigger (queue, timer, bus) | HTTP trigger | What the handler return value becomes |
|---|---|---|---|
| AWS Lambda | `@AwsLambda()` | `@AwsLambdaHttp()` | forwarded (a plain object) |
| Google Cloud Functions | `@GcpCloudFunctions()` | `@GcpCloudFunctionsHttp()` | dropped, the response stays `{}` |
| Azure Functions | `@AzureFunctions()` | `@AzureFunctionsHttp()` | forwarded (feeds an output binding) |
| Tencent SCF | `@TencentScf()` | `@TencentScfHttp()` | forwarded |
| Alibaba Function Compute | `@AlibabaFc()` | `@AlibabaFcHttp()` | forwarded |

Each has a blueprint twin (`awsLambdaAdapterBlueprint`, `gcpCloudFunctionsAdapterBlueprint`, ...) and a
`*_PLATFORM` constant. A value that is not a plain object (a string, a number, an array) is not forwarded.

## Entry file

The platform wants an exported handler. `run()` returns it, so use a top-level `await`:

```ts
import { stoneApp } from '@stone-js/core'
import { Application } from './Application'

export const handler = await stoneApp({ modules: [Application] }).run()
```

The name to export, and the signature, belong to the platform: `handler` on Lambda,
`main_handler` on Tencent, `functions.cloudEvent('stone', handler)` on Google, `app.storageQueue(..., { handler })`
on Azure. The package README of each adapter shows its registration.

## A failed invocation fails

A platform retries, dead-letters or alerts only when the handler REJECTS. The non-HTTP adapters handle the error
as usual (hooks, error handler, log, `onTerminate`), then reject with the original error. Do not catch and return
a status to "handle" a failure: the platform would see a success and delete the message.

```ts
import { StoneApp, IncomingEvent } from '@stone-js/core'
import { AwsLambda } from '@stone-js/aws-lambda-adapter'

@AwsLambda()
@StoneApp({ name: 'consumer' })
export class Application {
  async handle (event: IncomingEvent): Promise<never> {
    throw new Error('the order could not be saved')
  }
}
```

Opt out only when your app reports failures itself (for example with `batchItemFailures`). The invocation then
resolves with `{ statusCode: 500 }`:

```ts
import { StoneApp, IncomingEvent } from '@stone-js/core'
import { AwsLambda } from '@stone-js/aws-lambda-adapter'

@AwsLambda({ rethrowOnError: false })
@StoneApp({ name: 'consumer' })
export class Application {
  async handle (event: IncomingEvent): Promise<never> {
    throw new Error('reported by the app, not by the platform')
  }
}
```

The same option exists on every non-HTTP adapter, as `rethrowOnError` in the decorator and
`stone.adapter.rethrowOnError` in the blueprint. On Lambda HTTP an error becomes a `500` response, a
missing route a `404`: the invocation resolves.

## What the handler returns

On Lambda, Azure, Tencent and Alibaba the returned object IS the platform result. A queue consumer reports the
records to retry:

```ts
import { StoneApp, IncomingEvent } from '@stone-js/core'
import { AwsLambda } from '@stone-js/aws-lambda-adapter'

@AwsLambda()
@StoneApp({ name: 'consumer' })
export class Application {
  async handle (event: IncomingEvent) {
    const records = event.get<Array<{ messageId: string, body: string }>>('Records', [])
    const failed = records.filter((record) => record.body === 'poison')

    return { batchItemFailures: failed.map((record) => ({ itemIdentifier: record.messageId })) }
  }
}
```

`event.get('Records')` is legitimate here: the top-level fields of a raw non-HTTP event ARE the event's metadata,
and `get(key)` reads the field named `key`. `event.metadata` is the whole raw event. On Alibaba the payload is a
`Buffer`, not an object: parse `event.source.rawEvent` yourself. A handler that returns nothing answers `{}`.

## One invocation, one kernel

Every invocation builds a kernel and a container again: providers `register` and `boot`, services are
constructed, the handler class is constructed. Even `singleton: true` lives for one invocation.

```ts
import { StoneApp, IncomingEvent, Service } from '@stone-js/core'
import { AwsLambda } from '@stone-js/aws-lambda-adapter'

export const built = { services: 0, calls: 0 }

@Service({ alias: 'counter', singleton: true })
export class Counter {
  count = 0

  constructor () { built.services++ }
}

@AwsLambda()
@StoneApp({ name: 'counter-app' })
export class Application {
  private readonly counter: Counter

  constructor ({ counter }: { counter: Counter }) { this.counter = counter }

  async handle (event: IncomingEvent) {
    built.calls++
    return { inThisInvocation: ++this.counter.count, sinceTheProcessStarted: built.calls }
  }
}
```

Three calls give `inThisInvocation: 1` every time and `sinceTheProcessStarted: 1, 2, 3`. A module-level variable
survives warm invocations of ONE instance: that is the platform reusing a process, not the framework keeping
state, and it is not shared across instances. Keep clients and connections there, never data. Anything that must
outlive an invocation belongs to a store you choose (a database, a cache, a queue).

## Triggers that are not HTTP

A Lambda is invoked by SQS, a schedule or an EventBridge rule with a raw event that has no URL. Route it by KEY
with `@KeyRouting()` (the light router in `@stone-js/router`, mutually exclusive with `@Routing()`). The key is read
from the raw event, `event.metadata[source]`, and `source` defaults to `detail-type` (EventBridge).

```ts
import { StoneApp, IncomingEvent } from '@stone-js/core'
import { AwsLambda } from '@stone-js/aws-lambda-adapter'
import { KeyRouting, KeyHandler, OnKey } from '@stone-js/router'

@KeyRouting()
@AwsLambda()
@StoneApp({ name: 'jobs' })
export class Application {}

@KeyHandler()
export class Jobs {
  // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
  @OnKey('Scheduled Event')
  async nightly (payload: Record<string, unknown>, event: IncomingEvent) {
    return { ran: 'nightly' }
  }
}
```

A handler receives the payload (the raw event's `detail`, or the whole raw event when it has none) and the
event. SQS and SNS events have no `detail-type`: give a full `extractor` that returns the key and the payload.
Read the raw event from `event.metadata`:

```ts
import { StoneApp } from '@stone-js/core'
import { AwsLambda } from '@stone-js/aws-lambda-adapter'
import { KeyRouting, KeyHandler, OnKey } from '@stone-js/router'

@KeyRouting({
  strict: true,
  extractor: (event) => {
    const records = (event.metadata as { Records?: Array<{ eventSource: string }> }).Records
    return { key: records?.[0]?.eventSource, payload: records }
  }
})
@AwsLambda()
@StoneApp({ name: 'queue-consumer' })
export class Application {}

@KeyHandler()
export class Queue {
  // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
  @OnKey('aws:sqs')
  async consume (records: Array<{ messageId: string }>) {
    return { batchItemFailures: [], received: records.length }
  }
}
```

Both classes are modules: pass both to `stoneApp({ modules: [Application, Queue] })`. The imperative form, with
a function handler (it never receives the container):

```js
import { defineConfig, defineStoneApp } from '@stone-js/core'
import { awsLambdaAdapterBlueprint } from '@stone-js/aws-lambda-adapter'
import { defineKeyRoute, keyRoutingBlueprint } from '@stone-js/router'

export const Application = defineStoneApp({ name: 'jobs' }, [keyRoutingBlueprint, awsLambdaAdapterBlueprint])

export const JobsConfig = defineConfig((blueprint) => {
  blueprint.set('stone.keyRouting.definitions', [
    defineKeyRoute('Scheduled Event', async () => ({ ran: 'nightly' }))
  ])
})
```

Pitfalls, each measured:

- `ContainerError: Failed to resolve a binding with a key of [Function: Jobs] from the service container.`
  The handler class was built before the core registered services. Cause: `@StoneApp` is not the LAST decorator.
  Fix: keep `@StoneApp(...)` on the line closest to the class.
- An event with no key, or a key with no handler, resolves with `{}` and nothing is logged. Set `strict: true` to
  reject with `KeyRoutingError` instead, so the platform retries.
- `event.get('metadata')` in an extractor finds nothing: it reads the field `metadata` INSIDE the metadata. Read
  `event.metadata`.
- `blueprint.set('stone.keyRouting', { source: 'type' })` replaces everything under the key, handlers included.
  Set `stone.keyRouting.source`, `.extractor` and `.strict` one by one.
- `@KeyRouting()` and `@Routing()` together throw `KeyRoutingError` when the app is built.

## HTTP triggers: request bodies

The `-http` adapters read the body by its `Content-Type`. What the client got wrong is the client's error, answered
before your handler runs: invalid JSON is a `400`, a body larger than `stone.http.body.limit` (`100kb` by default)
is a `413`. Neither is a `500`.

```ts
import { StoneApp, defineConfig } from '@stone-js/core'
import { AwsLambdaHttp } from '@stone-js/aws-lambda-http-adapter'
import { Routing, EventHandler, Post } from '@stone-js/router'
import { IncomingHttpEvent } from '@stone-js/http-core'

@EventHandler('/orders')
export class OrderController {
  // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
  @Post('/')
  create (event: IncomingHttpEvent) {
    return { received: event.getBody() }
  }
}

@Routing()
@AwsLambdaHttp()
@StoneApp({ name: 'orders' })
export class Application {}

export const Limits = defineConfig((blueprint) => {
  blueprint.set('stone.http.body.limit', '1kb')
})
```

Google Cloud Functions hands the adapter a body the platform already parsed: `event.getBody()` is that value, and
the text as sent stays on `event.metadata.rawBody` (signature checks).

## Cold start and externals

`run()` builds the blueprint once per process, at cold start; the work per event happens in the handler. Two
consequences:

- A configuration source or any library that does `await import('@aws-sdk/client-ssm')` while the app is configured
  runs BEFORE the entry's top-level `await` settles. Bundled into one file with `inlineDynamicImports`, that
  import resolves to `undefined` and fails with
  `TypeError: Cannot destructure property 'SSMClient' of '(intermediate value)' as it is undefined.`
  The namespace of the inlined module is emitted after the entry's code, so it does not exist yet. Fix: keep the
  SDK OUT of the bundle. With `stone build`, the second pass bundles `dependencies` and `devDependencies`, and
  leaves `peerDependencies` and `optionalDependencies` external: declare the SDK there, make it available next to
  the bundle at run time (`node_modules`, or a layer or runtime that provides it), and start the built
  `dist/server.mjs` once in CI to see this error before production does.

## Testing

`createTestApp()` replaces the adapter with a test adapter. It runs the kernel, so routes, services and error
handlers behave as in production, but it feeds the kernel an event you built and returns an `OutgoingResponse`.
It also empties `stone.adapter.middleware`: middleware you listed in the adapter's `middleware` option (and the
adapter's own event and response middleware) never runs, and a failed invocation does not reject. It cannot tell
you what the platform sees. Middleware registered with `@AdapterMiddleware()` is kept. To test an invocation, run
the real adapter and call the handler the way the runtime does:

```ts
import { stoneApp } from '@stone-js/core'

export async function invoke (rawEvent: unknown, ...modules: unknown[]) {
  const handler = await stoneApp({ modules }).run() as (event: unknown, context: unknown) => Promise<unknown>

  return await handler(rawEvent, {}).then(
    (response) => ({ settled: 'resolved', response }),
    (error) => ({ settled: 'rejected', error })
  )
}
```

Assert on `settled`: a thrown handler must be `rejected`, a reported failure must be `resolved` with the list. Use
`createTestApp` for the domain (routes, services) and `invoke` for what the platform observes (see
`stone-js-testing`). For Google, the handler takes the CloudEvent alone: `handler(cloudEvent)`.

## Known limits

- `@KeyRouting()` with `@KeyHandler()` classes fails when `@StoneApp` is not the last decorator (see the pitfall
  above). The router README and the event-bus README show the working order.
- The externals behaviour above is a build-tool limit, not an app error: nothing in the app can make an inlined
  dynamic import resolve before the entry's top-level `await`. Only the declaration in `package.json` moves the SDK
  out of the bundle.

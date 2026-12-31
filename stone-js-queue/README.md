# Stone.js - Queue

[![npm license](https://img.shields.io/npm/l/@stone-js/queue)](https://opensource.org/licenses/MIT)
[![npm version](https://img.shields.io/npm/v/@stone-js/queue)](https://www.npmjs.com/package/@stone-js/queue)
[![npm downloads](https://img.shields.io/npm/dm/@stone-js/queue)](https://www.npmjs.com/package/@stone-js/queue)
![Maintenance](https://img.shields.io/maintenance/yes/2026)
[![CI](https://github.com/stone-foundation/stone-js-framework/actions/workflows/ci.yml/badge.svg)](https://github.com/stone-foundation/stone-js-framework/actions/workflows/ci.yml)
[![Release](https://github.com/stone-foundation/stone-js-framework/actions/workflows/release.yml/badge.svg)](https://github.com/stone-foundation/stone-js-framework/actions/workflows/release.yml)
[![Quality Gate Status](https://sonarcloud.io/api/project_badges/measure?project=stone-foundation_stone-js-framework&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=stone-foundation_stone-js-framework)
[![Coverage](https://sonarcloud.io/api/project_badges/measure?project=stone-foundation_stone-js-framework&metric=coverage)](https://sonarcloud.io/summary/new_code?id=stone-foundation_stone-js-framework)
[![Security Policy](https://img.shields.io/badge/Security-Policy-blue.svg)](https://github.com/stone-foundation/stone-js-framework/blob/main/SECURITY.md)
[![CodeQL](https://github.com/stone-foundation/stone-js-framework/actions/workflows/github-code-scanning/codeql/badge.svg)](https://github.com/stone-foundation/stone-js-framework/security/code-scanning)
[![Dependabot Status](https://img.shields.io/badge/Dependabot-enabled-brightgreen.svg)](https://github.com/stone-foundation/stone-js-framework/network/updates)
[![Conventional Commits](https://img.shields.io/badge/Conventional%20Commits-1.0.0-yellow.svg)](https://conventionalcommits.org)

**Agnostic job queue for Stone.js.** Dispatch work now or later, process it with a worker, retry with backoff, dead-letter failures. One connection contract, pluggable drivers (memory now, Redis via `ioredis`, provider queues next), a `@JobHandler` decorator, and a `queueManager` injected in the container.

---

## Installation

```bash
npm install @stone-js/queue

# for the Redis connection (optional):
npm install ioredis
```

> Peer dependency: `@stone-js/core`. `ioredis` is an optional peer, imported lazily only when a Redis connection is used.

## Enable it

Declarative (single connection):

```ts
import { StoneApp } from '@stone-js/core'
import { Queue } from '@stone-js/queue'

@Queue({ driver: 'redis', url: 'redis://localhost:6379' })
@StoneApp({ name: 'app' })
export class Application {}
```

`@Queue()` with no argument enables the module with its defaults, an in-memory connection, exactly as registering `queueBlueprint` does; the `driver` is only needed to choose another one.

Imperative / multi-connection via `stone.queue`:

```ts
import { defineConfig } from '@stone-js/core'

export const AppConfig = defineConfig((blueprint) => blueprint.set('stone.queue', {
  default: 'redis',
  connections: [
    { name: 'redis', driver: 'redis', url: 'redis://localhost:6379', prefix: 'jobs' },
    { name: 'sync', driver: 'memory' }
  ]
}))
```

## Dispatch jobs

Inject the default connection (`queue`) or the manager (`queueManager`). The container builds a class by handing
it itself, so a class names what it needs by destructuring its first parameter, never by declaring it as a
parameter property:

```ts
import type { QueueConnection } from '@stone-js/queue'

export class OrderService {
  private readonly queue: QueueConnection

  constructor ({ queue }: { queue: QueueConnection }) {
    this.queue = queue
  }

  async checkout (order: { id: string }) {
    await this.queue.dispatch('send-receipt', { orderId: order.id }, { delay: 5, maxAttempts: 3, backoff: 10 })
  }
}
```

## Handle jobs

```ts
import { JobHandler } from '@stone-js/queue'

@JobHandler('send-receipt')
export class SendReceipt {
  private readonly mailer: Mailer

  constructor ({ mailer }: { mailer: Mailer }) {      // dependency-injected, by name
    this.mailer = mailer
  }

  async handle (payload: { orderId: string }) { await this.mailer.receipt(payload.orderId) }
}
```

One class can handle several jobs, one method each, with `@OnJob` (a name-less `@JobHandler()` marks the class for scanning):

```ts
import { JobHandler, OnJob } from '@stone-js/queue'

@JobHandler()
export class Jobs {
  @OnJob('resize') async resize (payload) { /* … */ }
  @OnJob('purge')  async purge (payload) { /* … */ }
}
```

Register handlers imperatively too: `blueprint.set('stone.queue.handlers', [defineJobHandler('send-receipt', SendReceipt, { isClass: true }) ])`.

## Process jobs

Run the worker in a long-running process (Node). On serverless, the provider adapter invokes per message instead, routing to the same handlers.

```ts
import type { Worker } from '@stone-js/queue'

export class Consumer {
  private readonly worker: Worker

  constructor ({ worker }: { worker: Worker }) {
    this.worker = worker
  }

  async start () { await this.worker.run({ queues: ['default'], sleep: 1000 }) }
}
```

The worker reserves each job, runs its handler, and acknowledges it; on failure it retries with linear backoff up to `maxAttempts`, then dead-letters.

When the store itself fails (a Redis that restarts, a dropped connection) the worker does not stop: it logs the error, waits (the `sleep` interval, doubling for every failure in a row, at most 30 seconds) and asks again. Only `worker.stop()` ends `run()`, and it cuts a wait short.

## Drivers

| driver | backend | notes |
| --- | --- | --- |
| `memory` | in-process | zero-config default; delay, retries, dead-letter; single process |
| `redis` | `ioredis` | shared/reliable; ready LIST + delayed ZSET + processing LIST |
| provider | SQS / Pub/Sub / Azure | coming next, wired to the FaaS adapters |

A connection the shipped drivers do not cover is declared next to the others, with a `factory` instead of a `driver`. It is called on first use with the connection's configuration and the container the connection is built in:

```ts
{ name: 'sqs', factory: (config, container) => new SqsQueue(container.make('sqsClient')) }
```

Declare it in `connections`, not on the manager from a provider: the container is built again for every event, so a factory registered on the manager during one event is gone for the next. A connection with no `driver` is a `memory` one; a connection with neither a known `driver` nor a `factory` is refused with a `QueueError` when the module registers.

## Documentation

See the [official documentation](https://stonejs.dev/docs/extensions/queue) for the full guide.

## License

[MIT](./LICENSE)

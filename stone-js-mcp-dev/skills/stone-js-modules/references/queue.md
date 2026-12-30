# Queue (`@stone-js/queue`)

Dispatch work now or later, process it with a worker, retry with backoff, dead-letter what keeps
failing. Injected names: `queue` (the default connection), `queueManager`, `worker`, `jobRegistry`.
A job handler is a class, a factory or a function, registered by job name.

## Activate

Decorator form (`@StoneApp` on the last line of the stack):

```ts
import { StoneApp } from '@stone-js/core'
import { Queue } from '@stone-js/queue'

@Queue({ driver: 'memory' })
@StoneApp({ name: 'shop' })
export class Application {}
```

Blueprint form, same module, same `stone.queue` keys, with the handler in its three forms (JavaScript).
A class or factory handler is resolved by the container, so it is also registered as a service. A
factory service is bound under its alias: name that alias as the handler's module.

```js
import { defineConfig, defineService, defineStoneApp } from '@stone-js/core'
import { queueBlueprint, defineJobHandler } from '@stone-js/queue'

export const done = []

export class ByClass {
  constructor ({ blueprint }) { this.app = blueprint.get('stone.name') }
  async handle (payload) { done.push(`class:${payload.id}@${this.app}`) }
}
export const byFactory = ({ blueprint }) => ({ handle: async (payload) => { done.push(`factory:${payload.id}@${blueprint.get('stone.name')}`) } })
export const byFunction = async (payload) => { done.push(`function:${payload.id}`) }

export const BlueprintApplication = defineStoneApp({ name: 'shop' }, [queueBlueprint])
export const ByClassService = defineService(ByClass, { isClass: true, alias: 'byClass' })
export const ByFactoryService = defineService(byFactory, { isFactory: true, alias: 'byFactory' })
export const QueueConfig = defineConfig((blueprint) => blueprint.set('stone.queue', {
  default: 'jobs',
  connections: [{ name: 'jobs', driver: 'memory' }],
  handlers: [
    defineJobHandler('by-class', ByClass, { isClass: true }),
    defineJobHandler('by-factory', 'byFactory', { isFactory: true }),
    defineJobHandler('by-function', byFunction)
  ]
}))
```

## Example

An order endpoint queues a receipt; a worker tick processes it, retries a flaky job and dead-letters
one that never works.

```ts
import { StoneApp } from '@stone-js/core'
import { EventHandler, Post, Routing } from '@stone-js/router'
import { JobHandler, OnJob, Queue, type Job, type QueueConnection, type Worker } from '@stone-js/queue'
import type { IncomingHttpEvent } from '@stone-js/http-core'

export const receipts: string[] = []

@Queue({ driver: 'memory' })
@Routing()
@StoneApp({ name: 'shop' })
export class Application {}

@JobHandler('send-receipt')
export class SendReceipt {
  async handle (payload: { orderId: string }, job: Job) {
    if (payload.orderId === 'flaky' && job.attempts < 2) { throw new Error('mail provider down') }
    if (payload.orderId === 'doomed') { throw new Error('bad address') }
    receipts.push(`${payload.orderId}#${job.attempts}`)
  }
}

// One class, one method per job name: a name-less @JobHandler() plus @OnJob.
@JobHandler()
export class Housekeeping {
  // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
  @OnJob('purge')
  async purge () { receipts.push('purged') }
}

@EventHandler('/orders')
export class OrderController {
  private readonly queue: QueueConnection
  private readonly worker: Worker

  constructor ({ queue, worker }: { queue: QueueConnection, worker: Worker }) {
    this.queue = queue
    this.worker = worker
  }

  // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
  @Post('/')
  async create (event: IncomingHttpEvent) {
    const { id } = event.getBody<{ id: string }>({ id: '' })
    await this.queue.dispatch('send-receipt', { orderId: id }, { maxAttempts: 3, backoff: 0 })
    return { queued: true }
  }

  // A tick. A long-running process calls `worker.run({ queues: ['default'] })` instead.
  // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
  @Post('/tick')
  async tick () { return { processed: await this.worker.drain() } }
}
```

- `dispatch(name, payload, { delay, maxAttempts, backoff, queue })` and `later(delay, name, payload)`: delays are SECONDS.
- A job gets `maxAttempts: 1` by default: it is NOT retried unless you ask. Backoff is `backoff * attempts` seconds.
- The handler receives `(payload, job)`. A job that throws is released for retry, then dead-lettered after `maxAttempts`.

## Configuration (`stone.queue`)

| Key | Meaning |
|---|---|
| `default` | Connection injected as `queue`. Defaults to `memory`. |
| `connections[]` | `{ name, driver, prefix, defaultQueue, ...driverOptions }`. `memory` always exists. |
| `handlers[]` | `{ name, module, isClass?, isFactory?, action? }`; `defineJobHandler(name, handler, options)` builds one. |

| Driver | Backing | Use it for |
|---|---|---|
| `memory` | the process | tests, one long-running server |
| `redis` | `ioredis` (`url`, `client`, `options`) | any deployment that loses processes: workers, several instances |
| `factory: () => connection` | your own store | the queue a platform already gives you |

## Pitfalls

- **Symptom:** a job vanishes: no error, no log, and its work never happened.
  **Cause:** `QueueError: No handler registered for job "x".` (or any error the handler throws) is caught by the worker. With the default `maxAttempts: 1` the job goes straight to the dead-letter set.
  **Fix:** register the handler under the exact job name, pass `maxAttempts` (and `backoff`) when a retry makes sense, and read the dead letters (`MemoryQueue#failedJobs()`, or the Redis failed list).
- **Symptom:** `ContainerError: Failed to resolve binding: Failed to resolve a binding with a key of type string with a value of 'queue' from the service container.`
  **Cause:** the provider builds every job handler BEFORE it binds `queue`, `queueManager` and `worker`, so a handler that destructures one of them in its constructor cannot be built.
  **Fix:** take the container whole and read the service when the job runs: `constructor (container) { this.container = container }`, then `this.container.queue.dispatch(...)` inside `handle`.
- **Symptom:** `QueueError: Unknown queue driver "sqs" for connection "sqs".`
  **Cause:** only `memory` and `redis` ship.
  **Fix:** one of those, or `{ name, factory: () => yourConnection }`.
- **Symptom:** a name-less `@JobHandler()` class handles nothing.
  **Cause:** without a name the class only carries `@OnJob('...')` methods.
  **Fix:** add `@OnJob('job-name')` on a method, or give `@JobHandler('job-name')` a `handle` method.
- **Symptom:** a dispatched job is lost after a restart, or never seen by the other instance.
  **Cause:** the `memory` connection is the process.
  **Fix:** `redis` (or your own connection) wherever the producer and the worker are not one long-lived process. The services are rebuilt per event: the JOBS live in the connection.
- **Symptom:** in tests, jobs from an earlier test are still queued.
  **Cause:** memory connections are kept by name for the whole process.
  **Fix:** `await queueManager.connection().clear()` in `beforeEach` (`QueueManager.getInstance()?.connection().clear()`).

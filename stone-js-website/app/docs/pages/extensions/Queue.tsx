import { JSX } from 'react'
import { Code, CodeTabs } from '../../components/Code'
import { siblings } from '../../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, H3, Callout, Principle, PropsTable, SeeAlso, Pager } from '../../components/content'

const PATH = '/docs/extensions/queue'

const DECL = `
import { StoneApp } from '@stone-js/core'
import { Queue } from '@stone-js/queue'

@Queue({ driver: 'redis', url: 'redis://localhost:6379' })
@StoneApp({ name: 'app' })
export class Application {}
`

const IMP = `
import { defineConfig, defineStoneApp } from '@stone-js/core'
import { queueBlueprint } from '@stone-js/queue'

// Enable the module on the manifest, exactly where the decorator sits
export const App = defineStoneApp({ name: 'app' }, [queueBlueprint])

// Then configure it
export const AppConfig = defineConfig((blueprint) => {
  blueprint.set('stone.queue', {
    default: 'redis',
    connections: [
      { name: 'redis', driver: 'redis', url: 'redis://localhost:6379', prefix: 'jobs' },
      { name: 'sync', driver: 'memory' }
    ]
  })
})
`

const HANDLE_DECL = `
import { JobHandler } from '@stone-js/queue'

@JobHandler('send-receipt')
export class SendReceipt {
  private readonly mailer: Mailer

  constructor ({ mailer }: { mailer: Mailer }) { this.mailer = mailer }   // dependency-injected

  async handle (payload: { orderId: string }) {
    await this.mailer.receipt(payload.orderId)
  }
}
`

const HANDLE_IMP = `
import { defineConfig, defineService } from '@stone-js/core'
import { defineJobHandler } from '@stone-js/queue'

export class SendReceipt {
  private readonly mailer: Mailer

  constructor ({ mailer }: { mailer: Mailer }) { this.mailer = mailer }   // dependency-injected

  async handle (payload: { orderId: string }) {
    await this.mailer.receipt(payload.orderId)
  }
}

// A class handler is a service, built by the container.
export const SendReceiptService = defineService(SendReceipt, { isClass: true, alias: 'sendReceipt' })

export const AppConfig = defineConfig((blueprint) => {
  blueprint.add('stone.queue.handlers', [
    defineJobHandler('send-receipt', SendReceipt, { isClass: true })
  ])
})
`

const JOBS_DECL = `
import { JobHandler, OnJob } from '@stone-js/queue'

@JobHandler()
export class Jobs {
  @OnJob('resize') async resize (payload: { file: string }) { /* … */ }
  @OnJob('purge')  async purge (payload: { file: string }) { /* … */ }
}
`

const JOBS_IMP = `
import { defineConfig, defineService } from '@stone-js/core'
import { defineJobHandler } from '@stone-js/queue'

export class Jobs {
  async resize (payload: { file: string }) { /* … */ }
  async purge (payload: { file: string }) { /* … */ }
}

// A class handler is a service, built by the container.
export const JobsService = defineService(Jobs, { isClass: true, alias: 'jobs' })

// One job per method: the name of the job, the class, and the method that handles it.
export const AppConfig = defineConfig((blueprint) => {
  blueprint.add('stone.queue.handlers', [
    defineJobHandler('resize', Jobs, { isClass: true, action: 'resize' }),
    defineJobHandler('purge', Jobs, { isClass: true, action: 'purge' })
  ])
})
`

/**
 * Extensions: Queue.
 */
@Page(PATH, { layout: 'docs' })
export class Queue implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'Queue',
      description: 'Agnostic job queue: dispatch now or later, process with a worker, retry with backoff. Memory and Redis drivers, @JobHandler, and a queue injected in the container.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Extensions' title='Queue' />
        <Lead>
          Push slow work off the request path. <code>@stone-js/queue</code> lets you
          <code> dispatch</code> a job now or later, process it with a worker, and retry it with
          backoff, over a memory queue (zero-config) or Redis. Dispatch is injected as
          <code> queue</code>; handlers are plain, dependency-injected classes.
        </Lead>

        <H2>Install</H2>
        <Code file='terminal' lang='bash'>{`npm i @stone-js/queue
npm i ioredis   # only for the Redis connection`}</Code>

        <H2>Enable it</H2>
        <Principle
          principle={
            <p>
              A request should return as soon as the user's intent is captured. The work it triggers,
              emails, thumbnails, webhooks, belongs on a queue, not in the response.
            </p>
          }
          incarnation={
            <p>
              One <code>QueueConnection</code> contract backs every driver. The provider binds the
              manager as <code>queueManager</code>, the default connection as <code>queue</code>, the
              handler registry, and a <code>worker</code>.
            </p>
          }
        />
        <CodeTabs file='app/Application.ts' decl={DECL} imp={IMP} />

        <H3>Dispatch</H3>
        <Code file='app/OrderService.ts'>{`import { QueueConnection } from '@stone-js/queue'

export class OrderService {
  private readonly queue: QueueConnection

  constructor ({ queue }: { queue: QueueConnection }) { this.queue = queue }

  async checkout (order) {
    // returns immediately; the receipt is sent by a worker
    await this.queue.dispatch('send-receipt', { orderId: order.id }, { delay: 5, maxAttempts: 3, backoff: 10 })
  }
}`}</Code>

        <H3>Handle</H3>
        <CodeTabs file='app/SendReceipt.ts' decl={HANDLE_DECL} imp={HANDLE_IMP} />
        <p>
          One class can also handle several jobs, one method each, with <code>@OnJob</code> (a
          name-less <code>@JobHandler()</code> marks the class for scanning):
        </p>
        <CodeTabs file='app/Jobs.ts' decl={JOBS_DECL} imp={JOBS_IMP} />

        <H3>Process</H3>
        <p>
          Run the worker in a long-running process. It reserves each job, runs its handler and acks
          it; on failure it retries with linear backoff up to <code>maxAttempts</code>, then
          dead-letters.
        </p>
        <Code file='app/Consumer.ts'>{`import { Worker } from '@stone-js/queue'

export class Consumer {
  private readonly worker: Worker

  constructor ({ worker }: { worker: Worker }) { this.worker = worker }

  async start () { await this.worker.run({ queues: ['default'], sleep: 1000 }) }
}`}</Code>
        <Callout kind='note' title='Serverless needs no worker'>
          On FaaS there is no long-running worker: the provider queue adapter (SQS, Pub/Sub, Azure)
          invokes your function per message and routes to the same handlers. The Node worker is for
          long-running processes.
        </Callout>

        <H2>Drivers</H2>
        <PropsTable nameHeader='driver' rows={[
          { name: 'memory', type: 'built-in', desc: 'In-process, with delay, retries and a dead-letter list. Zero-config default; single process.' },
          { name: 'redis', type: 'ioredis', desc: 'Shared and reliable: ready LIST + delayed ZSET + processing LIST (crash-safe reservation).' },
          { name: 'provider', type: 'coming next', desc: 'SQS, Pub/Sub, Azure Storage Queue, wired to the FaaS adapters.' }
        ]} />

        <SeeAlso links={[
          { title: 'Cache', path: '/docs/extensions/cache' },
          { title: 'Service container & DI', path: '/docs/foundations/container' },
          { title: 'Edge & Serverless context', path: '/docs/contexts/edge' }
        ]} />
        <Pager {...siblings(PATH)} />
      </>
    )
  }
}

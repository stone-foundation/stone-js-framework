import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig, IncomingEvent, stoneApp, type IBlueprint } from '@stone-js/core'
import { CacheManager } from '@stone-js/cache'
import { MemoryBroadcaster, type RealtimeMessage } from '@stone-js/realtime'
import { MemoryQueue, QueueManager } from '@stone-js/queue'
import { EventBusManager, type MemoryEventBus } from '@stone-js/event-bus'
import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { codeUnder, runSnippet, skillBlocks, skillFile } from './skillSnippets'

/**
 * The recipes of the `stone-js-modules` skill, run.
 *
 * Every example is read from the reference file of its module (this test keeps no copy), compiled the
 * way a build compiles it and booted in a real application with `createTestApp`: the kernel, the
 * router, the container and the module are the real ones. The measured pitfalls are replayed too, and
 * the message each one quotes must appear in the reference, so the text cannot drift from the code.
 */

type App = Awaited<ReturnType<typeof createTestApp>>

// The kernel reports every error it answers (a 404, a 429) on the console: the tests below answer many on purpose.
beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}) })
afterEach(() => { vi.restoreAllMocks() })

const reference = (name: string): string => `stone-js-modules/references/${name}.md`

/** The example of a reference, run. The example is ONE block, so what it imports is declared once. */
const example = async (name: string): Promise<Record<string, any>> =>
  await runSnippet(codeUnder(reference(name), 'Example').join('\n'))

/** What the blocks of a section export, run in order. */
const section = async (name: string, heading: string, lang: 'ts' | 'js' = 'ts'): Promise<Record<string, any>> =>
  Object.assign({}, ...await Promise.all(codeUnder(reference(name), heading, lang).map(async (code) => await runSnippet(code))))

/** The classes an example exports, minus the application: the pieces a test boots beside another application. */
const pieces = (exported: Record<string, any>): any[] =>
  Object.entries(exported).filter(([name, value]) => name !== 'Application' && typeof value === 'function').map(([, value]) => value)

/** A request answered by the real kernel: the status is a 200 when nothing refused it. */
const call = async (app: App, method: string, url: string, body?: Record<string, unknown>, headers?: Record<string, string>): Promise<{ status: number, body: any }> => {
  const response: any = await app.send(makeIncomingHttpEvent({ method, url, body, headers }))
  return { status: response.statusCode ?? 200, body: response.json() }
}

/** The message of what a request threw, or `undefined` when it answered. */
const failure = async (app: App, url: string): Promise<string | undefined> =>
  await call(app, 'GET', url).then(() => undefined, (error: Error) => `${error.name}: ${error.message}`)

/** The message of what the FIRST event throws: providers register when the kernel initialises, on the first event. */
const firstEventFailure = async (modules: unknown[], event: IncomingEvent): Promise<string | undefined> => {
  const app = await createTestApp({ modules: modules as any[], envFile: false })
  return await app.send(event).then(() => undefined, (error: Error) => `${error.name}: ${error.message}`)
}

/** The pitfalls quote the real message: the reference must still contain what the code answers. */
const quoted = (name: string, text: string): void => { expect(skillFile(reference(name))).toContain(text) }

describe('cache', () => {
  beforeEach(async () => { await CacheManager.getInstance()?.store().clear() })

  it('the decorators cache across events and a tag eviction recomputes', async () => {
    const exported = await example('cache')
    const app = await createTestApp({ modules: [exported.Application, ...pieces(exported)], envFile: false })

    expect((await call(app, 'GET', '/reports/2026')).body).toEqual({ year: '2026', total: 1234, views: 1 })
    expect((await call(app, 'GET', '/reports/2026')).body).toEqual({ year: '2026', total: 1234, views: 2 })
    expect(exported.computed).toEqual(['2026'])

    await call(app, 'POST', '/reports/rebuild')
    await call(app, 'GET', '/reports/2026')
    expect(exported.computed).toEqual(['2026', '2026'])
  })

  it('a memory store outlives the application: a second app sees what the first cached', async () => {
    const exported = await example('cache')
    const first = await createTestApp({ modules: [exported.Application, ...pieces(exported)], envFile: false })
    await call(first, 'GET', '/reports/2030')
    const second = await createTestApp({ modules: [exported.Application, ...pieces(exported)], envFile: false })

    await call(second, 'GET', '/reports/2030')

    expect(exported.computed).toEqual(['2030'])
    quoted('cache', 'a memory store is kept by name for the whole process')
  })

  it('the blueprint form enables the same module with the same keys', async () => {
    const exported = await example('cache')
    const { BlueprintApplication, CacheConfig } = await section('cache', 'Activate', 'js')
    const app = await createTestApp({ modules: [BlueprintApplication, CacheConfig, ...pieces(exported)], envFile: false })

    await call(app, 'GET', '/reports/2027')
    await call(app, 'GET', '/reports/2027')

    expect(exported.computed).toEqual(['2027'])
    expect(CacheManager.getInstance()?.store().name).toBe('ram')
  })

  it('a class that declares the store as a positional parameter cannot use it', async () => {
    const { Application } = await example('cache')
    const { Bad } = await runSnippet(`
      import { EventHandler, Get } from '@stone-js/router'
      @EventHandler('/bad')
      export class Bad {
        constructor (private readonly cache: any) {}
        @Get('/')
        async show () { return await this.cache.remember('k', () => 1) }
      }
    `)
    const app = await createTestApp({ modules: [Application, Bad], envFile: false })

    expect(await failure(app, '/bad')).toBe('IntegrationError: The error handler for ContainerError is not provided.')
    quoted('cache', "Failed to resolve a binding with a key of type string with a value of 'remember' from the service container.")
  })

  it('an unknown driver fails the first event, a missing alias fails the handler', async () => {
    const { Application, ReportController } = await example('cache')
    const { Bad } = await runSnippet(`
      import { StoneApp } from '@stone-js/core'
      import { Routing } from '@stone-js/router'
      import { Cache } from '@stone-js/cache'
      @StoneApp({ name: 'bad' })
      @Cache({ driver: 'redis2' })
      @Routing()
      export class Bad {}
    `)
    const unknown = await createTestApp({ modules: [Bad, ReportController], envFile: false })

    expect(await failure(unknown, '/reports/1')).toBe('CacheError: Unknown cache driver "redis2" for store "redis2".')
    quoted('cache', 'CacheError: Unknown cache driver "redis2" for store "redis2".')

    const { Orphan } = await runSnippet(`
      import { Service } from '@stone-js/core'
      @Service()
      export class Orphan { async monthly () { return 1 } }
    `)
    const { OrphanController } = await runSnippet(`
      import { EventHandler, Get } from '@stone-js/router'
      @EventHandler('/orphans')
      export class OrphanController {
        private readonly reports: any
        constructor ({ reportService }: any) { this.reports = reportService }
        @Get('/')
        async show () { return await this.reports.monthly() }
      }
    `)
    const app = await createTestApp({ modules: [Application, Orphan, OrphanController], envFile: false })

    expect(await failure(app, '/orphans')).toBe('IntegrationError: The error handler for ContainerError is not provided.')
    quoted('cache', "Failed to resolve a binding with a key of type string with a value of 'reportService' from the service container.")
  })
})

/** A logger that keeps what it is told, plugged in where the application plugs its own (`stone.logger.resolver`). */
const recordingLogger = (): { blueprint: any, warnings: string[], errors: string[] } => {
  const warnings: string[] = []
  const errors: string[] = []
  const silent = (): void => {}
  const logger = { warn: (message: string) => { warnings.push(message) }, error: (message: string) => { errors.push(message) }, debug: silent, info: silent, log: silent, trace: silent }
  return { warnings, errors, blueprint: { stone: { logger: { level: 'warn', resolver: () => logger } } } }
}

/** The outgoing response of a request, to read its headers. */
const respond = async (app: App, method: string, url: string, init: { body?: Record<string, unknown>, headers?: Record<string, string> } = {}): Promise<any> =>
  await app.send(makeIncomingHttpEvent({ method, url, ...init }))

describe('rate-limit', () => {
  it('throttles the mailbox, not the address, and answers 429 with Retry-After', async () => {
    const exported = await example('rate-limit')
    const app = await createTestApp({ modules: [exported.Application, ...pieces(exported)], envFile: false })
    const code = async (email: string): Promise<any> => await respond(app, 'POST', '/auth/code', { body: { email } })

    const first = await code('ada@rl-example.test')
    expect(first.statusCode).toBe(200)
    expect(first.getHeader('RateLimit-Limit')).toBe('2')
    expect(first.getHeader('RateLimit-Remaining')).toBe('1')
    expect((await code('ada@rl-example.test')).statusCode).toBe(200)

    const refused = await code('ada@rl-example.test')
    expect(refused.statusCode).toBe(429)
    expect(Number(refused.getHeader('Retry-After'))).toBeGreaterThan(0)

    // Same address, another mailbox: the subject owns the budget.
    expect((await code('grace@rl-example.test')).statusCode).toBe(200)
  })

  it('a scope makes the group rule one ceiling per user, and `principal` says who the user is', async () => {
    const exported = await example('rate-limit')
    const app = await createTestApp({ modules: [exported.Application, ...pieces(exported)], envFile: false })
    const as = async (user: string, method: string): Promise<number> =>
      (await respond(app, method, '/notes', { headers: { 'x-user': user } })).statusCode

    expect([await as('alice', 'GET'), await as('alice', 'POST'), await as('alice', 'GET')]).toEqual([200, 201, 200])
    expect(await as('alice', 'POST')).toBe(429)
    expect(await as('bob', 'GET')).toBe(200)
  })

  it('the blueprint form enables the same module', async () => {
    const exported = await example('rate-limit')
    const { BlueprintApplication, RateLimitConfig } = await section('rate-limit', 'Activate', 'js')
    const { Application: _, Principal, ...handlers } = exported
    const app = await createTestApp({ modules: [BlueprintApplication, RateLimitConfig, Principal, ...pieces(handlers)], envFile: false })
    const code = async (): Promise<number> => (await respond(app, 'POST', '/auth/code', { body: { email: 'blueprint@rl-example.test' } })).statusCode

    expect([await code(), await code(), await code()]).toEqual([200, 200, 429])
  })

  it('without `scope`, a group rule counts per child route; without `by`, the address is throttled and a warning says so', async () => {
    const { Application } = await example('rate-limit')
    const { Group, Bare } = await runSnippet(`
      import { EventHandler, Get, Post } from '@stone-js/router'
      @EventHandler('/group', { rateLimit: { max: 1, window: 60, by: 'address' } })
      export class Group {
        @Get('/a') a () { return 'a' }
        @Get('/b') b () { return 'b' }
      }
      @EventHandler('/bare')
      export class Bare {
        @Post('/', { rateLimit: { max: 1, window: 60 } as any }) once () { return 'once' }
      }
    `)
    const { blueprint, warnings } = recordingLogger()
    const app = await createTestApp({ modules: [Application, Group, Bare], envFile: false, blueprint })

    expect([(await respond(app, 'GET', '/group/a')).statusCode, (await respond(app, 'GET', '/group/b')).statusCode]).toEqual([200, 200])
    expect([(await respond(app, 'POST', '/bare')).statusCode, (await respond(app, 'POST', '/bare')).statusCode]).toEqual([200, 429])
    expect(warnings).toContain('Rate limit rule declares no `by`, so it is counted on the caller address. Name the subject it should belong to, or write `by: \'address\'` to say you meant it.')
    quoted('rate-limit', 'Rate limit rule declares no `by`, so it is counted on the caller address.')
  })

  it('`by: "user"` with nobody resolved falls back to the address at ten times the limit, and warns', async () => {
    const { Application } = await example('rate-limit')
    const { Quiet } = await runSnippet(`
      import { EventHandler, Get } from '@stone-js/router'
      @EventHandler('/quiet')
      export class Quiet {
        @Get('/', { rateLimit: { max: 1, window: 60, by: 'user' } }) read () { return 'read' }
      }
    `)
    const { blueprint, warnings } = recordingLogger()
    const app = await createTestApp({ modules: [Application, Quiet], envFile: false, blueprint })

    const statuses: number[] = []
    for (let i = 0; i < 11; i++) { statuses.push((await respond(app, 'GET', '/quiet')).statusCode) }

    expect(statuses.slice(0, 10)).toEqual(Array(10).fill(200))
    expect(statuses[10]).toBe(429)
    expect(warnings).toContain('Rate limit rule names a subject the request does not carry, falling back to the address bucket')
    quoted('rate-limit', 'Rate limit rule names a subject the request does not carry, falling back to the address bucket')
  })

  it('a handler that returns a plain value carries no RateLimit headers', async () => {
    const { Application } = await example('rate-limit')
    const { Plain } = await runSnippet(`
      import { EventHandler, Get } from '@stone-js/router'
      @EventHandler('/plain')
      export class Plain {
        @Get('/', { rateLimit: { max: 5, window: 60, by: 'address' } }) read () { return { ok: true } }
      }
    `)
    const app = await createTestApp({ modules: [Application, Plain], envFile: false })

    expect((await respond(app, 'GET', '/plain')).getHeader('RateLimit-Limit')).toBeUndefined()
  })
})

/** An event as a transport hands it to the kernel: the key routes it, the connection rides on the metadata. */
const keyed = (key: string, detail?: unknown): IncomingEvent =>
  IncomingEvent.create({ metadata: { 'detail-type': key, detail, connection: { id: 'c1' } }, source: { rawEvent: {}, rawContext: {}, platform: 'test' } as any })

describe('realtime', () => {
  let heard: Array<RealtimeMessage<unknown>>
  let stop: () => void

  beforeEach(() => {
    heard = []
    stop = MemoryBroadcaster.create({ name: 'memory' }).on('room:1', (message) => { heard.push(message) })
  })
  afterEach(() => { stop() })

  it('a gateway answers connect and a channel event, and re-broadcasts through `realtime`', async () => {
    const exported = await example('realtime')
    const app = await createTestApp({ modules: [exported.Application, exported.Chat], envFile: false })

    await app.send(keyed('connect'))
    const answer: any = await app.send(keyed('event:room:1:message', { text: 'hi' }))

    expect(exported.joined).toEqual(['c1'])
    expect(answer.content).toEqual({ delivered: true })
    expect(heard).toEqual([{ channel: 'room:1', event: 'message', payload: { text: 'hi', from: 'c1' } }])
  })

  it('the blueprint form routes the same key to a class registered as a service', async () => {
    const { BlueprintApplication, GreeterService, GreeterRoutes } = await section('realtime', 'Activate', 'js')
    const app = await createTestApp({ modules: [BlueprintApplication, GreeterService, GreeterRoutes], envFile: false })

    const answer: any = await app.send(keyed('event:room:1:message', { text: 'hi' }))

    expect(answer.content).toEqual({ delivered: true })
    expect(heard).toEqual([{ channel: 'room:1', event: 'message', payload: { text: 'hi', greeted: true } }])
  })

  it('an unmatched key is ignored unless the key router is strict', async () => {
    const { Chat } = await example('realtime')
    const { Lenient, Strict } = await runSnippet(`
      import { StoneApp } from '@stone-js/core'
      import { KeyRouting } from '@stone-js/router'
      import { Realtime } from '@stone-js/realtime'
      @Realtime({ driver: 'memory' })
      @StoneApp({ name: 'lenient' })
      export class Lenient {}
      @KeyRouting({ strict: true })
      @Realtime({ driver: 'memory' })
      @StoneApp({ name: 'strict' })
      export class Strict {}
    `)

    const lenient: any = await (await createTestApp({ modules: [Lenient, Chat], envFile: false })).send(keyed('event:room:2:message', { text: 'x' }))
    expect(lenient.content).toBeUndefined()
    expect(heard).toEqual([])

    expect(await firstEventFailure([Strict, Chat], keyed('event:room:2:message'))).toBe('IntegrationError: The error handler for KeyRoutingError is not provided.')
    quoted('realtime', 'KeyRoutingError: No handler registered for key "event:room:2:message".')
  })

  it('the stack order decides the provider order: @StoneApp last, @Realtime below @KeyRouting', async () => {
    const { Chat } = await example('realtime')
    const { Good, StoneOnTop, RealtimeOnTop } = await runSnippet(`
      import { StoneApp } from '@stone-js/core'
      import { KeyRouting } from '@stone-js/router'
      import { Realtime } from '@stone-js/realtime'
      @KeyRouting()
      @Realtime({ driver: 'memory' })
      @StoneApp({ name: 'good' })
      export class Good {}
      @StoneApp({ name: 'top' })
      @KeyRouting()
      @Realtime({ driver: 'memory' })
      export class StoneOnTop {}
      @Realtime({ driver: 'memory' })
      @KeyRouting()
      @StoneApp({ name: 'rt-top' })
      export class RealtimeOnTop {}
    `)

    expect(await firstEventFailure([Good, Chat], keyed('connect'))).toBeUndefined()
    expect(await firstEventFailure([StoneOnTop, Chat], keyed('connect'))).toBe('ContainerError: Failed to resolve a binding with a key of [Function: Chat] from the service container.')
    quoted('realtime', 'ContainerError: Failed to resolve a binding with a key of [Function: Chat] from the service container.')
    expect(await firstEventFailure([RealtimeOnTop, Chat], keyed('connect'))).toBe("ContainerError: Failed to resolve binding: Failed to resolve a binding with a key of type string with a value of 'realtime' from the service container.")
    quoted('realtime', "ContainerError: Failed to resolve binding: Failed to resolve a binding with a key of type string with a value of 'realtime' from the service container.")
  })

  it('a gateway and the full router cannot be one application, and an unknown driver is refused', async () => {
    const { Chat } = await example('realtime')
    const { Both, Nats } = await runSnippet(`
      import { StoneApp } from '@stone-js/core'
      import { Routing } from '@stone-js/router'
      import { Realtime } from '@stone-js/realtime'
      @Routing()
      @Realtime({ driver: 'memory' })
      @StoneApp({ name: 'both' })
      export class Both {}
      @Realtime({ driver: 'nats' })
      @StoneApp({ name: 'nats' })
      export class Nats {}
    `)

    // Refused while the blueprint is built, before any event.
    await expect(createTestApp({ modules: [Both, Chat], envFile: false })).rejects.toThrow('`@KeyRouting()` and `@Routing()` are mutually exclusive: both provide the kernel event handler. Use one.')
    quoted('realtime', '`@KeyRouting()` and `@Routing()` are mutually exclusive: both provide the kernel event handler. Use one.')

    expect(await firstEventFailure([Nats, Chat], keyed('connect'))).toBe('RealtimeError: Unknown realtime driver "nats" for connection "nats".')
    quoted('realtime', 'RealtimeError: Unknown realtime driver "nats" for connection "nats".')
  })

  it('an HTTP service that asks for `realtime` emits on the channel', async () => {
    const { Application, OrderController } = await runSnippet(`
      import { StoneApp } from '@stone-js/core'
      import { EventHandler, Post, Routing } from '@stone-js/router'
      import { Realtime, type Broadcaster } from '@stone-js/realtime'
      @Routing()
      @Realtime({ driver: 'memory' })
      @StoneApp({ name: 'orders' })
      export class Application {}
      @EventHandler('/orders')
      export class OrderController {
        constructor (private readonly deps: { realtime: Broadcaster }) {}
        @Post('/:id/ship')
        async ship (event: any) { await this.deps.realtime.to('room:1').emit('shipped', { id: event.getParam('id') }); return { shipped: true } }
      }
    `)
    const app = await createTestApp({ modules: [Application, OrderController], envFile: false })

    await call(app, 'POST', '/orders/7/ship')

    expect(heard).toEqual([{ channel: 'room:1', event: 'shipped', payload: { id: '7' } }])
  })
})

describe('queue', () => {
  beforeEach(async () => { await QueueManager.getInstance()?.connection().clear() })

  it('an endpoint queues work, a worker tick does it, a flaky job is retried, a doomed one is dead-lettered', async () => {
    const exported = await example('queue')
    const app = await createTestApp({ modules: [exported.Application, ...pieces(exported)], envFile: false })

    expect((await call(app, 'POST', '/orders', { id: 'o1' })).body).toEqual({ queued: true })
    expect(exported.receipts).toEqual([])
    expect((await call(app, 'POST', '/orders/tick')).body).toEqual({ processed: 1 })
    expect(exported.receipts).toEqual(['o1#1'])

    await call(app, 'POST', '/orders', { id: 'flaky' })
    expect((await call(app, 'POST', '/orders/tick')).body).toEqual({ processed: 2 })
    expect(exported.receipts).toEqual(['o1#1', 'flaky#2'])

    await call(app, 'POST', '/orders', { id: 'doomed' })
    expect((await call(app, 'POST', '/orders/tick')).body).toEqual({ processed: 3 })
    const dead = (QueueManager.getInstance()?.connection() as MemoryQueue).failedJobs()
    expect(dead.map((job) => [job.payload, job.attempts])).toEqual([[{ orderId: 'doomed' }, 3]])
  })

  it('an @OnJob method handles its job name', async () => {
    const exported = await example('queue')
    const app = await createTestApp({ modules: [exported.Application, ...pieces(exported)], envFile: false })

    await call(app, 'POST', '/orders/tick')
    await QueueManager.getInstance()?.connection().dispatch('purge', {})
    expect((await call(app, 'POST', '/orders/tick')).body).toEqual({ processed: 1 })

    expect(exported.receipts).toEqual(['purged'])
  })

  it('the blueprint form registers the three handler forms under the same job names', async () => {
    const { BlueprintApplication, ByClassService, ByFactoryService, QueueConfig, done } = await section('queue', 'Activate', 'js')
    const { Dispatcher } = await runSnippet(`
      import { EventHandler, Post } from '@stone-js/router'
      @EventHandler('/jobs')
      export class Dispatcher {
        constructor (private readonly deps: any) {}
        @Post('/') async run () {
          for (const name of ['by-class', 'by-factory', 'by-function']) { await this.deps.queue.dispatch(name, { id: '1' }) }
          return { processed: await this.deps.worker.drain() }
        }
      }
    `)
    const { routerBlueprint } = await import('@stone-js/router')
    const app = await createTestApp({ modules: [BlueprintApplication, routerBlueprint, ByClassService, ByFactoryService, QueueConfig, Dispatcher], envFile: false })

    expect((await call(app, 'POST', '/jobs')).body).toEqual({ processed: 3 })
    expect(done).toEqual(['class:1@shop', 'factory:1@shop', 'function:1'])
  })

  it('an unknown job name is dead-lettered without an error, and an unknown driver is refused', async () => {
    const exported = await example('queue')
    const app = await createTestApp({ modules: [exported.Application, ...pieces(exported)], envFile: false })

    await call(app, 'POST', '/orders/tick')
    const connection = QueueManager.getInstance()?.connection() as MemoryQueue
    await connection.dispatch('nobody-handles-this', {})
    expect((await call(app, 'POST', '/orders/tick')).body).toEqual({ processed: 1 })
    expect(connection.failedJobs().map((job) => job.name)).toEqual(['nobody-handles-this'])

    const { Sqs } = await runSnippet(`
      import { StoneApp } from '@stone-js/core'
      import { Routing } from '@stone-js/router'
      import { Queue } from '@stone-js/queue'
      @Queue({ driver: 'sqs' })
      @Routing()
      @StoneApp({ name: 'sqs' })
      export class Sqs {}
    `)
    expect(await firstEventFailure([Sqs], IncomingEvent.create({ metadata: {}, source: { rawEvent: {}, rawContext: {}, platform: 'test' } as any })))
      .toBe('QueueError: Unknown queue driver "sqs" for connection "sqs".')
    quoted('queue', 'QueueError: Unknown queue driver "sqs" for connection "sqs".')
    quoted('queue', 'QueueError: No handler registered for job "x".')
  })

  it('a job handler cannot destructure `queue` in its constructor, but can read it from the container when the job runs', async () => {
    const { Application } = await example('queue')
    const { Eager, Lazy, chained } = await runSnippet(`
      import { JobHandler } from '@stone-js/queue'
      export const chained: string[] = []
      @JobHandler('eager')
      export class Eager {
        constructor ({ queue }: any) { this.queue = queue }
        queue: any
        async handle () { return 1 }
      }
      @JobHandler('lazy')
      export class Lazy {
        constructor (private readonly container: any) {}
        async handle () { await this.container.queue.dispatch('after-lazy', {}); chained.push('dispatched') }
      }
    `)
    const event = IncomingEvent.create({ metadata: {}, source: { rawEvent: {}, rawContext: {}, platform: 'test' } as any })

    expect(await firstEventFailure([Application, Eager], event)).toBe("ContainerError: Failed to resolve binding: Failed to resolve a binding with a key of type string with a value of 'queue' from the service container.")
    quoted('queue', "ContainerError: Failed to resolve binding: Failed to resolve a binding with a key of type string with a value of 'queue' from the service container.")

    const app = await createTestApp({ modules: [Application, Lazy], envFile: false })
    await app.send(event).catch(() => undefined)
    const manager = QueueManager.getInstance()!
    await manager.connection().dispatch('lazy', {})
    await (await import('@stone-js/queue')).Worker.create(manager, (await import('@stone-js/queue')).JobRegistry.getInstance()!).drain()

    expect(chained).toEqual(['dispatched'])
    expect((manager.connection() as MemoryQueue).failedJobs().map((job) => job.name)).toEqual(['after-lazy'])
  })
})

/** What the Lambda runtime does with a raw event: the real adapter, the real kernel, the handler it exports. */
const lambda = async (...modules: unknown[]): Promise<(rawEvent: unknown) => Promise<unknown>> => {
  const handler: any = await stoneApp({ modules: modules as any[] }).run()
  return async (rawEvent: unknown) => await handler(rawEvent, {})
}

/** What the Lambda runtime sees of an invocation. */
const invocation = async (handler: (rawEvent: unknown) => Promise<unknown>, rawEvent: unknown): Promise<unknown> =>
  await handler(rawEvent).then((response) => response, (error: Error) => `${error.name}: ${error.message}`)

describe('event-bus', () => {
  const placed = { 'detail-type': 'order.placed', source: 'my.app', detail: { id: 'o1' } }

  it('a raw EventBridge event reaches its handler, which emits to the local listeners and the cloud connection', async () => {
    const exported = await example('event-bus')
    const invoke = await lambda(exported.Application, exported.AuditTrail, exported.Orders)

    expect(await invoke(placed)).toEqual({ shipped: 'o1' })
    expect(exported.heard).toEqual([{ id: 'o1' }])
    expect((EventBusManager.getInstance()?.connection('cloud') as MemoryEventBus).events).toEqual([{ name: 'order.shipped', payload: { id: 'o1' } }])
  })

  it('the blueprint form routes the same event to a class registered as a service', async () => {
    const { BlueprintApplication, OrdersService, AuditTrail, BusConfig, heard } = await section('event-bus', 'Activate', 'js')
    const invoke = await lambda(BlueprintApplication, OrdersService, AuditTrail, BusConfig)

    expect(await invoke(placed)).toEqual({ shipped: 'o1' })
    expect(heard).toEqual([{ id: 'o1' }])
  })

  it('an event with no matching key answers {} and runs nothing; `source` reads another property; `strict` refuses', async () => {
    const { Orders, AuditTrail, heard } = await example('event-bus')
    const { Typed, Strict } = await runSnippet(`
      import { StoneApp } from '@stone-js/core'
      import { AwsLambda } from '@stone-js/aws-lambda-adapter'
      import { BusListener, EventBus } from '@stone-js/event-bus'
      @BusListener({ source: 'type' })
      @EventBus({ driver: 'memory', name: 'cloud' })
      @AwsLambda()
      @StoneApp({ name: 'typed' })
      export class Typed {}
      @BusListener({ strict: true })
      @EventBus({ driver: 'memory', name: 'cloud' })
      @AwsLambda()
      @StoneApp({ name: 'strict' })
      export class Strict {}
    `)
    const exported = await example('event-bus')
    const lenient = await lambda(exported.Application, AuditTrail, Orders)

    expect(await invocation(lenient, { type: 'order.placed', detail: { id: 'o2' } })).toEqual({})
    expect(heard).toEqual([])

    expect(await invocation(await lambda(Typed, AuditTrail, Orders), { type: 'order.placed', detail: { id: 'o3' } })).toEqual({ shipped: 'o3' })
    // A rejected invocation: the Lambda runtime reports it as failed and retries or dead-letters it.
    expect(await invocation(await lambda(Strict, AuditTrail, Orders), { 'detail-type': 'nothing.here' })).toBe('KeyRoutingError: No handler registered for key "nothing.here".')
    quoted('event-bus', 'KeyRoutingError: No handler registered for key "nothing.here".')
  })

  it('the stack order is the provider order: @BusListener above @EventBus', async () => {
    const { Orders } = await example('event-bus')
    const { Wrong } = await runSnippet(`
      import { StoneApp } from '@stone-js/core'
      import { AwsLambda } from '@stone-js/aws-lambda-adapter'
      import { BusListener, EventBus } from '@stone-js/event-bus'
      @EventBus({ driver: 'memory', name: 'cloud' })
      @BusListener()
      @AwsLambda()
      @StoneApp({ name: 'wrong' })
      export class Wrong {}
    `)

    expect(await invocation(await lambda(Wrong, Orders), placed)).toBe("ContainerError: Failed to resolve binding: Failed to resolve a binding with a key of type string with a value of 'eventBus' from the service container.")
    quoted('event-bus', "ContainerError: Failed to resolve binding: Failed to resolve a binding with a key of type string with a value of 'eventBus' from the service container.")
  })

  it('emit names its targets, refuses an unknown one, and EventBridge refusals reject emit', async () => {
    const { Probe, Strict } = await runSnippet(`
      import { StoneApp } from '@stone-js/core'
      import { EventHandler, Post, Routing } from '@stone-js/router'
      import { EventBus } from '@stone-js/event-bus'
      @EventBus({ driver: 'memory', name: 'cloud' })
      @Routing()
      @StoneApp({ name: 'probe' })
      export class Probe {}
      @EventHandler('/emit')
      export class Strict {
        constructor (private readonly deps: any) {}
        @Post('/')
        async emit (event: any) {
          const { targets } = event.getBody()
          try { await this.deps.eventBus.emit('x.y', {}, { targets }); return { ok: true } } catch (error: any) { return { error: error.name + ': ' + error.message } }
        }
      }
    `)
    const app = await createTestApp({ modules: [Probe, Strict], envFile: false })

    expect((await call(app, 'POST', '/emit', { targets: ['cloud'] })).body).toEqual({ ok: true })
    expect((EventBusManager.getInstance()?.connection('cloud') as MemoryEventBus).events).toEqual([{ name: 'x.y', payload: {} }])
    expect((await call(app, 'POST', '/emit', { targets: ['queue'] })).body).toEqual({ error: 'EventBusError: No event-bus connection registered under "queue".' })
    quoted('event-bus', 'EventBusError: No event-bus connection registered under "queue".')
    expect((await call(app, 'POST', '/emit', { targets: ['queue', 'other'] })).body.error).toBe('AggregateError: 2 event-bus targets failed for event "x.y": queue, other.')

    const { Bridged } = await runSnippet(`
      import { StoneApp } from '@stone-js/core'
      import { EventHandler, Post, Routing } from '@stone-js/router'
      import { EventBus } from '@stone-js/event-bus'
      // The SDK client is the one thing replaced: EventBridge answers 200 with a refused entry.
      const client = { send: async () => ({ FailedEntryCount: 1, Entries: [{ ErrorCode: 'ThrottlingException', ErrorMessage: 'Rate exceeded' }] }) }
      @EventBus({ driver: 'eventbridge', client })
      @Routing()
      @StoneApp({ name: 'bridged' })
      export class Bridged {}
    `)
    const bridged = await createTestApp({ modules: [Bridged, Strict], envFile: false })
    const refused = (await call(bridged, 'POST', '/emit', { targets: ['eventbridge'] })).body.error as string

    expect(refused).toMatch(/^EventBusError: .*ThrottlingException/)
    quoted('event-bus', 'EventBusError')

    const { Kafka } = await runSnippet(`
      import { StoneApp } from '@stone-js/core'
      import { Routing } from '@stone-js/router'
      import { EventBus } from '@stone-js/event-bus'
      @EventBus({ driver: 'kafka' })
      @Routing()
      @StoneApp({ name: 'kafka' })
      export class Kafka {}
    `)
    const event = IncomingEvent.create({ metadata: {}, source: { rawEvent: {}, rawContext: {}, platform: 'test' } as any })
    expect(await firstEventFailure([Kafka], event)).toBe('EventBusError: Unknown event-bus driver "kafka" for connection "kafka".')
    quoted('event-bus', 'EventBusError: Unknown event-bus driver "kafka" for connection "kafka".')
  })
})

/** An application with `@Notifications(options)` and one route that forwards `notify` as asked, to read what it answers. */
const probe = async (options: string, more: { imports?: string, decorators?: string, handlers?: string } = {}): Promise<{ app: App, logs: ReturnType<typeof recordingLogger> }> => {
  const exported = await runSnippet(`
    import { StoneApp } from '@stone-js/core'
    import { EventHandler, Post, Routing } from '@stone-js/router'
    import { Notifications } from '@stone-js/notifications'
    ${more.imports ?? ''}

    @Notifications(${options})
    ${more.decorators ?? ''}
    @Routing()
    @StoneApp({ name: 'probe' })
    export class Application {}

    @EventHandler('/probe')
    export class Probe {
      container: any
      constructor (container: any) { this.container = container }

      @Post('/')
      async send (event: any) {
        const { to, template, params, options } = event.getBody()
        return await this.container.notifier.notify(to, template, params, options)
      }
      ${more.handlers ?? ''}
    }
  `)
  const logs = recordingLogger()
  return { app: await createTestApp({ modules: [exported.Application, exported.Probe], envFile: false, blueprint: logs.blueprint }), logs }
}

const recorded = `{ name: 'recorder', factory: () => ({ name: 'recorder', send: async () => ({ status: 'sent' }) }) }`

describe('notifications', () => {
  beforeEach(() => { vi.restoreAllMocks(); vi.spyOn(console, 'error').mockImplementation(() => {}) })

  it('notify resolves ids, picks the content per channel and per recipient locale, and renders templates', async () => {
    const exported = await example('notifications')
    exported.sent.splice(0)
    const app = await createTestApp({ modules: [exported.Application, ...pieces(exported)], envFile: false })

    expect((await call(app, 'POST', '/accounts', { id: 'ada', name: 'Ada' })).body).toEqual({ welcome: ['sent'], receipts: 2 })
    expect(exported.sent).toEqual([
      'ada@example.test | Welcome Ada | Hello Ada, your account is ready.',
      'ada@example.test | Reçu | Montant : 30',
      'bob@example.test | Receipt | Amount: 30'
    ])
  })

  it('a notice with `on` is told by the event itself, through the key router, with nobody calling the notifier', async () => {
    const exported = await section('notifications', 'React to an event')
    const invoke = await lambda(exported.Application, exported.InvoicePaid)

    await invoke({ 'detail-type': 'invoice.paid', detail: { customerId: 'c1', number: 'F-1' } })

    expect(exported.delivered).toEqual(['Invoice F-1 is paid.'])
  })

  it('the blueprint form activates the same module, and defineNotice declares the same notice', async () => {
    const { BlueprintApplication, NotificationsConfig } = await section('notifications', 'Activate', 'js')
    const { Seen } = await runSnippet(`
      import { EventHandler, Get } from '@stone-js/router'
      @EventHandler('/preview')
      export class Seen {
        notifier: any
        constructor ({ notifier }: any) { this.notifier = notifier }
        @Get('/')
        async show () { return (await this.notifier.preview({ id: 'x' }, 'receipt', { amount: 5 })).map((p: any) => p.message.body) }
      }
    `)
    const app = await createTestApp({ modules: [BlueprintApplication, NotificationsConfig, Seen], envFile: false })

    expect((await call(app, 'GET', '/preview')).body).toEqual(['Amount: 5'])
  })

  it('the log channel is the default, answers `sent`, and only a warn says it reaches nobody', async () => {
    const { app, logs } = await probe('{}')

    const answer = (await call(app, 'POST', '/probe', { to: { id: 'u1' }, template: 'hello' })).body

    expect(answer).toEqual({ queued: false, deliveries: [{ status: 'sent', channel: 'log' }] })
    expect(logs.warnings).toContain('[@stone-js/notifications] notifications are going to the log, which reaches nobody. Configure a channel and name it in `stone.notifications.default` when you want them delivered.')
    quoted('notifications', 'notifications are going to the log, which reaches nobody')
  })

  it('an id with no `recipients` resolver is dropped with a warn, and a missing template renders its key', async () => {
    const { app, logs } = await probe(`{ default: [${recorded}.name], channels: [${recorded}] }`)

    expect((await call(app, 'POST', '/probe', { to: 'ada', template: 'hello' })).body).toEqual({ queued: false, deliveries: [] })
    expect(logs.warnings).toContain('[@stone-js/notifications] a notification named a recipient by id, and nothing can turn an id into a person. Set `stone.notifications.recipients`, or pass the recipient itself.')
    quoted('notifications', 'a notification named a recipient by id')

    const second = await runSnippet(`
      import { StoneApp } from '@stone-js/core'
      import { EventHandler, Get, Routing } from '@stone-js/router'
      import { Notifications } from '@stone-js/notifications'
      @Notifications({ default: ['recorder'], channels: [${recorded}] })
      @Routing()
      @StoneApp({ name: 'keys' })
      export class Application {}
      @EventHandler('/keys')
      export class Keys {
        notifier: any
        constructor ({ notifier }: any) { this.notifier = notifier }
        @Get('/')
        async show () { return (await this.notifier.preview({ id: 'u1' }, 'invoice.late', {})).map((p: any) => p.message) }
      }
    `)
    const keys = await createTestApp({ modules: [second.Application, second.Keys], envFile: false })
    const [message] = (await call(keys, 'GET', '/keys')).body

    expect(message).toMatchObject({ subject: 'invoice.late', body: 'invoice.late' })
  })

  it('a channel nobody registered is an outcome, not an exception', async () => {
    const { app } = await probe(`{ default: ['sms'] }`)

    const { deliveries } = (await call(app, 'POST', '/probe', { to: { id: 'u1' }, template: 'hello' })).body

    expect(deliveries).toEqual([{
      status: 'failed',
      retryable: false,
      channel: 'sms',
      reason: "No notification channel is registered as 'sms'. Configure it under `stone.notifications.channels`, or register your own with `channels: [{ name, factory }]`. Ships with 'log', 'in-app' and 'smtp'."
    }])
    quoted('notifications', "No notification channel is registered as 'sms'.")
  })

  it('a notice with `on` and no `recipients(event)` logs an error and tells nobody; a notice that throws falls back to the key', async () => {
    const exported = await runSnippet(`
      import { StoneApp } from '@stone-js/core'
      import { AwsLambda } from '@stone-js/aws-lambda-adapter'
      import { KeyRouting } from '@stone-js/router'
      import { Notice, Notifications } from '@stone-js/notifications'
      export const delivered: string[] = []
      @Notifications({ default: ['recorder'], channels: [{ name: 'recorder', factory: () => ({ name: 'recorder', send: async (m: any) => { delivered.push(m.body); return { status: 'sent' } } }) }], recipients: async (id: string) => ({ id }) })
      @KeyRouting()
      @AwsLambda()
      @StoneApp({ name: 'billing' })
      export class Application {}
      @Notice({ name: 'nobody', on: 'a.happened', channels: ['recorder'] })
      export class Nobody { notify () { return 'never' } }
      @Notice({ name: 'broken', on: 'b.happened', channels: ['recorder'] })
      export class Broken {
        recipients () { return 'u1' }
        notify (): string { throw new Error('boom') }
      }
    `)
    const logs = recordingLogger()
    const logging = defineConfig((blueprint: IBlueprint) => { blueprint.set('stone.logger', logs.blueprint.stone.logger) })
    const handler: any = await stoneApp({ modules: [exported.Application, exported.Nobody, exported.Broken, logging] }).run()

    await handler({ 'detail-type': 'a.happened', detail: {} }, {})
    await handler({ 'detail-type': 'b.happened', detail: {} }, {})

    expect(logs.errors).toContain("[@stone-js/notifications] the notice 'nobody' reacts to an event and does not answer `recipients(event)`, so nobody can be told. Add it, or drop `on` and call the notifier.")
    expect(logs.errors.some((line) => line.startsWith("[@stone-js/notifications] the notice 'broken' threw"))).toBe(true)
    expect(exported.delivered).toEqual(['broken'])
    quoted('notifications', 'reacts to an event and does not answer `recipients(event)`, so nobody can be told.')
    quoted('notifications', "the notice 'x' threw")
  })

  it('with a queue enabled notify only queues; the channel is reached when the worker drains, or at once with `inline`', async () => {
    const calls: string[] = []
    ;(globalThis as any).__notified = calls
    const { app } = await probe(`{ default: ['recorder'], channels: [{ name: 'recorder', factory: () => ({ name: 'recorder', send: async () => { (globalThis as any).__notified.push('sent'); return { status: 'sent' } } }) }] }`, {
      imports: "import { Queue } from '@stone-js/queue'",
      decorators: "@Queue({ driver: 'memory' })",
      handlers: "@Post('/tick') async tick () { return { drained: await this.container.worker.drain() } }"
    })

    expect((await call(app, 'POST', '/probe', { to: { id: 'u1' }, template: 'hello' })).body).toEqual({ queued: true, deliveries: [] })
    expect(calls).toEqual([])

    expect((await call(app, 'POST', '/probe/tick')).body).toEqual({ drained: 1 })
    expect(calls).toEqual(['sent'])

    const inline = (await call(app, 'POST', '/probe', { to: { id: 'u1' }, template: 'hello', options: { inline: true } })).body
    expect(inline.queued).toBe(false)
    expect(calls).toEqual(['sent', 'sent'])
    quoted('notifications', '{ queued: true, deliveries: [] }')
    delete (globalThis as any).__notified
  })

  it('dedupe needs a cache: without one it warns and sends twice, with one the repeat is a duplicate', async () => {
    const options = `{ default: ['recorder'], channels: [${recorded}] }`
    const bare = await probe(options)
    const body = { to: { id: 'u1' }, template: 'hello', options: { dedupe: 'once' } }

    expect((await call(bare.app, 'POST', '/probe', body)).body.duplicate).toBeUndefined()
    expect((await call(bare.app, 'POST', '/probe', body)).body.duplicate).toBeUndefined()
    expect(bare.logs.warnings).toContain('[@stone-js/notifications] a notification asked to be sent once and no cache is enabled to remember it, so a repeat cannot be recognised. Enable @stone-js/cache.')
    quoted('notifications', 'a notification asked to be sent once and no cache is enabled')

    const cached = await probe(options, { imports: "import { Cache } from '@stone-js/cache'", decorators: "@Cache({ driver: 'memory' })" })
    const unique = { ...body, options: { dedupe: `once-${Date.now()}` } }

    expect((await call(cached.app, 'POST', '/probe', unique)).body.duplicate).toBeUndefined()
    expect((await call(cached.app, 'POST', '/probe', unique)).body).toEqual({ queued: false, duplicate: true, deliveries: [] })
  })
})

describe('cloud-file', () => {
  it('the default disk is the injected `fileSystem`: the root prefixes the keys, a missing key is a 404, the contract works on a supplied client', async () => {
    const exported = await example('cloud-file')
    exported.objects.clear()
    const app = await createTestApp({ modules: [exported.Application, ...pieces(exported)], envFile: false })

    const saved = await call(app, 'POST', '/notes', { name: 'a.txt', text: 'hello' })

    expect(saved.body).toEqual({ saved: 'a.txt', url: 'https://uploads.s3.eu-west-3.amazonaws.com/app/notes/a.txt' })
    expect([...exported.objects.keys()]).toEqual(['app/notes/a.txt'])
    expect((await call(app, 'GET', '/notes/a.txt')).body).toEqual({ text: 'hello' })
    expect(await call(app, 'GET', '/notes/none.txt')).toEqual({ status: 404, body: { error: 'missing' } })
  })

  it('signing is local: the signed upload URL carries the expiry and the signature, `url()` carries none', async () => {
    const exported = await section('cloud-file', 'Signed URLs')
    const app = await createTestApp({ modules: [exported.Application, exported.AvatarController], envFile: false })

    const { url, method, headers, download } = (await call(app, 'POST', '/avatars')).body

    expect(method).toBe('PUT')
    expect(headers).toEqual({ 'content-type': 'image/png' })
    expect(url).toContain('uploads.s3.eu-west-3.amazonaws.com/avatars/1.png?')
    expect(url).toContain('X-Amz-Expires=600')
    expect(url).toContain('X-Amz-Signature=')
    expect(url).not.toContain('x-amz-checksum')
    expect(download).toContain('X-Amz-Expires=60')
  })

  it('the blueprint form declares several disks under `stone.filesystem`', async () => {
    const { BlueprintApplication, FilesConfig } = await section('cloud-file', 'Activate', 'js')
    const { Disks } = await runSnippet(`
      import { EventHandler, Get } from '@stone-js/router'
      @EventHandler('/disks')
      export class Disks {
        container: any
        constructor (container: any) { this.container = container }
        @Get('/')
        async list () {
          const { storage } = this.container
          return { names: ['media', 'archive'].map((name) => storage.has(name)), archive: await storage.disk('archive').url('a.txt'), media: await storage.disk('media').url('a.txt') }
        }
      }
    `)
    const app = await createTestApp({ modules: [BlueprintApplication, FilesConfig, Disks], envFile: false })

    expect((await call(app, 'GET', '/disks')).body).toEqual({
      names: [true, true],
      archive: 'https://acct.r2.cloudflarestorage.com/a.txt',
      media: 'https://media.s3.eu-west-3.amazonaws.com/a.txt'
    })
  })

  it('stacked `@CloudFile` add disks (the topmost is the default), a `local` disk is never registered, a local disk cannot sign', async () => {
    const { Application, Probe } = await runSnippet(`
      import { StoneApp } from '@stone-js/core'
      import { EventHandler, Get, Routing } from '@stone-js/router'
      import { CloudFile } from '@stone-js/cloud-file'
      @CloudFile({ driver: 's3', name: 'avatars', bucket: 'a', region: 'eu-west-3' })
      @CloudFile({ driver: 's3', name: 'first', bucket: 'b', region: 'eu-west-3' })
      @CloudFile({ driver: 'local', name: 'scratch', root: '/data/never-used' })
      @Routing()
      @StoneApp({ name: 'stacked' })
      export class Application {}
      @EventHandler('/probe')
      export class Probe {
        container: any
        constructor (container: any) { this.container = container }
        @Get('/')
        async show () {
          const { storage } = this.container
          const local = storage.disk('local')
          let missing = ''
          try { storage.disk('scratch') } catch (error: any) { missing = error.name + ': ' + error.message }
          return { has: [storage.has('avatars'), storage.has('first'), storage.has('scratch')], missing, signs: typeof local.temporaryUrl, localRoot: local.root, default: this.container.fileSystem.name }
        }
      }
    `)
    const app = await createTestApp({ modules: [Application, Probe], envFile: false })

    const answer = (await call(app, 'GET', '/probe')).body

    expect(answer.has).toEqual([true, true, false])
    expect(answer.default).toBe('avatars')
    expect(answer.missing).toBe('FilesystemError: No storage disk registered under "scratch".')
    expect(answer.signs).toBe('undefined')
    expect(answer.localRoot).toBe(process.cwd())
    quoted('cloud-file', 'FilesystemError: No storage disk registered under "scratch".')

    const local = await runSnippet(`
      import { StoneApp } from '@stone-js/core'
      import { EventHandler, Get, Routing } from '@stone-js/router'
      import { CloudFile } from '@stone-js/cloud-file'
      @CloudFile({ driver: 'local', root: '/data/never-used' })
      @Routing()
      @StoneApp({ name: 'local' })
      export class Local {}
      @EventHandler('/root')
      export class Root {
        container: any
        constructor (container: any) { this.container = container }
        @Get('/')
        async show () { return { root: this.container.fileSystem.root } }
      }
    `)
    const localApp = await createTestApp({ modules: [local.Local, local.Root], envFile: false })

    expect((await call(localApp, 'GET', '/root')).body).toEqual({ root: process.cwd() })

    const broken = await runSnippet(`
      import { StoneApp } from '@stone-js/core'
      import { EventHandler, Get, Routing } from '@stone-js/router'
      import { CloudFile } from '@stone-js/cloud-file'
      @CloudFile({ driver: 's3', region: 'eu-west-3' })
      @Routing()
      @StoneApp({ name: 'nobucket' })
      export class NoBucket {}
      @CloudFile({ driver: 'ftp', bucket: 'x' })
      @Routing()
      @StoneApp({ name: 'noftp' })
      export class Ftp {}
      @EventHandler('/disk')
      export class Disk {
        container: any
        constructor (container: any) { this.container = container }
        @Get('/')
        async show () {
          try { return { root: this.container.fileSystem.name } } catch (error: any) { return { error: error.name + ': ' + error.message } }
        }
      }
    `)
    const noBucket = await createTestApp({ modules: [broken.NoBucket, broken.Disk], envFile: false })

    expect((await call(noBucket, 'GET', '/disk')).body.error).toContain('An S3 disk requires a `bucket`.')
    quoted('cloud-file', 'An S3 disk requires a `bucket`.')

    const ftp = await createTestApp({ modules: [broken.Ftp, broken.Disk], envFile: false })

    expect(await failure(ftp, '/disk')).toBe('CloudFileError: Unknown cloud-file driver "ftp" for disk "ftp".')
    quoted('cloud-file', 'Unknown cloud-file driver "ftp" for disk "ftp".')
  })
})

/** What the kernel logged on the console (the tests silence it, and read it here). */
const logged = (): string => (console.error as any).mock.calls.flat().map(String).join('\n')

/** An application over HTTP with `@Resources(options)` and a controller made of the given methods. */
const resourceApp = async (options: string, methods: string, declarations = ''): Promise<App> => {
  const exported = await runSnippet(`
    import { z } from 'zod'
    import { Service, StoneApp } from '@stone-js/core'
    import { EventHandler, Get, Routing } from '@stone-js/router'
    import { NodeHttp } from '@stone-js/node-http-adapter'
    import { Resource, Resources, Returns, defineResource } from '@stone-js/resources'
    ${declarations}

    export const TaskResource = defineResource({ schema: z.object({ id: z.number(), title: z.string() }) })

    @Resources(${options})
    @NodeHttp()
    @Routing()
    @StoneApp({ name: 'probe' })
    export class Application {}

    @EventHandler('/probe')
    export class Probe {
      ${methods}
    }
  `)
  return await createTestApp({ modules: [exported.Application, ...pieces(exported).filter((piece) => piece !== exported.TaskResource)], envFile: false })
}

describe('resources', () => {
  it('a route shapes what its handler returns: unknown fields never leave, the caller narrows, includes and picks a fragment', async () => {
    const exported = await example('resources')
    const app = await createTestApp({ modules: [exported.Application, ...pieces(exported)], envFile: false })

    expect((await call(app, 'GET', '/tasks')).body).toEqual([{ id: 1, title: 'Write', createdAt: '2026-01-01' }])
    expect((await call(app, 'GET', '/tasks?fields=id,title')).body).toEqual([{ id: 1, title: 'Write' }])
    expect((await call(app, 'GET', '/tasks?view=summary')).body).toEqual([{ id: 1, title: 'Write' }])
    expect((await call(app, 'GET', '/tasks/member')).body).toEqual({ id: 7, name: 'Ada' })
    expect((await call(app, 'GET', '/tasks/member?include=email')).body).toEqual({ id: 7, name: 'Ada', email: 'ada@example.test' })
    expect((await call(app, 'GET', '/tasks/member?fields=name,email')).body).toEqual({ name: 'Ada' })
    expect((await call(app, 'GET', '/tasks/member?include=email&fields=name,email')).body).toEqual({ name: 'Ada', email: 'ada@example.test' })
  })

  it('the blueprint form registers a resource by name and a route names it', async () => {
    const { BlueprintApplication, ResourcesConfig, Tasks } = await section('resources', 'Activate', 'js')
    const app = await createTestApp({ modules: [BlueprintApplication, ResourcesConfig, Tasks], envFile: false })

    expect((await call(app, 'GET', '/tasks')).body).toEqual([{ id: 1, title: 'Write' }])
  })

  it('data that breaks the contract is not sent; an unregistered name fails the route', async () => {
    const app = await resourceApp('', `
      @Get('/broken')
      @Returns(TaskResource)
      broken () { return [{ id: 1 }] }

      @Get('/missing')
      @Returns('nope')
      missing () { return [] }
    `)

    expect((await call(app, 'GET', '/probe/broken')).status).toBe(500)
    expect(logged()).toContain(' produced data that does not match the contract it publishes: title: Invalid input: expected string, received undefined.')
    quoted('resources', 'produced data that does not match the contract it publishes: title: Invalid input: expected string, received undefined.')

    expect((await call(app, 'GET', '/probe/missing')).status).toBe(500)
    expect(logged()).toContain("The route declares `resource: 'nope'`, but no resource is registered under that name.")
    quoted('resources', "The route declares `resource: 'nope'`, but no resource is registered under that name.")
  })

  it('`onViolation: "warn"` sends the data as it is and logs; an envelope is shaped only when declared', async () => {
    const methods = `
      @Get('/broken')
      @Returns(TaskResource)
      broken () { return [{ id: 1 }] }

      @Get('/envelope')
      @Returns(TaskResource)
      envelope () { return { data: [{ id: 1, title: 'Write', secret: 'x' }], meta: { total: 1 } } }
    `
    const plain = await resourceApp('', methods)

    expect((await call(plain, 'GET', '/probe/envelope')).status).toBe(500)
    expect(logged()).toContain('produced data that does not match the contract it publishes')

    const lenient = await resourceApp(`{ onViolation: 'warn', envelope: { payload: 'data' } }`, methods)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    expect((await call(lenient, 'GET', '/probe/envelope')).body).toEqual({ data: [{ id: 1, title: 'Write' }], meta: { total: 1 } })
    expect((await call(lenient, 'GET', '/probe/broken')).body).toEqual([{ id: 1 }])
    expect(warn.mock.calls.flat().join('\n')).toContain('[@stone-js/resources]')
  })

  it('a class resource is built by the container, `@ApiResource` or not, and gets services like any class', async () => {
    const app = await resourceApp('', `
      @Get('/plain')
      @Returns(Plain)
      plain () { return { id: 1, name: 'ada' } }
    `, `
      @Service({ alias: 'labels' })
      export class Labels { of (name: string) { return name.toUpperCase() } }

      export class Plain extends Resource {
        private readonly labels: any
        constructor ({ labels }: any) { super(); this.labels = labels }
        schema () { return z.object({ id: z.number(), label: z.string() }) }
        async data (model: any) { return { id: model.id, label: this.labels.of(model.name) } }
      }
    `)

    expect((await call(app, 'GET', '/probe/plain')).body).toEqual({ id: 1, label: 'ADA' })
  })
})

/** An application with `@OpenApi(options)`, `@Resources()` and a controller made of the given methods. */
const openApiApp = async (options: string, methods = '', declarations = ''): Promise<App> => {
  const exported = await runSnippet(`
    import { z } from 'zod'
    import { StoneApp } from '@stone-js/core'
    import { EventHandler, Get, Routing } from '@stone-js/router'
    import { OpenApi } from '@stone-js/openapi'
    import { Resource, Resources, Returns, defineResource } from '@stone-js/resources'
    ${declarations}

    @OpenApi(${options})
    @Resources()
    @Routing()
    @StoneApp({ name: 'probe' })
    export class Application {}

    @EventHandler('/probe')
    export class Probe {
      ${methods}
    }
  `)
  return await createTestApp({ modules: [exported.Application, exported.Probe], envFile: false })
}

describe('openapi', () => {
  it('serves the contract derived from the router, the validation and the contract options, and an explorer', async () => {
    const exported = await example('openapi')
    const app = await createTestApp({ modules: [exported.Application, ...pieces(exported)], envFile: false })

    const { body: document } = await call(app, 'GET', '/openapi.json')

    expect(document.openapi).toBe('3.0.3')
    expect(document.info).toEqual({ title: 'Tasks API', version: '1.0.0' })
    expect(document.servers).toEqual([{ url: 'http://localhost' }])
    expect(document.paths['/tasks'].get).toMatchObject({ summary: 'List tasks', tags: ['tasks'], responses: { 200: { description: 'The tasks' } } })
    expect(document.paths['/tasks'].head).toBeDefined()
    expect(document.paths['/tasks'].post.requestBody.content['application/json'].schema).toMatchObject({ type: 'object', required: ['title'], properties: { title: { type: 'string', minLength: 1 }, done: { type: 'boolean' } } })
    expect(document.paths['/tasks/{id}'].get).toMatchObject({ summary: 'One task', parameters: [{ name: 'id', in: 'path', required: true }] })
    expect(document.paths['/tasks/health']).toBeUndefined()
    expect(Object.keys(document.paths)).toEqual(expect.arrayContaining(['/openapi.json', '/docs']))

    const docs: any = await respond(app, 'GET', '/docs')
    expect(String(docs.content)).toContain('<title>Tasks API</title>')
    expect(String(docs.content)).toContain('/openapi.json')
  })

  it('the blueprint form serves the same contract from another path, with no explorer when `docsPath` is false', async () => {
    const { BlueprintApplication, Ping, OpenApiConfig } = await section('openapi', 'Activate', 'js')
    const app = await createTestApp({ modules: [BlueprintApplication, Ping, OpenApiConfig], envFile: false })

    const { body: document } = await call(app, 'GET', '/contract.json')

    expect(document.paths['/ping'].get).toMatchObject({ summary: 'Ping' })
    expect(document.paths['/docs']).toBeUndefined()
    expect((await call(app, 'GET', '/docs')).status).toBe(404)
    expect((await call(app, 'GET', '/openapi.json')).status).toBe(404)
  })

  it('a hand-written `routes` entry needs the key `openapi`, `servers` overrides the host that answered', async () => {
    const app = await openApiApp(`{
      deriveFromRouter: false,
      servers: [{ url: 'https://api.example.test', description: 'public' }],
      routes: [
        { path: '/ignored', method: 'get', contract: { summary: 'Ignored' } },
        { path: '/kept', method: 'get', openapi: { summary: 'Kept' } }
      ]
    }`)

    const { body: document } = await call(app, 'GET', '/openapi.json')

    expect(Object.keys(document.paths)).toEqual(['/kept'])
    expect(document.servers).toEqual([{ url: 'https://api.example.test', description: 'public' }])
    quoted('openapi', 'an entry without `openapi` is skipped without a word')
  })

  it('a returned resource is documented as the response; one that cannot be read leaves a gap and a warning', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const app = await openApiApp('{}', `
      @Get('/sync')
      @Returns(TaskResource)
      sync () { return [] }

      @Get('/async')
      @Returns(Lazy)
      lazy () { return [] }
    `, `
      export const TaskResource = defineResource({ schema: z.object({ id: z.number(), title: z.string() }) })
      export class Lazy extends Resource { async schema () { return z.object({ id: z.number() }) } }
    `)

    const { body: document } = await call(app, 'GET', '/openapi.json')

    expect(document.paths['/probe/sync'].get.responses['200'].content['application/json'].schema).toMatchObject({ properties: { id: { type: 'number' }, title: { type: 'string' } } })
    expect(document.paths['/probe/async'].get.responses['200']).toEqual({ description: 'OK' })
    expect(warn.mock.calls.flat().join('\n')).toContain('[@stone-js/openapi] GET /probe/async: resource not documented')
    quoted('openapi', '[@stone-js/openapi] <route>: resource not documented')
  })

  it('enabling it without a router leaves the application with no main event handler', async () => {
    const { Bare } = await runSnippet(`
      import { StoneApp } from '@stone-js/core'
      import { OpenApi } from '@stone-js/openapi'
      @OpenApi()
      @StoneApp({ name: 'bare' })
      export class Bare {}
    `)

    await expect(createTestApp({ modules: [Bare], envFile: false })).rejects.toThrow('No main event handler found.')
    quoted('openapi', 'SetupError: No main event handler found.')
  })
})

/** A JSON-RPC 2.0 request to the endpoint the module adds. */
const rpc = async (app: App, method: string, params?: Record<string, unknown>, id: number | undefined = 1): Promise<any> =>
  (await call(app, 'POST', '/mcp', { jsonrpc: '2.0', ...(id === undefined ? {} : { id }), method, ...(params === undefined ? {} : { params }) })).body

/** An application with `@Mcp(options)` and a controller made of the given methods. */
const mcpApp = async (options: string, methods: string): Promise<{ app: App, logs: ReturnType<typeof recordingLogger> }> => {
  const exported = await runSnippet(`
    import { StoneApp } from '@stone-js/core'
    import { EventHandler, Get, Post, Routing } from '@stone-js/router'
    import { Mcp } from '@stone-js/mcp'

    @Mcp(${options})
    @Routing()
    @StoneApp({ name: 'probe' })
    export class Application {}

    @EventHandler('/probe')
    export class Probe {
      ${methods}
    }
  `)
  const logs = recordingLogger()
  return { app: await createTestApp({ modules: [exported.Application, exported.Probe], envFile: false, blueprint: logs.blueprint }), logs }
}

describe('mcp', () => {
  it('a route that says so is a tool: arguments fill the path, the query or the body, and the answer is the handler\'s value', async () => {
    const exported = await example('mcp')
    exported.notes.splice(1)
    const app = await createTestApp({ modules: [exported.Application, ...pieces(exported)], envFile: false })

    const init = await rpc(app, 'initialize', { protocolVersion: '2025-06-18' })
    expect(init.result).toMatchObject({ protocolVersion: '2025-06-18', serverInfo: { name: 'notes', version: '0.0.0' }, instructions: 'Tools for managing notes. Read before you write.' })

    const created = await rpc(app, 'tools/call', { name: 'create-note', arguments: { text: 'buy milk' } })
    expect(created).toEqual({ jsonrpc: '2.0', id: 1, result: { content: [{ type: 'text', text: '{"id":"2","text":"buy milk"}' }] } })

    expect(JSON.parse((await rpc(app, 'tools/call', { name: 'get-note', arguments: { id: '2' } })).result.content[0].text)).toEqual({ id: '2', text: 'buy milk' })
    expect(JSON.parse((await rpc(app, 'tools/call', { name: 'list-notes', arguments: {} })).result.content[0].text)).toHaveLength(2)
    expect((await respond(app, 'POST', '/mcp', { body: { jsonrpc: '2.0', method: 'notifications/initialized' } })).statusCode).toBe(202)
  })

  it('a handler that throws is a result with `isError`, a missing path argument reaches the handler as the literal placeholder, an unknown tool is a protocol error', async () => {
    const exported = await example('mcp')
    const app = await createTestApp({ modules: [exported.Application, ...pieces(exported)], envFile: false })

    const thrown = await rpc(app, 'tools/call', { name: 'get-note', arguments: { id: '99' } })
    expect(thrown.result).toEqual({ content: [{ type: 'text', text: 'No note 99' }], isError: true })

    const noArgument = await rpc(app, 'tools/call', { name: 'get-note', arguments: {} })
    quoted('mcp', 'No note :id')
    expect(noArgument.result).toEqual({ content: [{ type: 'text', text: 'No note :id' }], isError: true })

    const hidden = await rpc(app, 'tools/call', { name: 'count', arguments: {} })
    expect(hidden.error).toEqual({ code: -32602, message: 'Unknown tool: count' })
    quoted('mcp', 'Unknown tool: create-note')
  })

  it('the arguments of a GET tool travel in the query string', async () => {
    const { app } = await mcpApp('{}', `
      @Get('/search', { mcp: { name: 'search', description: 'Search the notes.' } })
      search (event: any) { return { q: event.get('q') } }
    `)

    expect(JSON.parse((await rpc(app, 'tools/call', { name: 'search', arguments: { q: 'milk' } })).result.content[0].text)).toEqual({ q: 'milk' })
  })

  it('the blueprint form declares the tool with the route option `mcp`', async () => {
    const { BlueprintApplication, Greet, McpConfig } = await section('mcp', 'Activate', 'js')
    const app = await createTestApp({ modules: [BlueprintApplication, Greet, McpConfig], envFile: false })

    expect((await rpc(app, 'initialize')).result.instructions).toBe('Greeting tools.')
    expect(JSON.parse((await rpc(app, 'tools/call', { name: 'greet', arguments: { who: 'Ada' } })).result.content[0].text)).toEqual({ hello: 'Ada' })
  })

  it('a tool without a name is not a tool, one without a description warns, and `requireDescription` leaves it out', async () => {
    const methods = `
      @Get('/nameless', { mcp: { description: 'No name here.' } })
      nameless () { return 1 }

      @Get('/bare', { mcp: 'bare' })
      bare () { return 2 }

      @Get('/described', { mcp: 'described', contract: { summary: 'Has a summary.' } })
      described () { return 3 }
    `
    const lenient = await mcpApp('{}', methods)

    expect((await rpc(lenient.app, 'tools/call', { name: 'nameless', arguments: {} })).error.message).toBe('Unknown tool: nameless')
    expect(JSON.parse((await rpc(lenient.app, 'tools/call', { name: 'bare', arguments: {} })).result.content[0].text)).toBe(2)
    expect(lenient.logs.warnings).toContain('[@stone-js/mcp] a route declares `mcp` but has no name, so it cannot be exposed as a tool. Name the tool (`mcp: \'create-note\'`) or the route (`name: \'notes.create\'`).')
    expect(lenient.logs.warnings).toContain("[@stone-js/mcp] the tool 'bare' has no description. An agent reading a bare name will guess what it does. Write `mcp: { name, description }`, or a `contract` summary on the route.")
    expect(lenient.logs.warnings.some((line) => line.includes("the tool 'described' has no description"))).toBe(false)
    quoted('mcp', 'a route declares `mcp` but has no name')
    quoted('mcp', "the tool 'x' has no description. An agent reading a bare name will guess what it does.")

    const strict = await mcpApp('{ requireDescription: true }', methods)

    expect((await rpc(strict.app, 'tools/call', { name: 'bare', arguments: {} })).error).toEqual({ code: -32602, message: 'Unknown tool: bare' })
    expect(JSON.parse((await rpc(strict.app, 'tools/call', { name: 'described', arguments: {} })).result.content[0].text)).toBe(3)
  })
})

/** `stone mcp` is a stdio server: these tests spawn the real CLI in a project, as an agent does (they need the built packages). */
const PACKAGE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const CLI_ROOT = realpathSync(join(PACKAGE_ROOT, 'node_modules', '@stone-js', 'cli'))
const ZOD_ROOT = realpathSync(join(PACKAGE_ROOT, 'node_modules', 'zod'))

/** A project directory with the plugin installed the way an installed project has it: `node_modules` links. */
const makeProject = (files: Record<string, string> = {}): string => {
  const dir = mkdtempSync(join(tmpdir(), 'stone-skill-mcp-dev-'))
  const link = (name: string, target: string): void => {
    mkdirSync(dirname(join(dir, 'node_modules', name)), { recursive: true })
    symlinkSync(target, join(dir, 'node_modules', name), 'dir')
  }
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'skill-probe', type: 'module', dependencies: { '@stone-js/core': '*' }, devDependencies: { '@stone-js/cli': '*', '@stone-js/mcp-dev': '*' } }))
  link('@stone-js/cli', CLI_ROOT)
  link('@stone-js/mcp-dev', PACKAGE_ROOT)
  link('zod', ZOD_ROOT)
  Object.entries(files).forEach(([name, content]) => writeFileSync(join(dir, name), content))
  return dir
}

interface Exchange { stdout: string, stderr: string, replies: Map<number, any> }

/** Run `stone <args>`, write the JSON-RPC requests on its stdin, wait for every answer, then stop the process started here. */
const stone = async (project: string, args: string[], requests: Array<Record<string, unknown>> = []): Promise<Exchange> => {
  const child = spawn(process.execPath, [join(CLI_ROOT, 'bin', 'stone.mjs'), ...args], { cwd: project, stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' } })
  const replies = new Map<number, any>()
  const awaited = requests.filter((request) => request.id !== undefined).map((request) => request.id as number)
  let stdout = ''
  let stderr = ''
  const finished = new Promise<void>((done) => {
    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8')
      stdout.split('\n').forEach((line) => { try { const message = JSON.parse(line); if (message?.jsonrpc === '2.0') { replies.set(message.id, message) } } catch {} })
      if (awaited.length > 0 && awaited.every((id) => replies.has(id))) { done() }
    })
    child.stderr.on('data', (chunk: Buffer) => { stderr += chunk.toString('utf8') })
    child.on('exit', () => { done() })
  })
  requests.forEach((request) => child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...request })}\n`))
  if (requests.length === 0) { child.stdin.end() }
  try {
    await Promise.race([finished, new Promise<void>((_resolve, reject) => setTimeout(() => { reject(new Error(`stone ${args.join(' ')} did not answer in time.\nstdout: ${stdout}\nstderr: ${stderr}`)) }, 45_000))])
  } finally {
    child.kill('SIGTERM')
  }
  await new Promise<void>((exited) => child.exitCode !== null ? exited() : child.once('exit', () => { exited() }))
  return { stdout, stderr, replies }
}

const handshake = [
  { id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'skill-probe', version: '0.0.0' } } },
  { method: 'notifications/initialized' }
]
const toolCall = (id: number, name: string, args: Record<string, unknown> = {}): Record<string, unknown> => ({ id, method: 'tools/call', params: { name, arguments: args } })
const jsonRpcLines = (stdout: string): { all: string[], foreign: string[] } => {
  const all = stdout.split('\n').filter((line) => line.length > 0)
  return { all, foreign: all.filter((line) => { try { return JSON.parse(line)?.jsonrpc !== '2.0' } catch { return true } }) }
}

describe('mcp-dev', () => {
  const projects: string[] = []
  const project = (files?: Record<string, string>): string => { const dir = makeProject(files); projects.push(dir); return dir }
  const configOf = (name: string, tools: string): string => `
    import { z } from 'zod'
    import { defineBuilderConfig } from '@stone-js/cli'
    export default defineBuilderConfig({ mcpDev: { name: '${name}', tools: [${tools}] } })
  `

  afterAll(() => { projects.forEach((dir) => { rmSync(dir, { recursive: true, force: true }) }) })

  it('`stone mcp` serves the framework tools and the tools of stone.config.mjs over stdio, nothing but JSON-RPC on stdout', async () => {
    const config = codeUnder(reference('mcp-dev'), 'Example', 'js').join('\n')
    const { stdout, stderr, replies } = await stone(project({ 'stone.config.mjs': config }), ['mcp'], [
      ...handshake,
      { id: 2, method: 'tools/list' },
      toolCall(3, 'greet', { who: 'Ada' }),
      toolCall(4, 'db_status'),
      toolCall(5, 'greet'),
      toolCall(6, 'stone_describes')
    ])

    expect(jsonRpcLines(stdout).foreign).toEqual([])
    expect(replies.get(1).result).toMatchObject({ serverInfo: { name: 'notes-dev' }, instructions: 'Dev tools for the notes app.' })
    const names: string[] = replies.get(2).result.tools.map((tool: { name: string }) => tool.name)
    expect(names).toEqual(expect.arrayContaining(['stone_search', 'stone_concept', 'stone_modules', 'stone_best_practices', 'stone_gaps', 'stone_brief', 'stone_app', 'stone_routes', 'stone_commands', 'stone_adapters', 'stone_providers', 'stone_kernel', 'stone_key_routes', 'stone_config', 'stone_describes', 'greet', 'db_status']))
    expect(replies.get(3).result.content[0].text).toBe('hello Ada')
    expect(stderr).toContain('→ greet({"who":"Ada"})')
    expect(replies.get(4).result).toEqual({ content: [{ type: 'text', text: '{\n  "error": "the database is down"\n}' }], isError: true })
    expect(replies.get(5).result.isError).toBe(true)
    expect(replies.get(5).result.content[0].text).toContain('MCP error -32602: Input validation error: Invalid arguments for tool greet')
    quoted('mcp-dev', 'MCP error -32602: Input validation error: Invalid arguments for tool greet')
    expect(replies.get(6).result.content[0].text).toContain('"source": "console-boot"')
    expect(replies.get(6).result.content[0].text).toContain('No running application has published its configuration')
    quoted('mcp-dev', '"source": "console-boot"')
    quoted('mcp-dev', 'No running application has published its configuration')
  }, 90_000)

  it('a tool with no `inputSchema` gets the SDK request context, and a `console.log` in a handler is a foreign line on stdout', async () => {
    const tools = `
      { name: 'bare', description: 'No schema', handler: (args) => JSON.stringify(Object.keys(args).sort()) },
      { name: 'loud', description: 'Logs', inputSchema: {}, handler: () => { console.log('debug line'); return 'done' } }
    `
    const { stdout, replies } = await stone(project({ 'stone.config.mjs': configOf('pitfalls', tools) }), ['mcp'], [
      ...handshake,
      toolCall(2, 'bare', { who: 'Ada' }),
      toolCall(3, 'loud')
    ])

    const received: string[] = JSON.parse(replies.get(2).result.content[0].text)
    expect(received).toEqual(expect.arrayContaining(['requestId', 'signal', 'sendNotification']))
    expect(received).not.toContain('who')
    expect(replies.get(3).result.content[0].text).toBe('done')
    expect(jsonRpcLines(stdout).foreign).toEqual(['debug line'])
  }, 90_000)

  it('an `inputSchema` written as JSON Schema keeps the server from starting', async () => {
    const tools = `{ name: 'json', description: 'JSON Schema', inputSchema: { type: 'object', properties: { who: { type: 'string' } } }, handler: ({ who }) => who }`
    const { stdout, stderr } = await stone(project({ 'stone.config.mjs': configOf('broken', tools) }), ['mcp'], [...handshake])

    expect(stdout).toBe('')
    expect(stderr).toContain('inputSchema must be a Zod schema or raw shape, received an unrecognized object')
    quoted('mcp-dev', 'inputSchema must be a Zod schema or raw shape, received an unrecognized object')
  }, 90_000)

  it('`--init` writes and merges .mcp.json, and replaces one that is not valid JSON', async () => {
    const dir = project()
    const file = join(dir, '.mcp.json')

    await stone(dir, ['mcp', '--init'])
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ mcpServers: { stone: { command: 'npx', args: ['stone', 'mcp'] } } })

    writeFileSync(file, JSON.stringify({ mcpServers: { mine: { command: 'x' } }, other: 1 }))
    await stone(dir, ['mcp', '--init'])
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ mcpServers: { mine: { command: 'x' }, stone: { command: 'npx', args: ['stone', 'mcp'] } }, other: 1 })

    writeFileSync(file, '{ "mcpServers": { "mine": { "command": "x" } }, }')
    const { stderr } = await stone(dir, ['mcp', '--init'])
    expect(stderr).toContain('registered this server')
    expect(Object.keys(JSON.parse(readFileSync(file, 'utf8')).mcpServers)).toEqual(['stone'])
  }, 90_000)

  it('there is no `McpDev` decorator to import', async () => {
    const exported = await import('../../dist/index.js')

    expect(Object.keys(exported)).not.toContain('McpDev')
    expect(Object.keys(exported)).not.toContain('mcpDevBlueprint')
  })
})

describe('the skill', () => {
  const references = readdirSync(new URL('../../skills/stone-js-modules/references/', import.meta.url)).filter((file) => file.endsWith('.md')).map((file) => file.replace(/\.md$/, ''))
  const skill = skillFile('stone-js-modules/SKILL.md')
  const allText = [skill, ...references.map((name) => skillFile(reference(name)))].join('\n')

  it('has a frontmatter an agent can load from, and a body that stays short', () => {
    const frontmatter = /^---\nname: (.+)\ndescription: (.+)\n---\n/.exec(skill)

    expect(frontmatter?.[1]).toBe('stone-js-modules')
    expect(frontmatter?.[2].length).toBeGreaterThanOrEqual(40)
    expect(frontmatter?.[2].length).toBeLessThanOrEqual(1024)
    expect(skill.split('\n').length).toBeLessThanOrEqual(400)
  })

  it('points at one reference per module, and every pointer lands', () => {
    expect(references.sort()).toEqual(['cache', 'cloud-file', 'event-bus', 'mcp', 'mcp-dev', 'notifications', 'openapi', 'queue', 'rate-limit', 'realtime', 'resources'])
    references.forEach((name) => { expect(skill).toContain(`references/${name}.md`) })
    references.forEach((name) => {
      const blocks = skillBlocks(reference(name))
      // `mcp-dev` is a CLI plugin: installing it is the activation, there is no blueprint form to show.
      expect(blocks.some((block) => block.heading.includes('Activate') && block.lang === 'js') || name === 'mcp-dev').toBe(true)
      expect(blocks.filter((block) => block.heading.includes('Example') && ['ts', 'js'].includes(block.lang))).toHaveLength(1)
      expect(skillFile(reference(name))).toContain('## Pitfalls')
      expect(skillFile(reference(name)).split('\n').length).toBeLessThanOrEqual(180)
    })
  })

  it('follows the house style: no dash used as a comma, never "TypeScript" alone', () => {
    expect(allText).not.toMatch(/[\u2013\u2014]/)
    expect(allText.match(/(?<!JavaScript and )TypeScript/g) ?? []).toEqual([])
  })

  it('states the rules with the messages the runtime really answers', () => {
    const messages = [
      'Failed to resolve a binding with a key of [Function: Chat] from the service container.',
      '`@KeyRouting()` and `@Routing()` are mutually exclusive',
      'No main event handler found.',
      "with a value of 'remember'",
      "with a value of 'realtime'",
      'IntegrationError: The error handler for ContainerError is not provided.'
    ]
    const referencesText = references.map((name) => skillFile(reference(name))).join('\n')

    messages.forEach((message) => {
      expect(referencesText).toContain(message)
    })
    expect(skill).toContain('Failed to resolve a binding with a key of [Function: Chat] from the service container.')
    expect(skill).toContain('mutually exclusive')
    expect(skill).toContain('SetupError: No main event handler found.')
  })
})

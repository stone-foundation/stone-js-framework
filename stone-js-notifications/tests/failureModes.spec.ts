import { Notifier } from '../src/Notifier'
import { notificationsBlueprint } from '../src/options/NotificationsBlueprint'
import { Channel, NotificationReceipt, Recipient, RenderedNotification } from '../src/declarations'
import { createTestApp, makeIncomingEvent } from '@stone-js/testing'
import { queueBlueprint, Worker } from '@stone-js/queue'
import { defineConfig, defineStoneApp, IBlueprint, IContainer, IncomingEvent, IServiceProvider, StoneBlueprint } from '@stone-js/core'

/**
 * Real applications again: what a caller of `notify()` learns when something under it fails. A
 * notification is a side effect of an operation that already succeeded, so a failure must come back as
 * an answer that tells the truth, never as a rejection that undoes that operation, and never as a
 * receipt that says something was queued when nothing was.
 */

interface Delivery { message: RenderedNotification, recipient: Recipient }

const delivered: Delivery[] = []
const attempts: string[] = []

/** A channel that keeps what it was asked to send. */
const recorder: Channel = {
  name: 'recorder',
  send: async (message, recipient) => {
    delivered.push({ message, recipient })
    return { status: 'sent' }
  }
}

/** A channel whose provider is down: every attempt fails, and trying again could work. */
const down: Channel = {
  name: 'down',
  send: async (message) => {
    attempts.push(message.template)
    return { status: 'failed', retryable: true, reason: 'provider is down' }
  }
}

/** The directory: it knows everyone, except that looking up `boom` fails the way a database does. */
const directory = async (id: string): Promise<Recipient | undefined> => {
  if (id === 'boom') { throw new Error('directory unavailable') }
  return { id, email: `${id}@example.test`, locale: 'en' }
}

/** What the application's entry point is asked to do, carried by the event. */
interface Ask { to: string | string[], template: string, options?: Record<string, unknown> }

class Office {
  private readonly notifier: Notifier
  private readonly worker: Worker
  private readonly queue: any

  constructor ({ notifier, worker, queue }: { notifier: Notifier, worker: Worker, queue: any }) {
    this.notifier = notifier
    this.worker = worker
    this.queue = queue
  }

  async handle (event: IncomingEvent): Promise<unknown> {
    const ask = event.metadata.ask as Ask | undefined

    if (event.metadata.drain === true) { return await this.worker.drain() }
    if (event.metadata.failedJobs === true) { return this.queue.failedJobs().length }

    return await this.notifier.notify(ask?.to ?? [], ask?.template ?? '', {}, ask?.options)
  }
}

/** The entry point of an application with no queue: the request itself delivers. */
class Counter {
  private readonly notifier: Notifier

  constructor ({ notifier }: { notifier: Notifier }) {
    this.notifier = notifier
  }

  async handle (event: IncomingEvent): Promise<NotificationReceipt> {
    const ask = event.metadata.ask as Ask
    return await this.notifier.notify(ask.to, ask.template, {}, ask.options)
  }
}

/** A queue that refuses what it is handed for `u2` and takes the rest, or refuses everything. */
class RefusingQueueProvider implements IServiceProvider {
  constructor (private readonly container: IContainer) {}

  register (): void {
    this.container.instance('queue', {
      dispatch: async (_name: string, payload: { recipient: Recipient }) => {
        if (payload.recipient.id === 'u2' || payload.recipient.id === 'all') { throw new Error('the queue is down') }
        return 'job'
      }
    })
  }
}

const templates = {
  welcome: { subject: 'Welcome', body: 'Glad to see you.' },
  explosive: () => { throw new Error('template bug') }
}

const configure = defineConfig((blueprint: IBlueprint) => {
  blueprint.set('stone.notifications.recipients', directory)
  blueprint.set('stone.notifications.templates', templates)
  blueprint.add('stone.notifications.channels', [
    { name: 'recorder', factory: () => recorder },
    { name: 'down', factory: () => down }
  ])
})

const ask = (to: Ask['to'], template: string, options?: Ask['options']): IncomingEvent => makeIncomingEvent({ ask: { to, template, options } })

const boot = async (modules: unknown[], blueprints: StoneBlueprint[], entry: unknown = Counter): Promise<Awaited<ReturnType<typeof createTestApp>>> => {
  const Application = defineStoneApp(entry as any, { name: 'Failures', isClass: true }, blueprints)
  return await createTestApp({ modules: [Application, configure, ...modules] as any, envFile: false })
}

beforeEach(() => { delivered.splice(0); attempts.splice(0) })

describe('an id the directory cannot resolve because it throws', () => {
  it('does not reject notify(), and does not lose the recipients that resolve', async () => {
    const app = await boot([], [notificationsBlueprint])

    const response = await app.send(ask(['u1', 'boom', 'u3'], 'welcome', { channels: ['recorder'], inline: true }))
    const receipt = response.json<NotificationReceipt>()

    expect(receipt.queued).toBe(false)
    expect(delivered.map(({ recipient }) => recipient.id)).toEqual(['u1', 'u3'])
    expect(receipt.deliveries).toMatchObject([{ status: 'sent' }, { status: 'sent' }])
  })

  it('answers that nothing was queued when the only recipient cannot be resolved', async () => {
    const app = await boot([], [queueBlueprint, notificationsBlueprint], Office)

    const receipt = (await app.send(ask('boom', 'welcome', { channels: ['recorder'] }))).json<NotificationReceipt>()

    expect(receipt).toEqual({ queued: false, deliveries: [] })
  })
})

describe('a template that throws', () => {
  it('does not reject notify(): the delivery is reported failed, and the other recipients are told', async () => {
    const app = await boot([], [notificationsBlueprint])

    const response = await app.send(ask(['u1', 'u2'], 'explosive', { channels: ['recorder'], inline: true }))
    const receipt = response.json<NotificationReceipt>()

    expect(receipt.queued).toBe(false)
    expect(delivered).toEqual([])
    expect(receipt.deliveries).toEqual([
      { status: 'failed', retryable: false, reason: expect.stringContaining('template bug'), channel: 'recorder' },
      { status: 'failed', retryable: false, reason: expect.stringContaining('template bug'), channel: 'recorder' }
    ])
  })

  it('fails only the channel it belongs to when a notice sends on several', async () => {
    // One template, two channels: the throw is in the template, so both fail, and the call still answers.
    const app = await boot([], [notificationsBlueprint])

    const receipt = (await app.send(ask('u1', 'explosive', { channels: ['recorder', 'down'], inline: true }))).json<NotificationReceipt>()

    expect(receipt.deliveries.map(({ channel, status }) => [channel, status])).toEqual([['recorder', 'failed'], ['down', 'failed']])
  })

  it('is not retried by a worker, because the same template will throw the same way', async () => {
    const app = await boot([], [queueBlueprint, notificationsBlueprint], Office)

    await app.send(ask('u1', 'explosive', { channels: ['recorder'] }))
    await app.send(makeIncomingEvent({ drain: true }))

    expect((await app.send(makeIncomingEvent({ failedJobs: true }))).json<number>()).toBe(0)
    expect(delivered).toEqual([])
  })
})

describe('a queue that cannot take the work', () => {
  const refusing = defineConfig((blueprint: IBlueprint) => { blueprint.add('stone.providers', [RefusingQueueProvider]) })

  it('does not say it queued what it did not: nothing queued, and each undelivered channel is reported', async () => {
    const app = await boot([refusing], [notificationsBlueprint])

    const response = await app.send(ask('all', 'welcome', { channels: ['recorder', 'down'] }))
    const receipt = response.json<NotificationReceipt>()

    expect(receipt.queued).toBe(false)
    expect(receipt.deliveries).toEqual([
      { status: 'failed', retryable: true, reason: expect.stringContaining('could not be queued'), channel: 'recorder' },
      { status: 'failed', retryable: true, reason: expect.stringContaining('the queue is down'), channel: 'down' }
    ])
    expect(delivered).toEqual([])
  })

  it('says queued when something was, and reports what was not', async () => {
    const app = await boot([refusing], [notificationsBlueprint])

    const receipt = (await app.send(ask(['u1', 'u2', 'u3'], 'welcome', { channels: ['recorder'] }))).json<NotificationReceipt>()

    expect(receipt.queued).toBe(true)
    expect(receipt.deliveries).toEqual([
      { status: 'failed', retryable: true, reason: expect.stringContaining('could not be queued'), channel: 'recorder' }
    ])
  })
})

describe('a queue that takes the work', () => {
  it('answers queued, with nothing to report', async () => {
    const app = await boot([], [queueBlueprint, notificationsBlueprint], Office)

    const receipt = (await app.send(ask(['u1', 'u2'], 'welcome', { channels: ['recorder'] }))).json<NotificationReceipt>()

    expect(receipt).toEqual({ queued: true, deliveries: [] })
  })
})

describe('stone.notifications.attempts', () => {
  const retrying = (attemptsAllowed?: number): ReturnType<typeof defineConfig> => defineConfig((blueprint: IBlueprint) => {
    const name = `f3-attempts-${String(attemptsAllowed)}`
    // The bucket also holds the job handler this module registered: set the keys, never the bucket.
    blueprint.set('stone.queue.default', name)
    blueprint.add('stone.queue.connections', [{ name, driver: 'memory' }])
    if (attemptsAllowed !== undefined) { blueprint.set('stone.notifications.attempts', attemptsAllowed) }
  })

  it('is how many times a queued delivery is tried before it is given up on', async () => {
    const app = await boot([retrying(3)], [queueBlueprint, notificationsBlueprint], Office)

    await app.send(ask('u1', 'welcome', { channels: ['down'] }))
    await app.send(makeIncomingEvent({ drain: true }))

    expect(attempts).toHaveLength(3)
    expect((await app.send(makeIncomingEvent({ failedJobs: true }))).json<number>()).toBe(1)
  })

  it('leaves what the queue does by default alone when it is not set', async () => {
    const app = await boot([retrying()], [queueBlueprint, notificationsBlueprint], Office)

    await app.send(ask('u1', 'welcome', { channels: ['down'] }))
    await app.send(makeIncomingEvent({ drain: true }))

    expect(attempts).toHaveLength(1)
    expect((await app.send(makeIncomingEvent({ failedJobs: true }))).json<number>()).toBe(1)
  })
})

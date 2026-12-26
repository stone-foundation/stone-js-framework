import { Notice } from '../src/decorators/Notice'
import { defineNotice } from '../src/defineNotice'
import { Notifier } from '../src/Notifier'
import { Notifications } from '../src/decorators/Notifications'
import { notificationsBlueprint } from '../src/options/NotificationsBlueprint'
import { Channel, NoticeContentInput, NotificationReceipt, Recipient, RenderedNotification } from '../src/declarations'
import { createTestApp, makeIncomingEvent } from '@stone-js/testing'
import { defineConfig, defineStoneApp, IBlueprint, IncomingEvent, StoneApp, StoneBlueprint } from '@stone-js/core'
import { KeyHandler, KeyRouting, OnKey, keyRoutingBlueprint } from '@stone-js/router'
import { MemoryBroadcaster, Realtime, realtimeBlueprint } from '@stone-js/realtime'
import { Queue, queueBlueprint, Worker } from '@stone-js/queue'

/**
 * Real applications: the kernel, the key router, the queue, realtime and this module, booted by
 * `createTestApp` and driven by events. Nothing here builds a handler by hand, because the defects
 * these tests pin were all in how the module registers itself, and a hand-built handler never goes
 * through the registration.
 */

interface Delivery { message: RenderedNotification, recipient: Recipient }

const delivered: Delivery[] = []

/** A channel that keeps what it was asked to send, so a test can say who was told what. */
const recorder: Channel = {
  name: 'recorder',
  send: async (message, recipient) => {
    delivered.push({ message, recipient })
    return { status: 'sent' }
  }
}

/**
 * Where an event's routing key lives: on the raw event the adapter kept as the incoming event's
 * metadata. Given explicitly, so what is under test is the notice's subscription and not how the
 * default extractor reads that metadata.
 */
const routingKey = (event: IncomingEvent): { key?: string, payload?: unknown } => ({
  key: event.metadata['detail-type'] as string | undefined,
  payload: event.metadata.detail
})

/** What an adapter hands the kernel when a domain event is published on a bus. */
const published = (name: string, detail: Record<string, unknown> = {}): IncomingEvent => makeIncomingEvent({
  'detail-type': name,
  detail
})

/** Who the application's directory knows, by id. */
const directory = async (id: string): Promise<Recipient> => ({ id, email: `${id}@example.test`, locale: 'en' })

const GUARDIAN_INVITED = 'identity.guardian.invited.v1'
const GUARDIAN_REMINDED = 'identity.guardian.reminded.v1'
const ACCOUNT_CLOSED = 'identity.account.closed.v1'
const DRAIN = 'worker.drain'

@Notice({ name: 'consent.needed', on: GUARDIAN_INVITED, channels: ['recorder'] })
class ConsentNeeded {
  recipients (event: { guardianId: string }): string { return event.guardianId }

  notify (event: { child: string }): NoticeContentInput {
    return { recorder: { subject: 'Consent needed', body: `Please confirm for ${event.child}.` } }
  }
}

@Notice({ name: 'account.closed', on: ACCOUNT_CLOSED, channels: ['recorder'] })
class AccountClosed {
  recipients (event: { accountId: string }): string { return event.accountId }

  notify (): NoticeContentInput {
    return { recorder: { subject: 'Account closed', body: 'Your account is closed.' } }
  }
}

/** A notice for the screen someone already has open, rather than for their mailbox. */
@Notice({ name: 'consent.reminder', on: GUARDIAN_REMINDED, channels: ['in-app'] })
class ConsentReminder {
  recipients (event: { guardianId: string }): string { return event.guardianId }

  notify (): NoticeContentInput {
    return { 'in-app': { body: 'Your consent is still needed.' } }
  }
}

/** The same notice, declared the other way: no decorator, so nothing registers the class for it. */
class ImperativeConsent {
  recipients (event: { guardianId: string }): string { return event.guardianId }

  notify (event: { child: string }): NoticeContentInput {
    return { recorder: { subject: 'Consent needed', body: `Please confirm for ${event.child}.` } }
  }
}

/** The consumer of a queue: a worker run by an event, as a provider adapter would run one per message. */
@KeyHandler()
class Consumer {
  private readonly worker: Worker

  constructor ({ worker }: { worker: Worker }) {
    this.worker = worker
  }

  // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
  @OnKey(DRAIN)
  async drain (): Promise<number> {
    return await this.worker.drain()
  }
}

/** The configuration every application below shares: a directory, a channel, and where the key is read. */
const configure = defineConfig((blueprint: IBlueprint) => {
  blueprint.set('stone.keyRouting.extractor', routingKey)
  blueprint.set('stone.notifications.recipients', directory)
  blueprint.add('stone.notifications.channels', [{ name: 'recorder', factory: () => recorder }])
})

beforeEach(() => { delivered.splice(0) })

describe('a notice that names a domain event', () => {
  // Providers register in the order the blueprints are listed, and a subscription must not care which
  // comes first: nothing here may ask for a service that only a later provider binds.
  it.each([
    ['the key router is registered before the notifications', [keyRoutingBlueprint, notificationsBlueprint]],
    ['the notifications are registered before the key router', [notificationsBlueprint, keyRoutingBlueprint]]
  ])('is told when the event arrives, with nobody calling the notifier, when %s', async (_order, blueprints: StoneBlueprint[]) => {
    const Application = defineStoneApp({ name: 'Notices' }, blueprints)
    const app = await createTestApp({ modules: [Application, ConsentNeeded, configure], envFile: false })

    await app.send(published(GUARDIAN_INVITED, { guardianId: 'g1', child: 'Ada' }))

    expect(delivered).toHaveLength(1)
    expect(delivered[0].recipient).toMatchObject({ id: 'g1', email: 'g1@example.test' })
    expect(delivered[0].message).toMatchObject({ subject: 'Consent needed', body: 'Please confirm for Ada.' })
  })

  it('is told the same way when it was declared imperatively', async () => {
    const Application = defineStoneApp({ name: 'Notices' }, [keyRoutingBlueprint, notificationsBlueprint])
    const declare = defineConfig((blueprint: IBlueprint) => {
      blueprint.add('stone.notifications.notices', [
        defineNotice(ImperativeConsent, { name: 'consent.needed', on: GUARDIAN_INVITED, channels: ['recorder'] })
      ])
    })
    const app = await createTestApp({ modules: [Application, configure, declare], envFile: false })

    await app.send(published(GUARDIAN_INVITED, { guardianId: 'g1', child: 'Ada' }))

    expect(delivered.map(({ message }) => message.body)).toEqual(['Please confirm for Ada.'])
  })

  it('hears only the event it named', async () => {
    const Application = defineStoneApp({ name: 'Notices' }, [keyRoutingBlueprint, notificationsBlueprint])
    const app = await createTestApp({ modules: [Application, ConsentNeeded, AccountClosed, configure], envFile: false })

    await app.send(published(ACCOUNT_CLOSED, { accountId: 'a1' }))
    await app.send(published(GUARDIAN_INVITED, { guardianId: 'g1', child: 'Ada' }))
    await app.send(published(ACCOUNT_CLOSED, { accountId: 'a2' }))

    expect(delivered.map(({ message, recipient }) => [recipient.id, message.subject])).toEqual([
      ['a1', 'Account closed'],
      ['g1', 'Consent needed'],
      ['a2', 'Account closed']
    ])
  })

  it('works when the application is activated by its decorators', async () => {
    @Notifications({ default: ['recorder'] })
    @KeyRouting({ extractor: routingKey })
    @StoneApp({ name: 'Declarative' })
    class Application {}

    const app = await createTestApp({ modules: [Application, ConsentNeeded, configure], envFile: false })

    await app.send(published(GUARDIAN_INVITED, { guardianId: 'g1', child: 'Ada' }))

    expect(delivered.map(({ message }) => message.body)).toEqual(['Please confirm for Ada.'])
  })
})

// The key router is listed last in both: it builds the `Consumer` below when it registers, and the
// `Consumer` asks for the worker, which the queue binds. What varies is the order of the two modules
// under test.
describe.each([
  ['the queue is registered before the notifications', [queueBlueprint, notificationsBlueprint, keyRoutingBlueprint]],
  ['the notifications are registered before the queue', [notificationsBlueprint, queueBlueprint, keyRoutingBlueprint]]
])('delivery out of band, when %s', (_order, blueprints: StoneBlueprint[]) => {
  it('queues what the event decided, and a worker delivers it', async () => {
    const Application = defineStoneApp({ name: 'OutOfBand' }, blueprints)
    const app = await createTestApp({ modules: [Application, ConsentNeeded, Consumer, configure], envFile: false })

    const receipt = (await app.send(published(GUARDIAN_INVITED, { guardianId: 'g1', child: 'Ada' }))).json<NotificationReceipt>()

    // Decided in the request, delivered by nobody yet: that is what "out of band" means.
    expect(receipt.queued).toBe(true)
    expect(delivered).toEqual([])

    const processed = (await app.send(published(DRAIN))).json<number>()

    expect(processed).toBe(1)
    expect(delivered).toHaveLength(1)
    expect(delivered[0].recipient).toMatchObject({ id: 'g1', email: 'g1@example.test' })
    expect(delivered[0].message.body).toBe('Please confirm for Ada.')
  })
})

describe('delivery out of band, when the application is activated by its decorators', () => {
  it('queues what the event decided, and a worker delivers it', async () => {
    // Decorators apply from the bottom up, so the key router, which builds the `Consumer`, goes on last.
    @KeyRouting({ extractor: routingKey })
    @Notifications({ default: ['recorder'] })
    @Queue({ driver: 'memory' })
    @StoneApp({ name: 'Declarative' })
    class Application {}

    const app = await createTestApp({ modules: [Application, ConsentNeeded, Consumer, configure], envFile: false })

    const receipt = (await app.send(published(GUARDIAN_INVITED, { guardianId: 'g1', child: 'Ada' }))).json<NotificationReceipt>()

    expect(receipt.queued).toBe(true)
    expect(delivered).toEqual([])

    await app.send(published(DRAIN))

    expect(delivered.map(({ message }) => message.body)).toEqual(['Please confirm for Ada.'])
  })
})

/** The application's own entry point, for an application with no key router: it either asks for a notification, or runs the worker. */
class Office {
  private readonly notifier: Notifier
  private readonly worker: Worker

  constructor ({ notifier, worker }: { notifier: Notifier, worker: Worker }) {
    this.notifier = notifier
    this.worker = worker
  }

  async handle (event: IncomingEvent): Promise<unknown> {
    return event.metadata.drain === true
      ? await this.worker.drain()
      : await this.notifier.notify({ id: 'u1' }, 'welcome', {}, { channels: ['recorder'] })
  }
}

describe.each([
  ['the queue is registered before the notifications', [queueBlueprint, notificationsBlueprint]],
  ['the notifications are registered before the queue', [notificationsBlueprint, queueBlueprint]]
])('a notification asked for by the application, when %s', (_order, blueprints: StoneBlueprint[]) => {
  it('is queued by the notifier, and performed by a worker', async () => {
    const Application = defineStoneApp(Office, { name: 'Office', isClass: true }, blueprints)
    const welcome = defineConfig((blueprint: IBlueprint) => {
      blueprint.set('stone.notifications.templates', { welcome: { subject: 'Welcome', body: 'Glad to see you.' } })
      blueprint.add('stone.notifications.channels', [{ name: 'recorder', factory: () => recorder }])
    })
    const app = await createTestApp({ modules: [Application, welcome], envFile: false })

    const receipt = (await app.send(makeIncomingEvent())).json<NotificationReceipt>()

    expect(receipt.queued).toBe(true)
    expect(delivered).toEqual([])

    expect((await app.send(makeIncomingEvent({ drain: true }))).json<number>()).toBe(1)
    expect(delivered).toHaveLength(1)
    expect(delivered[0].recipient).toMatchObject({ id: 'u1' })
    expect(delivered[0].message).toMatchObject({ subject: 'Welcome', body: 'Glad to see you.' })
  })
})

describe('the in-app channel', () => {
  /** What an open tab would receive: whatever is broadcast on the recipient's own channel. */
  const listen = (channel: string): { received: unknown[], stop: () => void } => {
    const received: unknown[] = []
    const stop = MemoryBroadcaster.create().on(channel, (message) => { received.push(message) })

    return { received, stop }
  }

  /** The application's own entry point: someone does something, and someone is told. */
  class Welcome {
    private readonly notifier: Notifier

    constructor ({ notifier }: { notifier: Notifier }) {
      this.notifier = notifier
    }

    async handle (): Promise<NotificationReceipt> {
      return await this.notifier.notify({ id: 'u1' }, 'welcome', {}, { channels: ['in-app'] })
    }
  }

  const welcoming = defineConfig((blueprint: IBlueprint) => {
    blueprint.set('stone.notifications.templates', { welcome: { subject: 'Welcome', body: 'Glad to see you.' } })
    blueprint.add('stone.notifications.channels', [{ name: 'in-app', driver: 'in-app' }])
  })

  it('broadcasts to the open tab through the realtime module the application enabled', async () => {
    const Application = defineStoneApp(Welcome, { name: 'InApp', isClass: true }, [notificationsBlueprint, realtimeBlueprint])
    const app = await createTestApp({ modules: [Application, welcoming], envFile: false })
    const tab = listen('user.u1.notifications')

    try {
      const receipt = (await app.send(makeIncomingEvent())).json<NotificationReceipt>()

      expect(receipt.deliveries).toMatchObject([{ status: 'sent', channel: 'in-app' }])
      expect(tab.received).toMatchObject([{
        channel: 'user.u1.notifications',
        event: 'notification',
        payload: { subject: 'Welcome', body: 'Glad to see you.', locale: 'en' }
      }])
    } finally {
      tab.stop()
    }
  })

  it('broadcasts when the application is activated by its decorators', async () => {
    @Notifications()
    @Realtime({ driver: 'memory' })
    @StoneApp({ name: 'InApp' })
    class Application extends Welcome {}

    const app = await createTestApp({ modules: [Application, welcoming], envFile: false })
    const tab = listen('user.u1.notifications')

    try {
      await app.send(makeIncomingEvent())

      expect(tab.received).toHaveLength(1)
    } finally {
      tab.stop()
    }
  })

  it('carries an event all the way: published, queued, delivered by the worker, broadcast to the tab', async () => {
    const Application = defineStoneApp(
      { name: 'WholePath' },
      [queueBlueprint, realtimeBlueprint, notificationsBlueprint, keyRoutingBlueprint]
    )
    const inApp = defineConfig((blueprint: IBlueprint) => {
      blueprint.add('stone.notifications.channels', [{ name: 'in-app', driver: 'in-app' }])
    })
    const app = await createTestApp({ modules: [Application, ConsentReminder, Consumer, configure, inApp], envFile: false })
    const tab = listen('user.g1.notifications')

    try {
      await app.send(published(GUARDIAN_REMINDED, { guardianId: 'g1' }))
      expect(tab.received).toEqual([])

      await app.send(published(DRAIN))

      expect(tab.received).toMatchObject([{
        channel: 'user.g1.notifications',
        event: 'notification',
        payload: { body: 'Your consent is still needed.' }
      }])
    } finally {
      tab.stop()
    }
  })
})

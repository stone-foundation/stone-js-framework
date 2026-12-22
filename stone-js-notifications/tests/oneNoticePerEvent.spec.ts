import { Notice } from '../src/decorators/Notice'
import { defineNotice } from '../src/defineNotice'
import { notificationsBlueprint } from '../src/options/NotificationsBlueprint'
import { Channel, NoticeContentInput, Recipient, RenderedNotification } from '../src/declarations'
import { createTestApp, makeIncomingEvent } from '@stone-js/testing'
import { defineConfig, defineStoneApp, IBlueprint, IncomingEvent } from '@stone-js/core'
import { keyRoutingBlueprint } from '@stone-js/router'

/**
 * An event reaches one notice. The key router keeps one handler per key and the last one registered
 * wins, so a second notice for the same event used to replace the first without a word: the first
 * never ran, and nothing said so. These tests boot real applications and drive them with events.
 */

interface Delivery { message: RenderedNotification, recipient: Recipient }

const delivered: Delivery[] = []

const recording = (name: string): Channel => ({
  name,
  send: async (message, recipient) => {
    delivered.push({ message, recipient })
    return { status: 'sent' }
  }
})

const routingKey = (event: IncomingEvent): { key?: string, payload?: unknown } => ({
  key: event.metadata['detail-type'] as string | undefined,
  payload: event.metadata.detail
})

const published = (name: string, detail: Record<string, unknown> = {}): IncomingEvent => makeIncomingEvent({
  'detail-type': name,
  detail
})

const directory = async (id: string): Promise<Recipient> => ({ id, email: `${id}@example.test`, locale: 'en' })

const GUARDIAN_INVITED = 'identity.guardian.invited.v1'

@Notice({ name: 'consent.needed', on: GUARDIAN_INVITED, channels: ['recorder'] })
class ConsentNeeded {
  recipients (event: { guardianId: string }): string { return event.guardianId }

  notify (): NoticeContentInput {
    return { recorder: { subject: 'Consent needed', body: 'Please confirm.' } }
  }
}

@Notice({ name: 'consent.audit', on: GUARDIAN_INVITED, channels: ['recorder'] })
class ConsentAudit {
  recipients (event: { guardianId: string }): string { return event.guardianId }

  notify (): NoticeContentInput {
    return { recorder: { subject: 'Consent audit', body: 'An invitation was sent.' } }
  }
}

/** Several channels and several people, from one notice: how an event tells more than one thing. */
@Notice({ name: 'consent.everywhere', on: GUARDIAN_INVITED, channels: ['recorder', 'archive'] })
class ConsentEverywhere {
  recipients (event: { guardianId: string, adminId: string }): string[] { return [event.guardianId, event.adminId] }

  notify (_event: unknown, { recipient }: { recipient: Recipient }): NoticeContentInput {
    return recipient.id === 'admin'
      ? { recorder: { subject: 'Invitation sent', body: 'A guardian was invited.' }, archive: { body: 'invited' } }
      : { recorder: { subject: 'Consent needed', body: 'Please confirm.' }, archive: { body: 'invited' } }
  }
}

const configure = defineConfig((blueprint: IBlueprint) => {
  blueprint.set('stone.keyRouting.extractor', routingKey)
  blueprint.set('stone.notifications.recipients', directory)
  blueprint.add('stone.notifications.channels', [
    { name: 'recorder', factory: () => recording('recorder') },
    { name: 'archive', factory: () => recording('archive') }
  ])
})

const application = defineStoneApp({ name: 'OneNoticePerEvent' }, [keyRoutingBlueprint, notificationsBlueprint])

beforeEach(() => { delivered.splice(0) })

describe('two notices for one event', () => {
  it('refuse to start, and the error names the event and both notices', async () => {
    const boot = createTestApp({ modules: [application, ConsentNeeded, ConsentAudit, configure], envFile: false })

    await expect(boot).rejects.toMatchObject({ name: 'NotificationConfigurationError', code: 'NOTIFICATION_CONFIGURATION_ERROR' })
    await expect(boot).rejects.toThrow(GUARDIAN_INVITED)
    await expect(boot).rejects.toThrow(/ConsentNeeded/)
    await expect(boot).rejects.toThrow(/ConsentAudit/)
    await expect(boot).rejects.toThrow(/consent\.needed/)
    await expect(boot).rejects.toThrow(/consent\.audit/)
  })

  it('refuse to start whichever way each one was declared', async () => {
    const imperative = defineConfig((blueprint: IBlueprint) => {
      blueprint.add('stone.notifications.notices', [
        defineNotice(ConsentAudit, { name: 'consent.audit', on: GUARDIAN_INVITED, channels: ['recorder'] })
      ])
    })

    await expect(createTestApp({ modules: [application, ConsentNeeded, configure, imperative], envFile: false }))
      .rejects.toThrow(/ConsentNeeded.*ConsentAudit|ConsentAudit.*ConsentNeeded/s)
  })

  it('are named by their name alone when one of them has no class, and a third is named too', async () => {
    const declared = defineConfig((blueprint: IBlueprint) => {
      blueprint.add('stone.notifications.notices', [
        defineNotice({ recipients: () => 'g1', notify: () => 'inline' }, { name: 'consent.inline', on: GUARDIAN_INVITED }, false),
        defineNotice(ConsentEverywhere, { name: 'consent.everywhere', on: GUARDIAN_INVITED })
      ])
    })

    const boot = createTestApp({ modules: [application, ConsentNeeded, configure, declared], envFile: false })

    await expect(boot).rejects.toThrow(/3 notices react to the event 'identity\.guardian\.invited\.v1': 'consent\.needed' \(ConsentNeeded\), 'consent\.inline', 'consent\.everywhere' \(ConsentEverywhere\)\./)
  })

  it('do not stop two notices that react to two different events', async () => {
    const other = defineConfig((blueprint: IBlueprint) => {
      blueprint.add('stone.notifications.notices', [
        defineNotice(ConsentAudit, { name: 'consent.audit', on: 'identity.guardian.audited.v1', channels: ['recorder'] })
      ])
    })
    const app = await createTestApp({ modules: [application, ConsentNeeded, configure, other], envFile: false })

    await app.send(published(GUARDIAN_INVITED, { guardianId: 'g1' }))
    await app.send(published('identity.guardian.audited.v1', { guardianId: 'g1' }))

    expect(delivered.map(({ message }) => message.subject)).toEqual(['Consent needed', 'Consent audit'])
  })

  it('do not stop one notice declared twice: it is one notice, not two', async () => {
    const again = defineConfig((blueprint: IBlueprint) => {
      blueprint.add('stone.notifications.notices', [
        defineNotice(ConsentNeeded, { name: 'consent.needed', on: GUARDIAN_INVITED, channels: ['recorder'] })
      ])
    })
    const app = await createTestApp({ modules: [application, ConsentNeeded, configure, again], envFile: false })

    await app.send(published(GUARDIAN_INVITED, { guardianId: 'g1' }))

    expect(delivered.map(({ message }) => message.subject)).toEqual(['Consent needed'])
  })
})

describe('one notice for one event', () => {
  it('reaches several people through several channels, which is how an event says several things', async () => {
    const app = await createTestApp({ modules: [application, ConsentEverywhere, configure], envFile: false })

    await app.send(published(GUARDIAN_INVITED, { guardianId: 'g1', adminId: 'admin' }))

    expect(delivered.map(({ message, recipient }) => `${recipient.id}:${message.body}`).sort()).toEqual([
      'admin:A guardian was invited.',
      'admin:invited',
      'g1:Please confirm.',
      'g1:invited'
    ])
  })
})

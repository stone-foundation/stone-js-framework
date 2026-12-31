import { defineNotice } from '../src/defineNotice'
import { keyRoutingBlueprint } from '@stone-js/router'
import { notificationsBlueprint } from '../src/options/NotificationsBlueprint'
import { createTestApp, makeIncomingEvent } from '@stone-js/testing'
import { Channel, NoticeContentInput, Recipient, RenderedNotification } from '../src/declarations'
import { defineConfig, defineStoneApp, IBlueprint, IContainer, IncomingEvent } from '@stone-js/core'

/**
 * `defineNotice(module, options)` says which form `module` is the way every other `define*` does:
 * `isClass` and `isFactory` in the options. A boolean in third position, which no other helper has,
 * still works and is deprecated. Each form is declared, the application boots, an event arrives.
 */

const delivered: RenderedNotification[] = []

const recorder: Channel = {
  name: 'recorder',
  send: async (message) => {
    delivered.push(message)
    return { status: 'sent' }
  }
}

const GUARDIAN_INVITED = 'identity.guardian.invited.v1'

const published = (): IncomingEvent => makeIncomingEvent({
  'detail-type': GUARDIAN_INVITED,
  detail: { guardianId: 'g1' }
})

const directory = async (id: string): Promise<Recipient> => ({ id, email: `${id}@example.test`, locale: 'en' })

const content = (body: string): NoticeContentInput => ({ recorder: { subject: 'Consent needed', body } })

class AClass {
  recipients (event: { guardianId: string }): string { return event.guardianId }
  notify (): NoticeContentInput { return content('from a class') }
}

const anInstance = {
  recipients: (event: { guardianId: string }): string => event.guardianId,
  notify: (): NoticeContentInput => content('from an instance')
}

/** The factory is given the container, as the factory form is everywhere else. */
const aFactory = (container: IContainer): typeof anInstance => ({
  recipients: (event: { guardianId: string }) => event.guardianId,
  notify: () => content(container.has('blueprint') ? 'from a factory that saw the container' : 'from a factory with no container')
})

const configure = defineConfig((blueprint: IBlueprint) => {
  blueprint.set('stone.keyRouting.extractor', (event: IncomingEvent) => ({ key: event.metadata['detail-type'] as string, payload: event.metadata.detail }))
  blueprint.set('stone.notifications.recipients', directory)
  blueprint.add('stone.notifications.channels', [{ name: 'recorder', factory: () => recorder }])
})

const bodyOfNoticeDeclaredBy = async (declare: () => unknown): Promise<string[]> => {
  const declared = defineConfig((blueprint: IBlueprint) => { blueprint.add('stone.notifications.notices', [declare() as any]) })
  const application = defineStoneApp({ name: 'NoticeForms' }, [keyRoutingBlueprint, notificationsBlueprint])
  const app = await createTestApp({ modules: [application, configure, declared], envFile: false })

  delivered.splice(0)
  await app.send(published())

  return delivered.map(({ body }) => body)
}

const metadata = { name: 'consent.needed', on: GUARDIAN_INVITED, channels: ['recorder'] }

describe('defineNotice', () => {
  it('declares a class with no flag at all, the form the decorator has', async () => {
    expect(await bodyOfNoticeDeclaredBy(() => defineNotice(AClass, metadata))).toEqual(['from a class'])
  })

  it('declares a class when the options say `isClass: true`', async () => {
    expect(await bodyOfNoticeDeclaredBy(() => defineNotice(AClass, { ...metadata, isClass: true }))).toEqual(['from a class'])
  })

  it('declares an object that answers `notify` when the options say `isClass: false`', async () => {
    expect(await bodyOfNoticeDeclaredBy(() => defineNotice(anInstance, { ...metadata, isClass: false }))).toEqual(['from an instance'])
  })

  it('declares a factory when the options say `isFactory: true`, and gives it the container', async () => {
    expect(await bodyOfNoticeDeclaredBy(() => defineNotice(aFactory, { ...metadata, isFactory: true })))
      .toEqual(['from a factory that saw the container'])
  })

  it('still accepts the boolean in third position, which is deprecated', async () => {
    expect(await bodyOfNoticeDeclaredBy(() => defineNotice(anInstance, metadata, false))).toEqual(['from an instance'])
    expect(await bodyOfNoticeDeclaredBy(() => defineNotice(AClass, metadata, true))).toEqual(['from a class'])
  })

  it('writes what it declared: the options carry the form, and the declaration keeps one answer to "is it a class?"', () => {
    expect(defineNotice(AClass, metadata)).toEqual({ ...metadata, module: AClass, isClass: true })
    expect(defineNotice(anInstance, { ...metadata, isClass: false })).toEqual({ ...metadata, module: anInstance, isClass: false })
    expect(defineNotice(aFactory, { ...metadata, isFactory: true })).toEqual({ ...metadata, module: aFactory, isClass: false, isFactory: true })
  })
})

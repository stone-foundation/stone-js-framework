import { Config } from '@stone-js/config'
import { Container } from '@stone-js/service-container'
import { Notifier } from '../../src/Notifier'
import { NotificationManager } from '../../src/NotificationManager'
import { NotificationServiceProvider } from '../../src/NotificationServiceProvider'
import { type Channel, type Recipient, type RenderedNotification } from '../../src/declarations'
import { codeBlocks, runSnippet, type SnippetModules } from './readmeSnippets'

/** What the snippets import: this package is read from its sources, the others from their builds. */
const modules: SnippetModules = {
  '@stone-js/core': async () => await import('@stone-js/core')
}

/**
 * The "Tell someone something" snippet, run as written: it is read from the README itself, compiled the
 * way the build compiles it, and resolved by the real container, which hands a class that asks for
 * `notifier` the real notifier, bound the way the module's blueprint binds it. The channel is one the application declares, which
 * records what reaches it instead of reaching a person: the one thing that cannot run here.
 */
describe('README: Tell someone something', () => {
  afterEach(() => { NotificationManager.setInstance(undefined) })

  it('a service that asks for `notifier` tells the person the id names, by template key', async () => {
    const [snippet] = codeBlocks('Tell someone something')
    const { GuardianshipService } = await runSnippet(snippet, modules)

    const sent: Array<{ message: RenderedNotification, recipient: Recipient }> = []
    const recorder: Channel = { name: 'recorder', send: async (message, recipient) => { sent.push({ message, recipient }); return { status: 'sent' } } }

    const container = Container.create()
    const blueprint = Config.create({
      stone: {
        notifications: {
          default: ['recorder'],
          channels: [{ name: 'recorder', factory: () => recorder }],
          recipients: async (id: string) => ({ id, email: `${id}@example.test` }),
          templates: { 'guardianship.consent_needed': 'Consent is needed for {{child}}.' }
        }
      }
    })
    container.instance('blueprint', blueprint)
    new NotificationServiceProvider(container as any).register()
    // The notifier is a service the module's blueprint declares (the container binds it before any
    // provider): a bare container has no blueprint to declare it, so the test binds it the same way.
    container.singletonIf(Notifier, () => new Notifier({ blueprint, container: container as any })).alias(Notifier, ['notifier'])

    await container.resolve<any>(GuardianshipService).invite('g1', 'Ana')

    expect(sent).toHaveLength(1)
    expect(sent[0].recipient).toMatchObject({ id: 'g1', email: 'g1@example.test' })
    expect(JSON.stringify(sent[0].message)).toContain('Ana')
  })
})

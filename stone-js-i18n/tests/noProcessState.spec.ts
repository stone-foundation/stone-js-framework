import * as helpers from '../src/helpers'
import { I18nManager } from '../src/I18nManager'
import { I18nError } from '../src/errors/I18nError'
import { I18nServiceProvider } from '../src/I18nServiceProvider'

/**
 * The translator belongs to the event: nothing in the process keeps one.
 *
 * `I18nManager.setInstance` published the manager of the last event that booted, and a standalone `t()`
 * and the fallback of `translatorFor(event)` read it. Two requests running at the same moment, in two
 * languages, could each be answered in the other's. The manager is a service of the container now, and
 * the event carries its translator: `constructor ({ i18n })`, `translatorFor(event)`, `useT()`.
 */

const resources = {
  en: { translation: { hello: 'Hello' } },
  fr: { translation: { hello: 'Bonjour' } }
}

/** What the provider binds, for one event: the real provider on a container that keeps what it is given. */
function boot (locale: string): I18nManager {
  const bound = new Map<unknown, unknown>()
  const container: any = {
    make: (key: unknown) => (key === 'logger' ? { warn: () => {} } : { get: () => ({ locale, locales: ['en', 'fr'], resources }) }),
    instanceIf: (key: unknown, value: unknown) => { bound.set(key, value); return container },
    alias: () => container
  }
  new I18nServiceProvider(container).register()

  return bound.get(I18nManager) as I18nManager
}

describe('i18n keeps nothing for the process', () => {
  it('has no accessor for a process-wide manager, and no standalone t()', () => {
    expect(Object.getOwnPropertyNames(I18nManager).filter((name) => /instance/i.test(name))).toEqual([])
    expect('t' in helpers).toBe(false)
  })

  it('gives each event its own manager, whichever event booted last', async () => {
    const first = boot('en')
    const second = boot('fr')

    expect(second).not.toBe(first)
    expect(first.t('hello')).toBe('Hello')
    expect(second.t('hello')).toBe('Bonjour')

    // Moving the last one to another locale, as `SetLocaleMiddleware` does for its request, leaves the
    // first one alone.
    await second.setLocale('en')
    await first.setLocale('fr')
    expect(second.getLocale()).toBe('en')
    expect(first.getLocale()).toBe('fr')
  })

  it('answers with the translator the event carries', () => {
    const bound = boot('fr').forLocale('fr')
    const event = { getMetadataValue: () => bound }

    expect(helpers.translatorFor(event as any)).toBe(bound)
    expect(helpers.translatorFor(event as any).t('hello')).toBe('Bonjour')
  })

  it('refuses to guess a translator for an event that has none, and says what is missing', () => {
    // It used to answer with the manager of whichever event booted last: a request in French could be
    // answered in English, with nothing to say why.
    boot('en')

    for (const event of [{}, { getMetadataValue: () => undefined }]) {
      expect(() => helpers.translatorFor(event)).toThrow(I18nError)
      expect(() => helpers.translatorFor(event)).toThrow(/SetLocaleMiddleware/)
      expect(() => helpers.translatorFor(event)).toThrow(/constructor \(\{ i18n \}\)/)
    }
  })
})

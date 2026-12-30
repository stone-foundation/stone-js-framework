import { I18nManager } from '../src/I18nManager'
import { translatorFor } from '../src/helpers'

const resources = {
  en: {
    translation: { greeting: 'Hello' },
    landing: { hero: { title: 'Build once' }, faq: { items: [{ q: 'Free?' }, { q: 'Fast?' }] }, cta: { label: 'Start' }, shared: 'landing' },
    common: { shared: 'common', onlyCommon: 'only common' }
  },
  fr: {
    landing: { hero: { title: 'Construisez une fois' }, faq: { items: [{ q: 'Gratuit ?' }] } }
  }
}

const manager = (): I18nManager => I18nManager.create({
  locale: 'en',
  fallbackLocale: 'en',
  locales: ['en', 'fr'],
  resources: structuredClone(resources)
})

describe('a namespaced translator you can call', () => {
  it('reads like a function: t(key) is t.t(key)', () => {
    const t = manager().forNamespace('landing')

    expect(typeof t).toBe('function')
    expect(t('hero.title')).toBe('Build once')
    expect(t('hero.title')).toBe(t.t('hero.title'))
  })

  it('tries a list of namespaces in order, the first one holding the key wins', () => {
    const t = manager().forNamespace(['landing', 'common'])

    expect(t('shared')).toBe('landing')
    expect(t('onlyCommon')).toBe('only common')
  })

  it('binds no namespace at all when given none, and is still callable', () => {
    const i18n = manager()
    const bound = i18n.forNamespace('landing')

    expect(i18n.forNamespace()('greeting')).toBe('Hello')
    expect(i18n.forNamespace()('hero.title')).toBe('hero.title')
    expect(i18n.forNamespace([])('greeting')).toBe('Hello')
    // Binding again replaces the previous binding: none goes back to the default namespace.
    expect(bound('hero.title')).toBe('Build once')
    expect(bound.forNamespace()('hero.title')).toBe('hero.title')
    expect(bound.forNamespace()('greeting')).toBe('Hello')
  })

  it('lets a call name its own namespace over the bound one', () => {
    expect(manager().forNamespace('landing')('shared', { ns: 'common' })).toBe('common')
  })

  it('carries the rest of the service on the same object', () => {
    const t = manager().forNamespace('landing')

    expect(t.has('hero.title')).toBe(true)
    expect(t.has('nope')).toBe(false)
    expect(t.items<{ q: string }>('faq.items')).toEqual([{ q: 'Free?' }, { q: 'Fast?' }])
    expect(t.object<{ label: string }>('cta')).toEqual({ label: 'Start' })
    expect(t.number(1234.5)).toBe(new Intl.NumberFormat('en').format(1234.5))
    expect(t.dir()).toBe('ltr')
    expect(t.raw).toBeDefined()
  })

  it('keeps working when a method is pulled off it', () => {
    const { t, items } = manager().forNamespace('landing')

    expect(t('hero.title')).toBe('Build once')
    expect(items<{ q: string }>('faq.items')).toHaveLength(2)
  })

  it('stays callable through the next derivation, in either order', () => {
    const a = manager().forNamespace('landing').forLocale('fr')
    const b = manager().forLocale('fr').forNamespace('landing')

    expect(a('hero.title')).toBe('Construisez une fois')
    expect(b('hero.title')).toBe('Construisez une fois')
    expect(a.locale).toBe('fr')
    expect(b.items<{ q: string }>('faq.items')).toEqual([{ q: 'Gratuit ?' }])
  })

  it('is still a translator of the manager, never the manager itself', () => {
    const i18n = manager()
    const t = i18n.forNamespace('landing')

    expect(t).toBeInstanceOf(I18nManager)
    expect('forNamespace' in t).toBe(true)
    expect('nonsense' in t).toBe(false)
    expect(typeof i18n).toBe('object')
    expect(i18n.t('hero.title')).toBe('hero.title')
  })

  it('follows the locale the shared instance is moved to, as an unbound translator does', async () => {
    const i18n = manager()
    const t = i18n.forNamespace('landing')
    expect(t.locale).toBe('en')

    // `SetLocaleMiddleware` moves the request's own instance to the request locale before any handler runs.
    await i18n.setLocale('fr')

    expect(t.locale).toBe('fr')
    expect(t('hero.title')).toBe('Construisez une fois')
  })

  it('is fixed to its locale when it was bound to one', async () => {
    const i18n = manager()
    const t = i18n.forLocale('fr').forNamespace('landing')
    await i18n.setLocale('en')

    expect(t('hero.title')).toBe('Construisez une fois')
  })

  it('falls back to the default locale the way the translator does', () => {
    expect(manager().forLocale('fr').forNamespace('landing')('cta.label')).toBe('Start')
  })

  it('does not bind the service it was derived from', () => {
    const i18n = manager()
    i18n.forNamespace('landing')

    expect(i18n.t('hero.title')).toBe('hero.title')
  })

  it('is what the request carries: the translator of an event is callable too', () => {
    const request = manager().forLocale('fr')
    const event = { getMetadataValue: (key: string) => (key === 'i18n' ? request : undefined) } as unknown as Parameters<typeof translatorFor>[0]

    expect(translatorFor(event).forNamespace('landing')('hero.title')).toBe('Construisez une fois')
    expect(request('greeting')).toBe('Hello')
  })
})

import { I18nManager } from '../src/I18nManager'
import { translatorFor } from '../src/helpers'
import { SetLocaleMiddleware } from '../src/middleware/SetLocaleMiddleware'

/**
 * Catalogs shaped like a real site's: sentences, a plural, a list of entries, an object, and the
 * same key in two namespaces to see which one wins. French is deliberately incomplete, so every
 * lookup that falls back to English is seen doing so.
 */
const resources = {
  en: {
    translation: { greeting: 'Hello', title: 'Default title' },
    landing: {
      hero: { title: 'Build once', cta: { label: 'Start', href: '/docs' } },
      faq: { items: [{ q: 'Is it free?', a: 'Yes.' }, { q: 'Is it fast?', a: 'Yes.' }, { q: 'Hi {{name}}', a: 'Untouched' }] },
      stats: { 0: { n: 12 }, 1: { n: 7 }, 10: { n: 3 }, 2: { n: 5 } },
      tags: ['alpha', 'beta'],
      plain: { a: 'x', b: 'y' },
      numbers: [1, 2, 3],
      flags: { on: true, count: 0 },
      shared: 'landing shared',
      cart: { items_one: '{{count}} card', items_other: '{{count}} cards' }
    },
    common: { shared: 'common shared', nav: ['Docs', 'Blog'], onlyCommon: 'only in common' }
  },
  fr: {
    landing: {
      hero: { title: 'Construisez une fois' },
      faq: { items: [{ q: 'Est-ce gratuit ?', a: 'Oui.' }] },
      cart: { items_one: '{{count}} carte', items_many: '{{count}} cartes', items_other: '{{count}} cartes' }
    },
    common: { shared: 'commun partagé' }
  }
}

const create = (overrides = {}): I18nManager => I18nManager.create({
  locale: 'en',
  fallbackLocale: 'en',
  locales: ['en', 'fr'],
  resources: structuredClone(resources),
  ...overrides
})

describe('forNamespace', () => {
  it('binds lookups to a namespace, so the call does not repeat it', () => {
    const t = create().forNamespace('landing')

    expect(t.t('hero.title')).toBe('Build once')
    expect(t.has('hero.title')).toBe(true)
    // The same key without the binding looks in the default namespace and finds nothing.
    expect(create().t('hero.title')).toBe('hero.title')
  })

  it('does not bind the translator it was derived from', () => {
    const i18n = create()
    i18n.forNamespace('landing')

    expect(i18n.t('hero.title')).toBe('hero.title')
    expect(i18n.t('greeting')).toBe('Hello')
  })

  it('tries a list of namespaces in order, the first one holding the key wins', () => {
    const i18n = create()

    expect(i18n.forNamespace(['landing', 'common']).t('shared')).toBe('landing shared')
    expect(i18n.forNamespace(['common', 'landing']).t('shared')).toBe('common shared')
    // A key only the second namespace has is still found.
    expect(i18n.forNamespace(['landing', 'common']).t('onlyCommon')).toBe('only in common')
  })

  it('resolves the namespace order before the fallback locale, exactly as `t` with an `ns` list does', () => {
    // `common.shared` exists in French, `landing.shared` only in English (via fallback). The first
    // namespace is exhausted, fallback included, before the second is looked at.
    const fr = create().forLocale('fr')

    expect(fr.forNamespace(['landing', 'common']).t('shared')).toBe('landing shared')
    expect(fr.forNamespace(['common', 'landing']).t('shared')).toBe('commun partagé')
    expect(fr.t('shared', { ns: ['common', 'landing'] })).toBe('commun partagé')
  })

  it('lets an explicit `ns` in the call win over the binding', () => {
    const t = create().forNamespace('landing')

    expect(t.t('shared', { ns: 'common' })).toBe('common shared')
    expect(t.t('shared', { ns: ['common', 'landing'] })).toBe('common shared')
    expect(t.has('shared', { ns: 'common' })).toBe(true)
    expect(t.has('onlyCommon')).toBe(false)
    expect(t.has('onlyCommon', { ns: 'common' })).toBe(true)
  })

  it('treats an empty `ns` list in a call as "not given"', () => {
    expect(create().forNamespace('landing').t('hero.title', { ns: [] })).toBe('Build once')
  })

  it('reads `has` across a list of namespaces', () => {
    const t = create().forNamespace(['landing', 'common'])

    expect(t.has('onlyCommon')).toBe(true)
    expect(t.has('hero.title')).toBe(true)
    expect(t.has('nowhere')).toBe(false)
    expect(create().has('onlyCommon', { ns: ['landing', 'common'] })).toBe(true)
  })

  it('keeps plural selection working through the binding', () => {
    const en = create().forNamespace('landing')
    const fr = create().forLocale('fr').forNamespace('landing')

    expect(en.t('cart.items', { count: 1 })).toBe('1 card')
    expect(en.t('cart.items', { count: 4 })).toBe('4 cards')
    expect(fr.t('cart.items', { count: 1 })).toBe('1 carte')
    expect(fr.t('cart.items', { count: 4 })).toBe('4 cartes')
  })

  it('binds again by replacing, and an empty list goes back to the default namespace', () => {
    const i18n = create()
    const landing = i18n.forNamespace('landing')

    expect(landing.forNamespace('common').t('shared')).toBe('common shared')
    expect(landing.forNamespace([]).t('greeting')).toBe('Hello')
  })

  it('does not alias the list it was given', () => {
    const namespaces = ['landing']
    const t = create().forNamespace(namespaces)
    namespaces[0] = 'common'

    expect(t.t('shared')).toBe('landing shared')
  })

  describe('with a bound locale', () => {
    it('forNamespace keeps the locale of a locale-bound translator', () => {
      const t = create().forLocale('fr').forNamespace('landing')

      expect(t.locale).toBe('fr')
      expect(t.t('hero.title')).toBe('Construisez une fois')
    })

    it('forLocale keeps the namespaces of a namespace-bound translator', () => {
      const t = create().forNamespace('landing').forLocale('fr')

      expect(t.locale).toBe('fr')
      expect(t.t('hero.title')).toBe('Construisez une fois')
      expect(t.items('faq.items')).toHaveLength(1)
    })

    it('gives the same translator in either order', () => {
      const i18n = create()
      const a = i18n.forLocale('fr').forNamespace(['landing', 'common'])
      const b = i18n.forNamespace(['landing', 'common']).forLocale('fr')

      expect(a.getLocale()).toBe(b.getLocale())
      expect(a.t('shared')).toBe(b.t('shared'))
      expect(a.t('cart.items', { count: 2 })).toBe(b.t('cart.items', { count: 2 }))
      expect(a.number(1234.5)).toBe(b.number(1234.5))
    })

    it('keeps the configured locale, the time zone and the rest of the state', () => {
      const t = create({ timeZone: 'America/Port-au-Prince' }).forNamespace('landing').forLocale('fr')

      expect(t.configuredLocale).toBe('en')
      expect(t.date('2026-01-15T03:00:00Z', { dateStyle: 'short', timeStyle: 'short' })).toContain('22')
    })
  })

  describe('request isolation', () => {
    it('keeps two translators on two locales apart, on one shared instance', () => {
      const i18n = create()
      const english = i18n.forLocale('en').forNamespace('landing')
      const french = i18n.forLocale('fr').forNamespace('landing')

      // Interleaved, the way two concurrent requests would read them.
      expect(english.t('hero.title')).toBe('Build once')
      expect(french.t('hero.title')).toBe('Construisez une fois')
      expect(english.items('faq.items')).toHaveLength(3)
      expect(french.items('faq.items')).toHaveLength(1)
      expect(english.t('hero.title')).toBe('Build once')

      // Neither moved the shared instance, nor the other.
      expect(i18n.getLocale()).toBe('en')
      expect(i18n.raw.language).toBe('en')
      expect(english.locale).toBe('en')
      expect(french.locale).toBe('fr')
    })

    it('does not move with the shared instance once it is bound to a locale', async () => {
      const i18n = create()
      const french = i18n.forNamespace('landing').forLocale('fr')

      await i18n.setLocale('en')
      expect(french.t('hero.title')).toBe('Construisez une fois')

      await i18n.setLocale('fr')
      expect(i18n.forNamespace('landing').t('hero.title')).toBe('Construisez une fois')
    })

    it('shares the lazy loaders and the loaded set across every clone, so a catalog loads once', async () => {
      const load = vi.fn(async () => ({ default: { hero: { title: 'Bonjour' } } }))
      const i18n = I18nManager.create({
        locale: 'en',
        fallbackLocale: 'en',
        loaders: { '../../app/i18n/fr/landing.json': load }
      })

      await i18n.forNamespace('landing').loadLocale('fr')
      await i18n.forLocale('fr').forNamespace('landing').loadLocale('fr')
      await i18n.loadLocale('fr')

      expect(load).toHaveBeenCalledTimes(1)
      expect(i18n.forLocale('fr').forNamespace('landing').t('hero.title')).toBe('Bonjour')
    })
  })
})

describe('items', () => {
  it('returns an array stored in the catalog, entry by entry', () => {
    const faq = create().forNamespace('landing').items<{ q: string, a: string }>('faq.items')

    expect(faq).toEqual([
      { q: 'Is it free?', a: 'Yes.' },
      { q: 'Is it fast?', a: 'Yes.' },
      { q: 'Hi {{name}}', a: 'Untouched' }
    ])
  })

  it('returns an array of strings', () => {
    expect(create().forNamespace('landing').items<string>('tags')).toEqual(['alpha', 'beta'])
  })

  it('keeps numbers and booleans as they are stored', () => {
    const landing = create().forNamespace('landing')

    expect(landing.items<number>('numbers')).toEqual([1, 2, 3])
    expect(landing.object<{ on: boolean, count: number }>('flags')).toEqual({ on: true, count: 0 })
  })

  it('reads an object keyed 0, 1, ... as a list, in numeric order', () => {
    // `10` sorts after `2`, which a text sort would get wrong.
    expect(create().forNamespace('landing').items<{ n: number }>('stats')).toEqual([{ n: 12 }, { n: 7 }, { n: 5 }, { n: 3 }])
  })

  it('answers an empty list for a key that is missing', () => {
    const t = create().forNamespace('landing')

    expect(t.items('faq.nothing')).toEqual([])
    expect(t.items('nothing.at.all')).toEqual([])
    expect(create().items('faq.items')).toEqual([]) // right key, wrong (default) namespace
  })

  it('does not return the key as a list when i18next answers a missing key with the key itself', () => {
    // i18next renders a missing key as a string; spread into a list that would be a list of letters.
    const t = create().forNamespace('landing')

    expect(t.t('faq.nothing')).toBe('faq.nothing')
    expect(t.items('faq.nothing')).toEqual([])
  })

  it('answers an empty list when `missing` renders something other than the key', () => {
    expect(create({ missing: 'empty' }).forNamespace('landing').items('faq.nothing')).toEqual([])
    expect(create({ missing: () => '[missing]' }).forNamespace('landing').items('faq.nothing')).toEqual([])
  })

  it('still reports the missing key to `onMissingKey`, like any other lookup', () => {
    const onMissingKey = vi.fn()
    create({ onMissingKey }).forNamespace('landing').items('faq.nothing')

    expect(onMissingKey).toHaveBeenCalledWith('faq.nothing', 'en', 'landing')
  })

  it('answers an empty list for a key that holds a sentence, or an object that is not a list', () => {
    const t = create().forNamespace('landing')

    expect(t.items('hero.title')).toEqual([])
    expect(t.items('plain')).toEqual([])
    expect(t.items('hero.cta')).toEqual([])
  })

  it('falls back to the fallback locale when the locale has no such key', () => {
    const fr = create().forLocale('fr').forNamespace('landing')

    // French has no `tags`: the English list is read, as `t` would read an English sentence.
    expect(fr.items<string>('tags')).toEqual(['alpha', 'beta'])
    expect(fr.t('shared')).toBe('landing shared')
  })

  it('reads the list of the locale that has it, whole, never merged entry by entry with the fallback', () => {
    const fr = create().forLocale('fr').forNamespace('landing')

    expect(fr.items<{ q: string }>('faq.items')).toEqual([{ q: 'Est-ce gratuit ?', a: 'Oui.' }])
  })

  it('follows a list of namespaces in order, with the fallback locale inside each', () => {
    const i18n = create()

    expect(i18n.forNamespace(['common', 'landing']).items<string>('nav')).toEqual(['Docs', 'Blog'])
    expect(i18n.forNamespace(['landing', 'common']).items<string>('nav')).toEqual(['Docs', 'Blog'])
    // The same key in two namespaces: the first namespace decides.
    const lists = create({
      resources: { en: { a: { list: ['from a'] }, b: { list: ['from b'] } } }
    })
    expect(lists.forNamespace(['a', 'b']).items<string>('list')).toEqual(['from a'])
    expect(lists.forNamespace(['b', 'a']).items<string>('list')).toEqual(['from b'])
  })

  it('takes a one-off namespace and locale, which win over the binding', () => {
    const t = create().forNamespace('landing')

    expect(t.items<string>('nav', { ns: 'common' })).toEqual(['Docs', 'Blog'])
    expect(t.items<{ q: string }>('faq.items', { locale: 'fr' })).toEqual([{ q: 'Est-ce gratuit ?', a: 'Oui.' }])
    expect(t.items<{ q: string }>('faq.items')).toHaveLength(3)
  })

  it('works on an unbound translator with `ns` per call', () => {
    expect(create().items<string>('tags', { ns: 'landing' })).toEqual(['alpha', 'beta'])
  })

  it('does not apply interpolation to the values', () => {
    expect(create().forNamespace('landing').items<{ q: string }>('faq.items')[2].q).toBe('Hi {{name}}')
  })

  it('hands back a copy: changing it does not change the catalog', () => {
    const t = create().forNamespace('landing')
    const first = t.items<{ q: string }>('faq.items')
    first[0].q = 'tampered'
    first.pop()

    const again = t.items<{ q: string }>('faq.items')
    expect(again).toHaveLength(3)
    expect(again[0].q).toBe('Is it free?')
  })
})

describe('object', () => {
  it('returns an object stored in the catalog', () => {
    expect(create().forNamespace('landing').object<{ label: string, href: string }>('hero.cta'))
      .toEqual({ label: 'Start', href: '/docs' })
  })

  it('answers an empty object for a key that is missing, a sentence or a list', () => {
    const t = create().forNamespace('landing')

    expect(t.object('hero.nothing')).toEqual({})
    expect(t.object('hero.title')).toEqual({})
    expect(t.object('faq.items')).toEqual({})
    expect(t.object('tags')).toEqual({})
    expect(create({ missing: 'empty' }).forNamespace('landing').object('hero.nothing')).toEqual({})
  })

  it('falls back to the fallback locale', () => {
    // French has `hero.title` but no `hero.cta`: the English object is read.
    expect(create().forLocale('fr').forNamespace('landing').object('hero.cta')).toEqual({ label: 'Start', href: '/docs' })
  })

  it('follows a list of namespaces in order', () => {
    const objects = create({
      resources: { en: { a: { box: { from: 'a' } }, b: { box: { from: 'b' }, other: { only: 'b' } } } }
    })

    expect(objects.forNamespace(['a', 'b']).object('box')).toEqual({ from: 'a' })
    expect(objects.forNamespace(['b', 'a']).object('box')).toEqual({ from: 'b' })
    expect(objects.forNamespace(['a', 'b']).object('other')).toEqual({ only: 'b' })
  })

  it('takes a one-off namespace and locale', () => {
    const t = create()

    expect(t.object('hero.cta', { ns: 'landing' })).toEqual({ label: 'Start', href: '/docs' })
    expect(t.object<{ title: string }>('hero', { ns: 'landing', locale: 'fr' }).title).toBe('Construisez une fois')
  })

  it('hands back a copy: changing it does not change the catalog', () => {
    const t = create().forNamespace('landing')
    t.object<{ label: string }>('hero.cta').label = 'tampered'

    expect(t.object<{ label: string }>('hero.cta').label).toBe('Start')
  })
})

describe('translatorFor(event).forNamespace(...)', () => {
  it('is the whole of what a view needs: the request locale, bound to the namespaces it reads', async () => {
    const i18n = create()
    const meta: Record<string, unknown> = {}
    const event: any = {
      locale: 'en',
      getHeader: (name: string) => (name.toLowerCase() === 'x-locale' ? 'fr' : undefined),
      setMetadataValue: (key: string, value: unknown) => { meta[key] = value },
      getMetadataValue: (key: string) => meta[key]
    }
    const middleware = new SetLocaleMiddleware({
      i18n,
      blueprint: { get: () => ({ locales: ['en', 'fr'], fallbackLocale: 'en' }) },
      container: { bound: () => false, make: () => undefined }
    } as any)

    await middleware.handle(event, (async () => 'ok') as any)

    const t = translatorFor(event).forNamespace('landing')
    expect(t.locale).toBe('fr')
    expect(t.t('hero.title')).toBe('Construisez une fois')
    expect(t.items<{ q: string }>('faq.items')).toEqual([{ q: 'Est-ce gratuit ?', a: 'Oui.' }])
    expect(t.object('hero.cta')).toEqual({ label: 'Start', href: '/docs' }) // fallback to en
    expect(t.t('cart.items', { count: 3 })).toBe('3 cartes')
  })
})

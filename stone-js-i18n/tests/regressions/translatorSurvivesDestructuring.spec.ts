import { I18nManager } from '../../src/I18nManager'

/**
 * WEB-11 and ADMIN-11: `t` is a method on the prototype and nothing binds it, so the most natural way
 * to take it out of the service, `const { t } = i18n`, hands over a function that has lost its `this`
 * and fails with an error that names neither `t` nor the file at fault. `has`, `number` and `date`
 * are the same kind of method and fail the same way.
 */
describe('I18nManager methods taken out of the instance', () => {
  it('translate and format as they do when called on the instance', () => {
    const i18n = I18nManager.create({
      locale: 'fr',
      locales: ['fr'],
      fallbackLocale: 'fr',
      resources: { fr: { ns: { hello: 'Bonjour' } } }
    })
    const { t, has, number, date } = i18n

    const outcomes = Object.fromEntries(Object.entries({
      t: () => t('hello', { ns: 'ns' }),
      has: () => has('hello', { ns: 'ns' }),
      number: () => number(1234.5),
      date: () => date('2026-12-22T00:00:00Z', { timeZone: 'UTC' })
    }).map(([name, call]) => {
      try { return [name, call()] } catch (error: any) { return [name, `threw: ${String(error.message)}`] }
    }))

    expect(outcomes).toEqual({
      t: 'Bonjour',
      has: true,
      number: i18n.number(1234.5),
      date: i18n.date('2026-12-22T00:00:00Z', { timeZone: 'UTC' })
    })
  })

  const make = (): I18nManager => I18nManager.create({
    locale: 'fr',
    locales: ['fr', 'en'],
    fallbackLocale: 'fr',
    resources: {
      fr: { ns: { hello: 'Bonjour', list: ['a', 'b'], card: { label: 'Carte' } } },
      en: { ns: { hello: 'Hello', list: ['a', 'b'], card: { label: 'Card' } } }
    }
  })

  // One call per public method, with the arguments it takes.
  const calls: Record<string, (i18n: I18nManager) => unknown> = {
    t: (i18n) => i18n.t('hello', { ns: 'ns' }),
    has: (i18n) => i18n.has('hello', { ns: 'ns' }),
    items: (i18n) => i18n.items('list', { ns: 'ns' }),
    object: (i18n) => i18n.object('card', { ns: 'ns' }),
    getLocale: (i18n) => i18n.getLocale(),
    setLocale: async (i18n) => { await i18n.setLocale('en'); return i18n.getLocale() },
    forLocale: (i18n) => i18n.forLocale('en').t('hello', { ns: 'ns' }),
    forNamespace: (i18n) => i18n.forNamespace('ns').t('hello'),
    loadLocale: async (i18n) => await i18n.loadLocale('en'),
    addResources: (i18n) => { i18n.addResources('fr', 'extra', { bye: 'Au revoir' }); return i18n.t('bye', { ns: 'extra' }) },
    number: (i18n) => i18n.number(1234.5),
    compact: (i18n) => i18n.compact(1234567),
    currency: (i18n) => i18n.currency(12.5, 'EUR'),
    percent: (i18n) => i18n.percent(0.25),
    dir: (i18n) => i18n.dir(),
    date: (i18n) => i18n.date('2026-12-22T00:00:00Z', { timeZone: 'UTC' }),
    relativeTime: (i18n) => i18n.relativeTime(-1, 'day'),
    list: (i18n) => i18n.list(['a', 'b', 'c'])
  }

  it.each(Object.keys(calls))('keeps %s working when it is called without its instance', async (name) => {
    const taken = make()
    const method = (taken as any)[name] as (...args: unknown[]) => unknown

    // The same call, once on the instance and once with the method taken out of it.
    const expected = await calls[name](make())
    const arrangedArgs: Record<string, unknown[]> = {
      t: ['hello', { ns: 'ns' }],
      has: ['hello', { ns: 'ns' }],
      items: ['list', { ns: 'ns' }],
      object: ['card', { ns: 'ns' }],
      getLocale: [],
      setLocale: ['en'],
      forLocale: ['en'],
      forNamespace: ['ns'],
      loadLocale: ['en'],
      addResources: ['fr', 'extra', { bye: 'Au revoir' }],
      number: [1234.5],
      compact: [1234567],
      currency: [12.5, 'EUR'],
      percent: [0.25],
      dir: [],
      date: ['2026-12-22T00:00:00Z', { timeZone: 'UTC' }],
      relativeTime: [-1, 'day'],
      list: [['a', 'b', 'c']]
    }
    const result = await method(...arrangedArgs[name])

    if (name === 'forLocale') {
      expect((result as I18nManager).t('hello', { ns: 'ns' })).toBe(expected)
    } else if (name === 'forNamespace') {
      expect((result as I18nManager).t('hello')).toBe(expected)
    } else if (name === 'setLocale') {
      expect(taken.getLocale()).toBe(expected)
    } else if (name === 'addResources') {
      expect(taken.t('bye', { ns: 'extra' })).toBe(expected)
    } else {
      expect(result).toEqual(expected)
    }
  })

  it('covers every method the service has, so a new one cannot be added unbound', () => {
    const own = Object.getOwnPropertyNames(I18nManager.prototype)
      // Read the descriptor, not the property: `locale` is a getter and has no instance to read from.
      .filter((name) => name !== 'constructor' && typeof Object.getOwnPropertyDescriptor(I18nManager.prototype, name)?.value === 'function')
      // The private methods (`loadCatalog`, `structured`, `namespacesFor`, `derive`) are called by the service itself,
      // on its own instance: nothing takes them out of it.
      .filter((name) => !['loadCatalog', 'structured', 'namespacesFor', 'derive'].includes(name))

    expect(own.sort()).toEqual(Object.keys(calls).sort())
  })

  it('keeps the translator of a request bound to the locale it was made for', () => {
    const { t, number } = make().forLocale('en')

    expect(t('hello', { ns: 'ns' })).toBe('Hello')
    expect(number(1234.5)).toBe('1,234.5')
  })

  it('still resolves the active locale at the time of the call for a service that is moved', async () => {
    const i18n = make()
    const { t, getLocale, setLocale } = i18n

    expect(t('hello', { ns: 'ns' })).toBe('Bonjour')
    await setLocale('en')

    expect(getLocale()).toBe('en')
    expect(t('hello', { ns: 'ns' })).toBe('Hello')
    expect(i18n.t('hello', { ns: 'ns' })).toBe('Hello')
  })
})

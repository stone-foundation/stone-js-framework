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
})

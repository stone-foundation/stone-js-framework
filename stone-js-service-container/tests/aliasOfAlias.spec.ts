import { describe, it, expect } from 'vitest'
import { Container } from '../src/Container'
import { ContainerError } from '../src/errors/ContainerError'

/**
 * An alias of an alias is another name for the final binding.
 *
 * `make()` follows one hop: it turns an alias into the key it names and reads the binding under
 * that key. An alias registered on another alias used to name an alias, which no binding sits
 * under, so registering was accepted and the first `make()` failed, far from the line that made the
 * alias. The final key is now resolved where the alias is made, so every alias names a binding.
 * Real containers, real bindings, real resolution.
 */

describe('an alias of an alias', () => {
  it('is another name for the final binding, and it resolves', () => {
    const container = Container.create()
    container.instance('config', { name: 'blueprint' })
    container.alias('config', 'settings')

    container.alias('settings', 'options')

    expect(container.make('options')).toBe(container.make('config'))
    expect(container.getAliasKey('options')).toBe('config')
  })

  it('goes down a chain of any length to the same binding', () => {
    class Logger { who = 'logger' }
    const container = Container.create()
    container.autoBinding(Logger)
    container.alias(Logger, 'log')
    container.alias('log', 'logging')
    container.alias('logging', 'journal')
    container.alias('journal', ['diary', 'record'])

    for (const name of ['log', 'logging', 'journal', 'diary', 'record']) {
      expect(container.make<Logger>(name)).toBe(container.make(Logger))
      expect(container.getAliasKey(name)).toBe(Logger)
    }
  })

  it('is seen as bound, and follows the binding when it is replaced through any of its names', () => {
    const container = Container.create()
    container.instance('config', 'first')
    container.alias('config', 'settings').alias('settings', 'options')

    expect(container.has('options')).toBe(true)

    container.instance('options', 'second')

    expect(container.make('config')).toBe('second')
    expect(container.make('settings')).toBe('second')
    expect(container.make('options')).toBe('second')
  })

  it('works through autoBinding, which applies its aliases to a key that is already an alias', () => {
    class Mailer { who = 'mailer' }
    const container = Container.create()
    container.autoBinding(Mailer, Mailer, true, ['mail'])

    container.autoBinding('mail', Mailer, true, ['postman'])

    expect(container.make<Mailer>('postman')).toBe(container.make(Mailer))
  })

  it('is refused when it would give a name to the binding that the key already is, naming it clearly', () => {
    const container = Container.create()
    container.instance('config', 1)
    container.alias('config', 'settings')

    // "settings" is an alias of "config": calling "config" an alias of "settings" is a loop.
    expect(() => container.alias('settings', 'config')).toThrow(ContainerError)
    expect(() => container.alias('settings', 'config')).toThrow(/aliased to itself/)
    expect(container.make('config')).toBe(1)
    expect(container.make('settings')).toBe(1)
  })

  it('is refused, with both names, when the new alias already names another binding', () => {
    const container = Container.create()
    container.instance('config', 1).instance('other', 2)
    container.alias('config', 'settings')

    expect(() => container.alias('settings', 'other')).toThrow(/Cannot alias config as "other"/)
    expect(container.make('other')).toBe(2)
  })

  it('stays an error to alias something that is not bound, even through an alias', () => {
    const container = Container.create()
    container.instance('config', 1)
    container.alias('config', 'settings')

    expect(() => container.alias('nothing', 'x')).toThrow(/unbound/)
  })

  it('does not hang on an alias table that loops, and says so', () => {
    const container = Container.create()
    container.instance('config', 1)
    container.alias('config', 'settings')
    // Nothing in the API can make this table: it is what a caller that edits `getAliases()` leaves.
    container.getAliases().set('a', 'b')
    container.getAliases().set('b', 'a')

    expect(() => container.alias('a', 'c')).toThrow(ContainerError)
    expect(() => container.alias('a', 'c')).toThrow(/loop/)
  })
})

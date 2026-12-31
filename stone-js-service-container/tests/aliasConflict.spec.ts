import { describe, it, expect } from 'vitest'
import { Container } from '../src/Container'
import { ContainerError } from '../src/errors/ContainerError'

/**
 * An alias is another name for a binding. It never replaces one.
 *
 * `make()` reads an alias before it reads a binding, so an alias that carries the name of an existing
 * binding made that binding unreachable, with no error: `make('logger')` answered with whatever the
 * alias pointed to. The failure showed up far from its cause, in the code that asked for the logger.
 * An alias that already names something else is refused where it is made, with both names in the
 * message. The same alias for the same target is not a conflict (a provider that registers twice).
 *
 * Real containers, real bindings, real resolution.
 */

describe('an alias that names something else', () => {
  it('is refused when it is the name of an existing binding, and the binding stays reachable', () => {
    const container = Container.create()
    container.instance('logger', 'THE-APPLICATIONS-LOGGER')
    container.instance('myLogger', 'OTHER')

    expect(() => container.alias('myLogger', 'logger')).toThrow(ContainerError)
    expect(() => container.alias('myLogger', 'logger')).toThrow(/myLogger.*"logger"/)

    expect(container.make('logger')).toBe('THE-APPLICATIONS-LOGGER')
    expect(container.make('myLogger')).toBe('OTHER')
    expect(container.isAlias('logger')).toBe(false)
  })

  it('is refused when it is already an alias of another key, and keeps pointing to the first one', () => {
    const container = Container.create()
    container.instance('first', 'one').instance('second', 'two')
    container.alias('first', 'shared')

    expect(() => container.alias('second', 'shared')).toThrow(ContainerError)
    expect(() => container.alias('second', 'shared')).toThrow(/"shared"/)

    expect(container.make('shared')).toBe('one')
    expect(container.getAliasKey('shared')).toBe('first')
  })

  it('is refused for every name of a list, before the first one is registered', () => {
    const container = Container.create()
    container.instance('service', 'real').instance('taken', 'other')

    expect(() => container.alias('service', ['free', 'taken'])).toThrow(ContainerError)

    expect(container.isAlias('free')).toBe(false)
    expect(container.make('taken')).toBe('other')
  })

  it('is refused for a class, whose own name is a binding', () => {
    class Mailer { who = 'mailer' }
    class Other { who = 'other' }
    const container = Container.create()
    container.instance(Mailer, new Mailer())
    container.instance(Other, new Other())
    container.alias(Mailer, 'mailer')

    expect(() => container.alias(Other, 'mailer')).toThrow(ContainerError)
    expect(container.make<Mailer>('mailer').who).toBe('mailer')
  })
})

describe('an alias that names the same thing again', () => {
  it('is accepted, however many times it is made', () => {
    const container = Container.create()
    container.instance('config', { name: 'blueprint' })

    container.alias('config', 'settings')
    container.alias('config', 'settings')
    container.alias('config', ['settings', 'blueprint'])

    expect(container.make('settings')).toEqual({ name: 'blueprint' })
    expect(container.getAliases().size).toBe(2)
  })

  it('is accepted through autoBinding, which applies its aliases even when the key is already bound', () => {
    class Cache { who = 'cache' }
    const container = Container.create()

    container.autoBinding(Cache, Cache, true, ['cache'])
    container.autoBinding(Cache, Cache, true, ['cache'])

    expect(container.make<Cache>('cache').who).toBe('cache')
  })
})

describe('an alias to a fresh name', () => {
  it('still works, for a string, a class and a list', () => {
    class Queue { who = 'queue' }
    const container = Container.create()
    container.instance(Queue, new Queue()).instance('store', 'memory')

    container.alias(Queue, ['queue', 'jobs']).alias('store', 'driver')

    expect(container.make<Queue>('jobs').who).toBe('queue')
    expect(container.make('driver')).toBe('memory')
  })

  it('still refuses an alias to itself and an alias to something unbound', () => {
    const container = Container.create()
    container.instance('a', 1)

    expect(() => container.alias('a', 'a')).toThrow(/aliased to itself/)
    expect(() => container.alias('nothing', 'b')).toThrow(/unbound/)
  })
})

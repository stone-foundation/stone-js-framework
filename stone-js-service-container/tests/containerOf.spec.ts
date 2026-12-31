import { describe, it, expect } from 'vitest'
import { Container, containerOf } from '../src/Container'

/**
 * A service that something else decorates has to find the container that built it.
 *
 * A method decorator has no constructor to take the container from, and a module-level "current
 * container" would be shared by every event running at the same moment. The container that built
 * an instance is the one thing that always belongs to that instance, so it is asked for by the
 * instance. Real containers, real resolution.
 */

class Greeter {
  constructor (readonly deps: { greeting: string }) {}
}

describe('containerOf', () => {
  it('is the container that built a class, and it reads what that container holds', () => {
    const container = Container.create()
    container.instance('greeting', 'hello')
    container.autoBinding(Greeter)

    const greeter = container.make<Greeter>(Greeter)

    expect(containerOf(greeter)?.make('greeting')).toBe('hello')
  })

  it('tells two containers apart: each instance belongs to the one that built it', () => {
    const first = Container.create()
    const second = Container.create()
    first.instance('greeting', 'one')
    second.instance('greeting', 'two')
    first.autoBinding(Greeter)
    second.autoBinding(Greeter)

    const fromFirst = first.make<Greeter>(Greeter)
    const fromSecond = second.make<Greeter>(Greeter)

    expect(containerOf(fromFirst)?.make('greeting')).toBe('one')
    expect(containerOf(fromSecond)?.make('greeting')).toBe('two')
  })

  it('is a new owner for each instance a non-singleton class binding builds', () => {
    const container = Container.create()
    container.autoBinding(Greeter, Greeter, false)
    container.instance('greeting', 'hi')

    const one = container.make<Greeter>(Greeter)
    const two = container.make<Greeter>(Greeter)

    expect(one).not.toBe(two)
    expect(containerOf(one)?.make('greeting')).toBe('hi')
    expect(containerOf(two)?.make('greeting')).toBe('hi')
  })

  it('does not claim what a factory function returns, which may be shared with other containers', () => {
    const shared = { shared: true }
    const first = Container.create()
    const second = Container.create()
    first.autoBinding('thing', () => shared)
    second.autoBinding('thing', () => shared)

    expect(first.make('thing')).toBe(shared)
    expect(second.make('thing')).toBe(shared)
    expect(containerOf(shared)).toBeUndefined()
  })

  it('has no container for something nobody built', () => {
    expect(containerOf(new Greeter({ greeting: 'x' }))).toBeUndefined()
    expect(containerOf({})).toBeUndefined()
    expect(containerOf(undefined)).toBeUndefined()
    expect(containerOf(null)).toBeUndefined()
    expect(containerOf('text')).toBeUndefined()
  })

  it('does not trip on a factory that builds something that is not an object', () => {
    const container = Container.create()
    container.autoBinding('count', () => 42)
    container.autoBinding('label', () => 'text')

    expect(container.make('count')).toBe(42)
    expect(container.make('label')).toBe('text')
  })
})

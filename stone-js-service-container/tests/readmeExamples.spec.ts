import { Container } from '../src/Container'
import { ContainerError } from '../src/errors/ContainerError'

/**
 * The examples of the README, run as they are written there.
 *
 * Three of them did not work: `new Container()` (the constructor is protected, `Container.create()`
 * builds one), `autoBinding(Logger)` followed by `make('Logger')` (the binding is under the class, not
 * under the string `'Logger'`), and `resolve('Logger', true)` (which bound the string `'Logger'` and
 * resolved to it). The README says what the code does, and this keeps it that way.
 */

class Logger {
  log (message: string): string { return message }
}

class A {
  getMessage (): string { return 'Hello World!' }
}

class B {
  private readonly a: A
  private readonly logger: Logger

  constructor ({ a, logger }: { a: A, logger: Logger }) {
    this.a = a
    this.logger = logger
  }

  logMessage (): string { return this.logger.log(this.a.getMessage()) }
}

describe('README examples', () => {
  it('Getting Started: auto-register, alias, and make B with its dependencies by destructuring', () => {
    const container = Container.create()

    container
      .autoBinding(A)
      .autoBinding(B)
      .autoBinding(Logger)
      .alias(A, 'a')
      .alias(B, 'b')
      .alias(Logger, 'logger')

    expect(container.make<B>(B).logMessage()).toBe('Hello World!')
    expect(container.make<B>('b').logMessage()).toBe('Hello World!')
  })

  it('Binding: instance, singleton and factory', () => {
    const container = Container.create()
    container.instance('config', { apiUrl: 'https://api.example.com' })
    container.instance('ApiUrl', new URL('https://api.example.com'))
    container.singleton('logger', () => new Logger())
    container.binding('userService', () => ({}))

    expect(container.make('config')).toEqual({ apiUrl: 'https://api.example.com' })
    expect(container.make('logger')).toBe(container.make('logger'))
    expect(container.make('userService')).not.toBe(container.make('userService'))
  })

  it('Implicit Auto Binding: the class is the key, not the string of its name', () => {
    const container = Container.create()
    container.autoBinding(Logger)

    expect(container.make(Logger)).toBeInstanceOf(Logger)
    expect(() => container.make('Logger')).toThrow(ContainerError)

    container.alias(Logger, 'logger')
    expect(container.make('logger')).toBe(container.make(Logger))
  })

  it('Explicit Auto Binding: a key, singleton or not, and aliases', () => {
    const container = Container.create()
    container.autoBinding('logger', Logger, true, ['logging', 'log'])

    expect(container.make('logger')).toBeInstanceOf(Logger)
    expect(container.make('logging')).toBe(container.make('logger'))
  })

  it('Conditional Binding: only when not bound yet', () => {
    const container = Container.create()
    container.instance('config', 1)
    container.instanceIf('config', 2).instanceIf('ApiUrl', 3).singletonIf('logger', () => new Logger()).bindingIf('userService', () => ({}))

    expect(container.make('config')).toBe(1)
    expect(container.make('ApiUrl')).toBe(3)
    expect(container.make('logger')).toBeInstanceOf(Logger)
  })

  it('On-Demand Resolving', () => {
    const container = Container.create()
    container.singleton('logger', () => new Logger())

    expect(container.factory('logger')()).toBeInstanceOf(Logger)
  })

  it('Conditional Resolving: resolve(Logger, true) binds a singleton and resolves it', () => {
    const container = Container.create()

    const logger = container.resolve(Logger, true)

    expect(logger).toBeInstanceOf(Logger)
    expect(container.make(Logger)).toBe(logger)
    expect(container.resolve(Logger, true)).toBe(logger)
  })

  it('Conditional Resolving: resolve(Logger, false) binds a factory, a new instance each time', () => {
    const container = Container.create()

    expect(container.resolve(Logger, false)).not.toBe(container.make(Logger))
  })

  it('Using Aliases, and Checking Bindings, once the binding exists', () => {
    const container = Container.create()
    container.autoBinding(Logger)
    container.alias(Logger, ['logger', 'logging', 'log'])

    expect(container.make('logging')).toBeInstanceOf(Logger)
    expect(container.bound(Logger)).toBe(true)
    expect(container.bound('logging')).toBe(true)
    expect(container.has(Logger)).toBe(true)
    expect(container.isAlias('logging')).toBe(true)
  })

  it('an alias needs the binding to exist, and never replaces one', () => {
    const container = Container.create()
    expect(() => container.alias(Logger, 'logger')).toThrow(/unbound/)

    container.autoBinding(Logger).instance('log', 'something else')
    expect(() => container.alias(Logger, 'log')).toThrow(ContainerError)
  })

  it('Clearing the Container', () => {
    const container = Container.create()
    container.instance('a', 1)

    container.clear()

    expect(container.bound('a')).toBe(false)
  })
})

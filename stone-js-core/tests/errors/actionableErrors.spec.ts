import { StoneFactory } from '../../src/StoneFactory'
import { SetupError } from '../../src/errors/SetupError'
import { stoneBlueprint } from '../../src/options/StoneBlueprint'
import { IntegrationError } from '../../src/errors/IntegrationError'
import { StoneApp } from '../../src/decorators/StoneApp'
import { classDecoratorLegacyWrapper, methodDecoratorLegacyWrapper, propertyDecoratorLegacyWrapper } from '../../src/decorators/Metadata'

/**
 * A mistake that stops an application carries a stable `code` and a docs pointer, so a tool (an
 * assistant, a CI log parser, `stone check`) recognises it by what it is and not by how it is worded.
 *
 * The application is booted for real here, blueprint build and adapter resolution included. The kernel
 * stays agnostic: these messages name the adapter, the handler and the decorator, never a platform.
 */

const handler = (): string => 'ok'

/** A blueprint that is complete except for the part each test leaves out. */
const withHandler = { stone: { kernel: { eventHandler: handler } } }

/** Boot the application and return the error it stops with. */
const failure = async (...modules: unknown[]): Promise<any> => {
  try {
    await StoneFactory.create({ modules: [stoneBlueprint, ...modules] }).run()
  } catch (error) {
    return error
  }
  throw new Error('the application started, and it should not have')
}

describe('the adapter an application needs to start', () => {
  it('names the missing resolver when the application registers no adapter', async () => {
    const error = await failure(withHandler)

    expect(error).toBeInstanceOf(IntegrationError)
    expect(error.code).toBe('STONE_NO_ADAPTER_RESOLVER')
    expect(error.message).toContain('registers no adapter, or registers several and marks none of them as the default')
    expect(error.metadata).toEqual({ docs: '/docs/foundations/adapters', where: 'stone.adapter.resolver' })
  })

  it('names the missing resolver when several adapters are registered and none is the default', async () => {
    const adapter = (platform: string): unknown => ({ platform, variant: 'server', resolver: () => ({ run: async () => platform }) })
    const error = await failure(withHandler, { stone: { adapters: [adapter('one'), adapter('two')] } })

    expect(error.code).toBe('STONE_NO_ADAPTER_RESOLVER')
  })

  it('names the adapter that resolved to nothing', async () => {
    const adapters = [{ platform: 'void', variant: 'server', default: true, resolver: () => undefined }]
    const error = await failure(withHandler, { stone: { adapters } })

    expect(error).toBeInstanceOf(IntegrationError)
    expect(error.code).toBe('STONE_NO_ADAPTER')
    expect(error.message).toContain('register the adapter of the platform the application runs on')
    expect(error.metadata).toEqual({ docs: '/docs/foundations/adapters', where: 'stone.adapters' })
  })
})

describe('the main event handler an application needs', () => {
  it('names the missing handler, and says what declares one', async () => {
    const error = await failure()

    expect(error).toBeInstanceOf(SetupError)
    expect(error.code).toBe('STONE_NO_EVENT_HANDLER')
    expect(error.message).toContain('a class with a `handle` method declared under `@StoneApp()`')
    expect(error.metadata).toEqual({ docs: '/docs/essentials/event-handlers', where: 'stone.kernel.eventHandler' })
  })

  it('does not raise it for an application that declares one', async () => {
    const error = await failure(withHandler)

    expect(error.code).not.toBe('STONE_NO_EVENT_HANDLER')
  })
})

describe('a decorator that arrives in the legacy form', () => {
  const noop = (): undefined => undefined
  const legacy = { code: 'STONE_LEGACY_DECORATORS', metadata: { docs: '/docs/start/troubleshooting' } }

  it('names the class it was applied to when a class decorator is called the legacy way', () => {
    class Tasks {}

    // The legacy form hands a class decorator the class and nothing else.
    expect(() => (classDecoratorLegacyWrapper(noop) as any)(Tasks)).toThrowError(expect.objectContaining({
      ...legacy,
      metadata: { ...legacy.metadata, where: 'Tasks' }
    }))
  })

  it('names the class when it is the real decorator that is called the legacy way', () => {
    class Application {}

    expect(() => (StoneApp({ name: 'x' }) as any)(Application)).toThrowError(expect.objectContaining({
      ...legacy,
      metadata: { ...legacy.metadata, where: 'Application' }
    }))
  })

  it('names the member when a decorator for classes lands on something else', () => {
    expect(() => (classDecoratorLegacyWrapper(noop) as any)(class {}, { kind: 'method', name: 'list' })).toThrowError(expect.objectContaining({
      ...legacy,
      metadata: { ...legacy.metadata, where: 'list' }
    }))
  })

  it('names the method when a method decorator is called the legacy way', () => {
    // Legacy: (prototype, 'list', descriptor). 2023-11: (method, context).
    expect(() => (methodDecoratorLegacyWrapper(noop) as any)({}, 'list', {})).toThrowError(expect.objectContaining({
      ...legacy,
      metadata: { ...legacy.metadata, where: 'list' }
    }))
    expect(() => (methodDecoratorLegacyWrapper(noop) as any)({}, undefined)).toThrowError(expect.objectContaining({
      ...legacy,
      metadata: { ...legacy.metadata, where: 'a method' }
    }))
  })

  it('names the field when a field decorator is called the legacy way', () => {
    expect(() => (propertyDecoratorLegacyWrapper(noop as any) as any)({}, 'tasks')).toThrowError(expect.objectContaining({
      ...legacy,
      metadata: { ...legacy.metadata, where: 'tasks' }
    }))
    expect(() => (propertyDecoratorLegacyWrapper(noop as any) as any)({}, undefined)).toThrowError(expect.objectContaining({
      ...legacy,
      metadata: { ...legacy.metadata, where: 'a field' }
    }))
  })

  it('is a SetupError whose message still carries the whole explanation', () => {
    let error: any
    try { (classDecoratorLegacyWrapper(noop) as any)(class {}) } catch (thrown) { error = thrown }

    expect(error).toBeInstanceOf(SetupError)
    // What to do about it, in the words of the hint (`LEGACY_DECORATOR_HINT`): the plugin that fixes the runner.
    expect(error.message).toContain('decoratorsPlugin()')
    expect(error.message).toContain('https://stonejs.dev/docs/start/troubleshooting')
  })
})

import { Worker } from '../src/Worker'
import { collectKeyHandlers } from '@stone-js/router'
import { JobRegistry } from '../src/JobRegistry'
import { QueueManager } from '../src/QueueManager'
import { QueueError } from '../src/errors/QueueError'
import { QueueServiceProvider } from '../src/QueueServiceProvider'

// Keep KeyRouter real; only stub the class-metadata scan so we can drive @OnJob discovery.
vi.mock('@stone-js/router', async (importOriginal) => {
  const actual: any = await importOriginal()
  return { ...actual, collectKeyHandlers: vi.fn(() => []) }
})

class SendEmail { async handle (): Promise<string> { return 'sent' } }
const fnHandler = vi.fn(async () => 'done')

const makeContainer = (config: any): any => {
  const container: any = {
    make: vi.fn((key: any) => (key === 'blueprint' ? { get: () => config } : new key())),
    has: vi.fn(() => false),
    instanceIf: vi.fn(() => container),
    alias: vi.fn(() => container),
    singletonIf: vi.fn(() => container)
  }
  return container
}

const managerArg = (c: any): QueueManager => c.instanceIf.mock.calls.find((call: any[]) => call[0] === QueueManager)[1]
const registryArg = (c: any): JobRegistry => c.instanceIf.mock.calls.find((call: any[]) => call[0] === JobRegistry)[1]

describe('QueueServiceProvider', () => {
  it('binds queueManager, queue, jobRegistry and worker, and registers handlers', () => {
    const container = makeContainer({
      default: 'redis',
      connections: [{ name: 'redis', driver: 'redis', url: 'redis://x' }],
      handlers: [
        { name: 'send-email', module: SendEmail, isClass: true, action: 'handle' },
        { name: 'ping', module: fnHandler }
      ]
    })

    new QueueServiceProvider(container).register()

    expect(container.instanceIf).toHaveBeenCalledWith(QueueManager, expect.any(QueueManager))
    expect(container.alias).toHaveBeenCalledWith(QueueManager, ['queueManager'])
    expect(container.instanceIf).toHaveBeenCalledWith(JobRegistry, expect.any(JobRegistry))
    expect(container.singletonIf).toHaveBeenCalledWith('queue', expect.any(Function))
    expect(container.singletonIf).toHaveBeenCalledWith(Worker, expect.any(Function))

    const manager = managerArg(container)
    expect(manager.has('redis')).toBe(true)
    expect(manager.has('memory')).toBe(true)
    expect(manager.connection('redis').name).toBe('redis') // builds via the registered factory
    const registry = registryArg(container)
    expect(registry.has('send-email')).toBe(true)
    expect(registry.has('ping')).toBe(true)

    // The bound worker factory builds a Worker.
    const workerFactory = container.singletonIf.mock.calls.find((c: any[]) => c[0] === Worker)[1]
    expect(workerFactory()).toBeInstanceOf(Worker)
  })

  it('registers a config-driven memory connection', () => {
    const container = makeContainer({ connections: [{ name: 'ram', driver: 'memory' }] })
    new QueueServiceProvider(container).register()
    expect(managerArg(container).connection('ram').name).toBe('ram')
  })

  it('scans @OnJob methods on a name-less handler class', () => {
    vi.mocked(collectKeyHandlers).mockReturnValueOnce([{ key: 'resize', action: 'onResize' }])
    class Jobs { async onResize (): Promise<void> {} }
    const container = makeContainer({ handlers: [{ module: Jobs, isClass: true }] }) // no `name`

    new QueueServiceProvider(container).register()

    expect(registryArg(container).has('resize')).toBe(true)
  })

  it('is zero-config: the default memory connection resolves as `queue`', () => {
    const container = makeContainer({})
    new QueueServiceProvider(container).register()
    const factory = container.singletonIf.mock.calls.find((c: any[]) => c[0] === 'queue')[1]
    expect(factory().name).toBe('memory')
  })

  it('throws for an unknown driver', () => {
    const container = makeContainer({ connections: [{ name: 'x', driver: 'rabbitmq' }] })
    expect(() => new QueueServiceProvider(container).register()).toThrow(QueueError)
  })
})

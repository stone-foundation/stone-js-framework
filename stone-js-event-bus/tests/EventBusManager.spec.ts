import { EventBusManager } from '../src/EventBusManager'
import { MemoryEventBus } from '../src/drivers/MemoryEventBus'
import { EventBusError } from '../src/errors/EventBusError'
import { EventBridgeEventBus } from '../src/drivers/EventBridgeEventBus'
import { EventBusConnection } from '../src/declarations'

/** A connection that refuses every event, the way a real transport does when it is down. */
const refusing = (name: string, reason: string): EventBusConnection => ({
  name,
  emit: async () => { throw new EventBusError(reason) }
})

describe('EventBusManager', () => {
  afterEach(() => { EventBusManager.setInstance(undefined) })

  it('resolves a registered connection', () => {
    const manager = EventBusManager.create('local')
    const conn = MemoryEventBus.create('local')
    manager.register('local', conn)
    expect(manager.connection()).toBe(conn)
    expect(manager.connection('local')).toBe(conn)
  })

  it('builds a factory lazily and only once', () => {
    const manager = EventBusManager.create()
    const factory = vi.fn(() => MemoryEventBus.create('local'))
    manager.registerFactory('local', factory)
    expect(manager.connection('local')).toBe(manager.connection('local'))
    expect(factory).toHaveBeenCalledTimes(1)
  })

  it('reports registration and honours setDefaultConnection', () => {
    const manager = EventBusManager.create()
    expect(manager.has('cloud')).toBe(false)
    manager.registerFactory('cloud', () => MemoryEventBus.create('cloud'))
    manager.setDefaultConnection('cloud')
    expect(manager.has('cloud')).toBe(true)
    expect(manager.connection().name).toBe('cloud')
  })

  it('throws for an unknown connection', () => {
    expect(() => EventBusManager.create().connection('nope')).toThrow(EventBusError)
  })

  it('emit fans out to the default targets', async () => {
    const local = MemoryEventBus.create('local')
    const cloud = MemoryEventBus.create('cloud')
    const manager = EventBusManager.create('local', ['local', 'cloud']).register('local', local).register('cloud', cloud)
    await manager.emit('order.shipped', { id: 1 })
    expect(local.events).toEqual([{ name: 'order.shipped', payload: { id: 1 } }])
    expect(cloud.events).toEqual([{ name: 'order.shipped', payload: { id: 1 } }])
  })

  it('emit honours explicit targets and setDefaultTargets', async () => {
    const local = MemoryEventBus.create('local')
    const cloud = MemoryEventBus.create('cloud')
    const manager = EventBusManager.create('local', ['local']).register('local', local).register('cloud', cloud)
    await manager.emit('e', 1, { targets: ['cloud'] })
    expect(local.events).toEqual([])
    expect(cloud.events).toEqual([{ name: 'e', payload: 1 }])

    manager.setDefaultTargets(['local', 'cloud'])
    await manager.emit('f', 2)
    expect(local.events).toEqual([{ name: 'f', payload: 2 }])
  })

  describe('when a target fails', () => {
    it('still delivers to the targets after it, then rejects with its error', async () => {
      const after = MemoryEventBus.create('after')
      const manager = EventBusManager.create('cloud', ['cloud', 'after']).register('cloud', refusing('cloud', 'bus is down')).register('after', after)

      await expect(manager.emit('order.shipped', { id: 1 })).rejects.toThrow('bus is down')
      expect(after.events).toEqual([{ name: 'order.shipped', payload: { id: 1 } }])
    })

    it('still delivers to the targets before it', async () => {
      const before = MemoryEventBus.create('before')
      const manager = EventBusManager.create('cloud', ['before', 'cloud']).register('before', before).register('cloud', refusing('cloud', 'bus is down'))

      await expect(manager.emit('order.shipped', 1)).rejects.toThrow('bus is down')
      expect(before.events).toEqual([{ name: 'order.shipped', payload: 1 }])
    })

    it('rejects with the very error of the target when a single target failed', async () => {
      const failure = new EventBusError('bus is down')
      const connection: EventBusConnection = { name: 'cloud', emit: async () => { throw failure } }
      const manager = EventBusManager.create('cloud', ['cloud']).register('cloud', connection)

      await expect(manager.emit('e')).rejects.toBe(failure)
    })

    it('rejects once with one error per failed target when several failed, in target order', async () => {
      const ok = MemoryEventBus.create('ok')
      const manager = EventBusManager.create('a', ['a', 'ok', 'b'])
        .register('a', refusing('a', 'first down'))
        .register('ok', ok)
        .register('b', refusing('b', 'second down'))

      const error = await manager.emit('order.shipped').catch((e: unknown) => e) as AggregateError

      expect(error).toBeInstanceOf(AggregateError)
      expect(error.message).toBe('2 event-bus targets failed for event "order.shipped": a, b.')
      expect(error.errors.map((e: Error) => e.message)).toEqual(['first down', 'second down'])
      expect(ok.events).toEqual([{ name: 'order.shipped', payload: undefined }])
    })

    it('attempts the other targets when one is not registered', async () => {
      const cloud = MemoryEventBus.create('cloud')
      const manager = EventBusManager.create('cloud', ['missing', 'cloud']).register('cloud', cloud)

      await expect(manager.emit('e', 1)).rejects.toThrow('No event-bus connection registered under "missing".')
      expect(cloud.events).toEqual([{ name: 'e', payload: 1 }])
    })

    it('rejects when EventBridge refuses the event, and the memory target still has it', async () => {
      const refusedByService = { FailedEntryCount: 1, Entries: [{ ErrorCode: 'ThrottlingException', ErrorMessage: 'Rate exceeded' }] }
      const cloud = EventBridgeEventBus.create({ name: 'cloud', driver: 'eventbridge', client: { send: async () => refusedByService } })
      const local = MemoryEventBus.create('local')
      const manager = EventBusManager.create('local', ['cloud', 'local']).register('cloud', cloud).register('local', local)

      await expect(manager.emit('order.shipped', { id: 1 })).rejects.toThrow(/ThrottlingException: Rate exceeded/)
      expect(local.events).toEqual([{ name: 'order.shipped', payload: { id: 1 } }])
    })
  })

  it('exposes a process-wide default instance', () => {
    expect(EventBusManager.getInstance()).toBeUndefined()
    const manager = EventBusManager.create()
    EventBusManager.setInstance(manager)
    expect(EventBusManager.getInstance()).toBe(manager)
  })
})

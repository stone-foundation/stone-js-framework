import { EventBridgeClient } from '@aws-sdk/client-eventbridge'
import { EventBusError } from '../../src/errors/EventBusError'
import { EventBridgeEventBus } from '../../src/drivers/EventBridgeEventBus'

/**
 * `PutEvents` answers HTTP 200 even when it refuses an entry: the verdict is in the body
 * (`FailedEntryCount` and one `Entries[i]` per submitted entry). This is the real response shape,
 * returned at the SDK boundary because there is no network here. The driver under test is the real one,
 * and so is the SDK's `PutEventsCommand` it builds.
 */
const refusedByService = {
  FailedEntryCount: 1,
  Entries: [{ ErrorCode: 'ThrottlingException', ErrorMessage: 'Rate exceeded' }]
}

describe('EventBridgeEventBus when PutEvents refuses the entry', () => {
  it('rejects emit() with the entry error instead of resolving for an event that was never published', async () => {
    const client = { send: async (): Promise<typeof refusedByService> => refusedByService }
    const bus = EventBridgeEventBus.create({ name: 'cloud', driver: 'eventbridge', client })

    await expect(bus.emit('order.shipped', { id: 1 })).rejects.toThrow(/ThrottlingException.*Rate exceeded/)
  })

  it('rejects with an EventBusError that carries ErrorCode, ErrorMessage and Entries', async () => {
    const client = { send: async (): Promise<typeof refusedByService> => refusedByService }
    const bus = EventBridgeEventBus.create({ name: 'cloud', driver: 'eventbridge', busName: 'orders', client })

    const error = await bus.emit('order.shipped', { id: 1 }).catch((e: unknown) => e) as EventBusError

    expect(error).toBeInstanceOf(EventBusError)
    expect(error.message).toBe('EventBridge refused the event "order.shipped" on bus "orders": ThrottlingException: Rate exceeded')
    expect(error.code).toBe('ThrottlingException')
    expect(error.metadata).toEqual({
      ErrorCode: 'ThrottlingException',
      ErrorMessage: 'Rate exceeded',
      Entries: refusedByService.Entries
    })
  })

  it('still rejects when the response counts a failure but names no error', async () => {
    const client = { send: async (): Promise<unknown> => ({ FailedEntryCount: 1 }) }
    const bus = EventBridgeEventBus.create({ name: 'cloud', driver: 'eventbridge', client })

    const error = await bus.emit('order.shipped').catch((e: unknown) => e) as EventBusError

    expect(error).toBeInstanceOf(EventBusError)
    expect(error.message).toBe('EventBridge refused the event "order.shipped" on bus "default"')
    expect(error.code).toBeUndefined()
    expect(error.metadata).toEqual({ ErrorCode: undefined, ErrorMessage: undefined, Entries: [] })
  })
})

describe('EventBridgeEventBus when PutEvents accepts the entry', () => {
  it.each([
    ['the SDK reply of an accepted entry', { FailedEntryCount: 0, Entries: [{ EventId: 'e-1' }] }],
    ['an empty reply', {}],
    ['no reply at all', undefined]
  ])('resolves on %s', async (_label, reply) => {
    const client = { send: async (): Promise<unknown> => reply }
    const bus = EventBridgeEventBus.create({ name: 'cloud', driver: 'eventbridge', client })

    await expect(bus.emit('order.shipped', { id: 1 })).resolves.toBeUndefined()
  })
})

describe('EventBridgeEventBus client', () => {
  afterEach(() => { vi.restoreAllMocks() })

  it('builds one client for a connection however many events it emits', async () => {
    const send = vi.spyOn(EventBridgeClient.prototype, 'send').mockImplementation(async () => ({ FailedEntryCount: 0 }) as never)
    const bus = EventBridgeEventBus.create({ name: 'cloud', driver: 'eventbridge', region: 'us-east-1' })

    await bus.emit('first')
    await bus.emit('second')
    await Promise.all([bus.emit('third'), bus.emit('fourth')])

    expect(send).toHaveBeenCalledTimes(4)
    expect(new Set(send.mock.contexts).size).toBe(1)
  })

  it('gives each connection its own client', async () => {
    const send = vi.spyOn(EventBridgeClient.prototype, 'send').mockImplementation(async () => ({ FailedEntryCount: 0 }) as never)

    await EventBridgeEventBus.create({ name: 'a', driver: 'eventbridge', region: 'us-east-1' }).emit('e')
    await EventBridgeEventBus.create({ name: 'b', driver: 'eventbridge', region: 'us-east-1' }).emit('e')

    expect(new Set(send.mock.contexts).size).toBe(2)
  })
})

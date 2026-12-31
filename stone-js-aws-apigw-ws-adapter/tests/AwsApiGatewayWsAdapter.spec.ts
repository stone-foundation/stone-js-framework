import { IBlueprint, AdapterEventBuilder } from '@stone-js/core'
import { AwsApiGatewayWsAdapter } from '../src/AwsApiGatewayWsAdapter'
import { AwsApiGatewayWsBroadcaster } from '../src/AwsApiGatewayWsBroadcaster'
import { AwsApiGatewayWsAdapterError } from '../src/errors/AwsApiGatewayWsAdapterError'
import { RealtimeManager, MemoryBroadcaster, eventKey } from '@stone-js/realtime'

const makeBlueprint = (values: Record<string, any> = {}): IBlueprint => ({
  get: vi.fn((key: string, d: any) => (key in values ? values[key] : d)),
  set: vi.fn()
} as unknown as IBlueprint)

const fakeStore = (): any => ({
  add: vi.fn().mockResolvedValue(undefined),
  remove: vi.fn().mockResolvedValue(undefined),
  subscribe: vi.fn().mockResolvedValue(undefined),
  unsubscribe: vi.fn().mockResolvedValue(undefined),
  connectionsFor: vi.fn().mockResolvedValue([]),
  members: vi.fn().mockResolvedValue([])
})

/** The kernel the adapter initializes for an invocation: it only has to be one handler the events go through. */
const kernel = vi.fn()

/** A blueprint that resolves that kernel. */
const withKernel = (): IBlueprint => makeBlueprint({ 'stone.adapter.eventHandlerResolver': () => kernel })

const event = (eventType: string, body?: string): any => ({
  requestContext: { connectionId: 'c1', eventType, domainName: 'api.example.com', stage: 'prod' },
  body
})

describe('AwsApiGatewayWsAdapter (kernel-routed)', () => {
  let store: any
  let broadcaster: AwsApiGatewayWsBroadcaster
  let adapter: AwsApiGatewayWsAdapter

  beforeEach(() => {
    store = fakeStore()
    broadcaster = AwsApiGatewayWsBroadcaster.create({ store, management: () => ({ postToConnection: vi.fn() }) })
    RealtimeManager.setInstance(RealtimeManager.create('apigw-ws').register('apigw-ws', broadcaster).setDefaultConnection('apigw-ws'))
    adapter = AwsApiGatewayWsAdapter.create(withKernel())
  })

  afterEach(() => { RealtimeManager.setInstance(undefined) })

  it('creates an instance', () => {
    expect(adapter).toBeInstanceOf(AwsApiGatewayWsAdapter)
  })

  it('throws when started outside a Lambda/Node context', async () => {
    vi.stubGlobal('window', {})
    await expect(adapter.run()).rejects.toThrow(AwsApiGatewayWsAdapterError)
    vi.unstubAllGlobals()
  })

  it('run() returns a handler that processes events', async () => {
    vi.spyOn(adapter as any, 'executeHooks').mockResolvedValue(undefined)
    const dispatch = vi.spyOn(adapter as any, 'dispatch').mockResolvedValue({ statusCode: 200 })
    const handler = await adapter.run()
    const response = await handler(event('CONNECT'), {})
    expect(response).toEqual({ statusCode: 200 })
    expect(store.add).toHaveBeenCalledWith({ id: 'c1' })
    expect(dispatch).toHaveBeenCalledWith({}, { id: 'c1' }, 'connect', undefined, kernel)
  })

  it('points the broadcaster at the event management endpoint', async () => {
    vi.spyOn(adapter as any, 'dispatch').mockResolvedValue({ statusCode: 200 })
    const useEndpoint = vi.spyOn(broadcaster, 'useEndpoint')
    await (adapter as any).eventListener(event('CONNECT'), {})
    expect(useEndpoint).toHaveBeenCalledWith('https://api.example.com/prod')
  })

  it('CONNECT adds the connection and dispatches connect', async () => {
    const dispatch = vi.spyOn(adapter as any, 'dispatch').mockResolvedValue({ statusCode: 200 })
    await (adapter as any).eventListener(event('CONNECT'), {})
    expect(store.add).toHaveBeenCalledWith({ id: 'c1' })
    expect(dispatch).toHaveBeenCalledWith({}, { id: 'c1' }, 'connect', undefined, kernel)
  })

  it('DISCONNECT removes the connection and dispatches disconnect', async () => {
    const dispatch = vi.spyOn(adapter as any, 'dispatch').mockResolvedValue({ statusCode: 200 })
    await (adapter as any).eventListener(event('DISCONNECT'), {})
    expect(store.remove).toHaveBeenCalledWith('c1')
    expect(dispatch).toHaveBeenCalledWith({}, { id: 'c1' }, 'disconnect', undefined, kernel)
  })

  it('MESSAGE subscribe frame updates presence and dispatches subscribe', async () => {
    const dispatch = vi.spyOn(adapter as any, 'dispatch').mockResolvedValue({ statusCode: 200 })
    const response = await (adapter as any).eventListener(event('MESSAGE', JSON.stringify({ type: 'subscribe', channel: 'room' })), {})
    expect(store.subscribe).toHaveBeenCalledWith('c1', 'room')
    expect(dispatch).toHaveBeenCalledWith({}, { id: 'c1' }, 'subscribe', 'room', kernel)
    expect(response).toEqual({ statusCode: 200 })
  })

  it('MESSAGE unsubscribe frame updates presence and dispatches unsubscribe', async () => {
    const dispatch = vi.spyOn(adapter as any, 'dispatch').mockResolvedValue({ statusCode: 200 })
    await (adapter as any).eventListener(event('MESSAGE', JSON.stringify({ type: 'unsubscribe', channel: 'room' })), {})
    expect(store.unsubscribe).toHaveBeenCalledWith('c1', 'room')
    expect(dispatch).toHaveBeenCalledWith({}, { id: 'c1' }, 'unsubscribe', 'room', kernel)
  })

  it('MESSAGE data frame dispatches the raw message and the channel event', async () => {
    const dispatch = vi.spyOn(adapter as any, 'dispatch').mockResolvedValue({ statusCode: 200 })
    await (adapter as any).eventListener(event('MESSAGE', JSON.stringify({ channel: 'room', event: 'ping', payload: 1 })), {})
    expect(dispatch).toHaveBeenCalledWith({}, { id: 'c1' }, 'message', { channel: 'room', event: 'ping', payload: 1 }, kernel)
    expect(dispatch).toHaveBeenCalledWith({}, { id: 'c1' }, eventKey('room', 'ping'), 1, kernel)
  })

  it('MESSAGE malformed frame dispatches error and returns 400', async () => {
    const dispatch = vi.spyOn(adapter as any, 'dispatch').mockResolvedValue({ statusCode: 200 })
    const response = await (adapter as any).eventListener(event('MESSAGE', 'garbage'), {})
    expect(dispatch).toHaveBeenCalledWith({}, { id: 'c1' }, 'error', expect.any(AwsApiGatewayWsAdapterError), kernel)
    expect(response).toEqual({ statusCode: 400 })
  })

  it('an unknown event type is acked without dispatch', async () => {
    const dispatch = vi.spyOn(adapter as any, 'dispatch').mockResolvedValue({ statusCode: 200 })
    expect(await (adapter as any).eventListener(event('WHATEVER'), {})).toEqual({ statusCode: 200 })
    expect(dispatch).not.toHaveBeenCalled()
  })

  it('store() is the store of the manager published now, not of an earlier one', () => {
    const next = fakeStore()
    expect((adapter as any).store()).toBe(store)

    RealtimeManager.setInstance(RealtimeManager.create('apigw-ws').register('apigw-ws', AwsApiGatewayWsBroadcaster.create({ store: next })).setDefaultConnection('apigw-ws'))

    expect((adapter as any).store()).toBe(next)
  })

  it('initializes the application before it writes to the store, and runs every event of the invocation through that kernel', async () => {
    const calls: string[] = []
    const initialized = { handle: vi.fn(), onInit: vi.fn(async () => { calls.push('init') }) }
    store.add.mockImplementation(async () => { calls.push('add') })
    const dispatch = vi.spyOn(adapter as any, 'dispatch').mockResolvedValue({ statusCode: 200 })
    vi.spyOn(adapter as any, 'resolveEventHandler').mockReturnValue(initialized)

    await (adapter as any).eventListener(event('CONNECT'), {})

    expect(calls).toEqual(['init', 'add'])
    expect(dispatch).toHaveBeenCalledWith({}, { id: 'c1' }, 'connect', undefined, initialized)
  })

  it('an invocation whose application cannot initialize fails, and writes nothing to the store', async () => {
    const broken = AwsApiGatewayWsAdapter.create(makeBlueprint())

    await expect((broken as any).eventListener(event('CONNECT'), {})).rejects.toThrow('The event handler resolver is missing.')

    expect(store.add).not.toHaveBeenCalled()
  })

  it('dispatch normalizes the event and runs the kernel', async () => {
    let seenContext: any
    vi.spyOn(adapter as any, 'resolveEventHandler').mockReturnValue(vi.fn())
    vi.spyOn(adapter as any, 'executeEventHandlerHooks').mockResolvedValue(undefined)
    vi.spyOn(adapter as any, 'sendEventThroughDestination').mockImplementation(async (ctx: any) => { seenContext = ctx; return { statusCode: 200 } })

    const response = await (adapter as any).dispatch({}, { id: 'c1' }, eventKey('room', 'ping'), { n: 1 })

    expect(response).toEqual({ statusCode: 200 })
    expect(seenContext.rawEvent).toEqual({ 'detail-type': 'event:room:ping', detail: { n: 1 }, connection: { id: 'c1' } })
  })

  it('dispatch runs the event through the kernel it is given, without initializing another', async () => {
    const given = { handle: vi.fn(), onInit: vi.fn() }
    const resolve = vi.spyOn(adapter as any, 'resolveEventHandler')
    const send = vi.spyOn(adapter as any, 'sendEventThroughDestination').mockResolvedValue({ statusCode: 200 })

    await (adapter as any).dispatch({}, { id: 'c1' }, 'connect', undefined, given)

    expect(resolve).not.toHaveBeenCalled()
    expect(given.onInit).not.toHaveBeenCalled()
    expect(send).toHaveBeenCalledWith(expect.anything(), given)
  })

  it('dispatch wires the incoming-event and raw-response resolvers', async () => {
    const createSpy = vi.spyOn(AdapterEventBuilder, 'create').mockImplementation(({ resolver }: any) => resolver({}))
    vi.spyOn(adapter as any, 'resolveEventHandler').mockReturnValue(vi.fn())
    vi.spyOn(adapter as any, 'executeEventHandlerHooks').mockResolvedValue(undefined)
    vi.spyOn(adapter as any, 'sendEventThroughDestination').mockResolvedValue({})
    await (adapter as any).dispatch({}, { id: 'c1' }, 'connect')
    expect(createSpy).toHaveBeenCalledTimes(2)
    createSpy.mockRestore()
  })

  it('dispatch builds a response on the error path', async () => {
    vi.spyOn(adapter as any, 'resolveEventHandler').mockImplementation(() => { throw new Error('x') })
    vi.spyOn(adapter as any, 'handleError').mockResolvedValue(vi.fn())
    vi.spyOn(adapter as any, 'buildRawResponse').mockResolvedValue({ statusCode: 500 })
    expect(await (adapter as any).dispatch({}, { id: 'c1' }, 'connect')).toEqual({ statusCode: 500 })
  })
})

describe('AwsApiGatewayWsAdapter without realtime', () => {
  beforeEach(() => { RealtimeManager.setInstance(undefined) })

  it('store() is undefined and useEndpoint is a no-op without a domain', () => {
    const adapter = AwsApiGatewayWsAdapter.create(makeBlueprint())
    expect((adapter as any).store()).toBeUndefined()
    expect(() => (adapter as any).useEndpoint({ requestContext: { connectionId: 'c', eventType: 'CONNECT' } })).not.toThrow()
  })

  it('useEndpoint is a no-op when the broadcaster does not support it', () => {
    RealtimeManager.setInstance(RealtimeManager.create('memory').register('memory', MemoryBroadcaster.create({ name: 'memory' })))
    const adapter = AwsApiGatewayWsAdapter.create(makeBlueprint())
    expect(() => (adapter as any).useEndpoint({ requestContext: { connectionId: 'c', eventType: 'CONNECT', domainName: 'api.example.com', stage: 'prod' } })).not.toThrow()
    RealtimeManager.setInstance(undefined)
  })
})

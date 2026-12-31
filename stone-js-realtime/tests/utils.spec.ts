import { IncomingEvent } from '@stone-js/core'
import { KeyRouter, KeyRoutingEventHandler } from '@stone-js/router'
import { eventKey } from '../src/constants'
import { RealtimeError } from '../src/errors/RealtimeError'
import { resolveModuleDefault, connectionOf } from '../src/utils'

describe('utils & constants', () => {
  it('resolveModuleDefault unwraps a default export or returns the namespace', () => {
    expect(resolveModuleDefault({ default: 'x' })).toBe('x')
    expect(resolveModuleDefault({ a: 1 })).toEqual({ a: 1 })
    expect(resolveModuleDefault(undefined)).toBeUndefined()
  })

  it('eventKey builds a channel:event routing key', () => {
    expect(eventKey('room:1', 'message')).toBe('event:room:1:message')
  })

  it('connectionOf reads the connection a WS adapter attached to the event metadata', () => {
    // The event the adapters build: the raw event is the metadata, and it carries the connection
    // (`rawEvent: { 'detail-type': key, detail: payload, connection }`). This used to be tested with a
    // hand-built event whose `get('metadata')` answered the raw event, which no real event does.
    const connection = { id: 'c1' }
    const rawEvent = { 'detail-type': 'connect', detail: undefined, connection }
    const event = IncomingEvent.create({ metadata: rawEvent, source: { rawEvent, rawContext: {}, platform: 'test' } as any })

    expect(connectionOf(event)).toBe(connection)
    expect(connectionOf(IncomingEvent.create({ source: { rawEvent: {}, rawContext: {}, platform: 'test' } as any }))).toBeUndefined()
  })

  it('a gateway method reaches its connection through the kernel handler, as the adapters call it', async () => {
    // The real key-router and the real kernel handler: `@OnConnect` and the other gateway decorators
    // register keyed handlers with it, and the handler receives `(payload, event)`.
    const rawEvent = { 'detail-type': 'connect', detail: { room: 'general' }, connection: { id: 'c1' } }
    const event = IncomingEvent.create({ metadata: rawEvent, source: { rawEvent, rawContext: {}, platform: 'test' } as any })
    const seen: unknown[] = []
    const keyRouter = KeyRouter.create().register('connect', (payload: unknown, incoming: IncomingEvent) => {
      seen.push([payload, connectionOf(incoming)])
    })
    const handler = KeyRoutingEventHandler.create({ keyRouter, blueprint: { get: (_key: string, fallback: unknown) => fallback } as any })

    await handler.handle(event)

    expect(seen).toEqual([[{ room: 'general' }, { id: 'c1' }]])
  })
})

describe('RealtimeError', () => {
  it('is a named integration error carrying a cause', () => {
    const error = new RealtimeError('boom', { cause: new Error('why') })
    expect(error).toBeInstanceOf(Error)
    expect(error.name).toBe('RealtimeError')
    expect(error.message).toBe('boom')
  })
})

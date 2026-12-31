import { IncomingEvent } from '@stone-js/core'
import { Connection } from './declarations'

/**
 * Read the {@link Connection} a WS adapter attached to an incoming realtime event.
 *
 * Gateways receive `(payload, event)`; use this to reach the originating connection uniformly across
 * `@OnConnect`, `@OnEvent`, and the rest.
 *
 * The adapter keeps the raw event as the event's metadata, with the connection on it, so it is
 * `event.metadata.connection`. `event.get('metadata')` would be `metadata.metadata`: `get(key)` reads
 * a path inside the metadata.
 *
 * @param event - The incoming event.
 * @returns The connection, or `undefined` when absent.
 */
export function connectionOf<T = unknown> (event: IncomingEvent): Connection<T> | undefined {
  return (event.metadata as Record<string, any> | undefined)?.connection
}

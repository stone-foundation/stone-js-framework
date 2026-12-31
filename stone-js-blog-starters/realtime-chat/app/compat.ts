import { IncomingEvent } from '@stone-js/core'
import { Connection } from '@stone-js/realtime'

/**
 * Compat
 *
 * Two small shims for `@stone-js/router` and `@stone-js/realtime` 0.8.20, which read the socket
 * event with `event.get('metadata')`. `get(key)` reads a path INSIDE the metadata, and the WebSocket
 * adapter makes the raw socket event the metadata itself, so on 0.8.20 no gateway method is ever
 * called and `connectionOf(event)` is always `undefined`. This is fixed in PR #307 (open when this
 * starter was written).
 *
 * Both shims read `event.metadata`, the real field, so they are correct before and after the fix.
 * Once a release that includes #307 is installed you can delete this file, drop the `@KeyRouting`
 * line in ./Application and import `connectionOf` from '@stone-js/realtime' again.
 */

/**
 * The routing key and payload of a socket event: the same contract as the default extractor, read
 * from `event.metadata`. The adapter sets `detail-type` to the lifecycle key (`connect`,
 * `subscribe`, `event:<channel>:<event>`, ...) and `detail` to the payload of the frame.
 *
 * @param event - The incoming socket event.
 * @returns The key to route on, and the payload the handler receives.
 */
export const socketEventKey = (event: IncomingEvent): { key?: string, payload?: unknown } => {
  const raw = event.metadata
  return { key: typeof raw['detail-type'] === 'string' ? raw['detail-type'] : undefined, payload: raw.detail ?? raw }
}

/**
 * The connection that caused a socket event.
 *
 * @param event - The incoming socket event.
 * @returns The connection, or `undefined` when the event carries none.
 */
export const connectionOf = (event: IncomingEvent): Connection | undefined => {
  return event.metadata.connection as Connection | undefined
}

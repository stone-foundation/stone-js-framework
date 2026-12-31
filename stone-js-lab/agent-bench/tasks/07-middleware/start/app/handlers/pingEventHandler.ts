import { defineRoute } from '@stone-js/router'

/**
 * Ping
 */
export const PingEventHandler = (): { pong: boolean } => ({ pong: true })

/**
 * PingEventHandler Blueprint
 */
export const PingEventHandlerBlueprint = defineRoute(PingEventHandler, { path: '/ping' })

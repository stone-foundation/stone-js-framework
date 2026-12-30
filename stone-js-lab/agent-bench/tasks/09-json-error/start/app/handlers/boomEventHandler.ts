import { defineRoute } from '@stone-js/router'

/**
 * A route that always fails with an error nobody planned for.
 */
export const BoomEventHandler = (): never => {
  throw new Error('Something nobody planned for.')
}

/**
 * BoomEventHandler Blueprint
 */
export const BoomEventHandlerBlueprint = defineRoute(BoomEventHandler, { path: '/boom' })

import { defineRoute } from '@stone-js/router'

/**
 * Anyone may ask.
 */
export const PublicEventHandler = (): { open: boolean } => ({ open: true })

/**
 * PublicEventHandler Blueprint
 */
export const PublicEventHandlerBlueprint = defineRoute(PublicEventHandler, { path: '/public' })

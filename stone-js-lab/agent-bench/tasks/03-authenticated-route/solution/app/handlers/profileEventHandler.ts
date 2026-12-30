import { requireAuth } from '@stone-js/auth'
import { defineRoute } from '@stone-js/router'
import { IncomingHttpEvent } from '@stone-js/http-core'

/**
 * The caller, as the verified token describes them.
 */
export const ProfileEventHandler = (event: IncomingHttpEvent): { subject: unknown } => {
  const claims = event.getUser<{ sub?: string }>()

  return { subject: claims?.sub }
}

/**
 * ProfileEventHandler Blueprint
 */
export const ProfileEventHandlerBlueprint = defineRoute(ProfileEventHandler, {
  path: '/profile',
  middleware: [requireAuth()]
})

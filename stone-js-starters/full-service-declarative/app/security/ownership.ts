import { isEmpty } from '@stone-js/core'
import { User } from '../models/User'
import { ForbiddenError, UnauthorizedError } from '@stone-js/http-core'

/**
 * Refuses everybody but the owner of a resource.
 *
 * Every update and delete asks it, in the service, so that no route can forget to. The actor is the
 * user that `AuthMiddleware` signed in from the token, never a field of the request.
 *
 * @param actor - The signed-in user, if any
 * @param ownerId - The id of the user who owns the resource
 * @param subject - What is being changed, for the message
 * @throws UnauthorizedError when nobody is signed in
 * @throws ForbiddenError when the actor is not the owner
 */
export function assertOwner (actor: User | undefined, ownerId: number, subject: string): void {
  if (isEmpty(actor)) {
    throw new UnauthorizedError('You must sign in to do this')
  }

  if (Number(actor.id) !== Number(ownerId)) {
    throw new ForbiddenError(`You can only change your own ${subject}`)
  }
}

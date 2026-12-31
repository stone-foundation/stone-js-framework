import { File } from '@stone-js/filesystem'
import { User, UserProfile, UserResponse } from '../models/User'
import { IncomingHttpEvent, noContentHttpResponse, OutgoingHttpResponse } from '@stone-js/http-core'
import { FunctionalEventHandler, ILogger } from '@stone-js/core'
import { IUserService } from '../services/contracts/IUserService'
import { userResolveRouteBinding } from '../services/UserService'
import { UPLOADS_DIRECTORY, uploadedFilePath } from '../security/uploads'
import { defineRoutes, DELETE, GET, PATCH, POST } from '@stone-js/router'
import { parseLimit } from '../helpers/query'

/**
 * User Event Handler Options
*/
export interface UserEventHandlerOptions {
  logger: ILogger
  userService: IUserService
}

/**
 * List all users
*/
export function factoryUserListEventHandler ({ userService }: UserEventHandlerOptions): FunctionalEventHandler<IncomingHttpEvent> {
  return async function (event: IncomingHttpEvent): Promise<UserResponse[]> {
    return await userService.list(parseLimit(event.query.get('limit')))
  }
}

/**
 * Show current user
*/
export function factoryUserShowCurrentEventHandler (): FunctionalEventHandler<IncomingHttpEvent> {
  return function (event: IncomingHttpEvent): UserResponse {
    return event.getUser<User>() as UserResponse
  }
}

/**
 * Show a user
*/
export function factoryUserShowEventHandler (): FunctionalEventHandler<IncomingHttpEvent> {
  return function (event: IncomingHttpEvent): UserResponse {
    return event.getParam<UserResponse>('user', {} as unknown as UserResponse)
  }
}

/**
 * Show a user avatar
 *
 * Answers 404 when the user has no avatar, or when the stored avatar is not a plain file name inside
 * the uploads directory.
 */
export function factoryUserAvatarEventHandler (): FunctionalEventHandler<IncomingHttpEvent> {
  return function (event: IncomingHttpEvent): File {
    const user = event.getParam<UserResponse>('user', {} as unknown as UserResponse)
    return File.create(uploadedFilePath(user.avatar))
  }
}

/**
 * Create a user
*/
export function factoryUserCreateEventHandler ({ userService }: UserEventHandlerOptions): FunctionalEventHandler<IncomingHttpEvent> {
  return async function (event: IncomingHttpEvent): Promise<{ id?: number }> {
    const id = await userService.create(handleFileUpload(event))
    return { id: Number(id) }
  }
}

/**
 * Update the current user
*/
export function factoryUserUpdateCurrentEventHandler ({ userService }: UserEventHandlerOptions): FunctionalEventHandler<IncomingHttpEvent> {
  return async function (event: IncomingHttpEvent): Promise<OutgoingHttpResponse> {
    const actor = event.getUser<User>()
    await userService.update(actor, actor?.id ?? 0, handleFileUpload(event))

    return noContentHttpResponse({ 'content-type': 'application/json' })
  }
}

/**
 * Update a user
 *
 * The service decides who may: only the user themself.
*/
export function factoryUserUpdateEventHandler ({ userService }: UserEventHandlerOptions): FunctionalEventHandler<IncomingHttpEvent> {
  return async function (event: IncomingHttpEvent): Promise<OutgoingHttpResponse> {
    await userService.update(
      event.getUser<User>(),
      Number(event.getParam<number>('id', 0)),
      handleFileUpload(event)
    )

    return noContentHttpResponse({ 'content-type': 'application/json' })
  }
}

/**
 * Delete a user
 *
 * The service decides who may: only the user themself.
*/
export function factoryUserDeleteEventHandler ({ logger, userService }: UserEventHandlerOptions): FunctionalEventHandler<IncomingHttpEvent> {
  return async function (event: IncomingHttpEvent): Promise<{ statusCode: number }> {
    await userService.delete(event.getUser<User>(), Number(event.getParam<number>('id', 0)))
    logger.info(`User deleted: ${String(event.getParam<number>('id'))}, by user: ${String(event.getUser<User>()?.id)}`)
    return { statusCode: 204 }
  }
}

/**
 * Handle file upload
 *
 * The avatar is a file name that the server chooses for an uploaded file. A caller cannot name one in
 * the body: `/users/:id/avatar` serves `public/uploads/<avatar>`, so a name taken from the request
 * could point anywhere.
 *
 * @param event - IncomingHttpEvent
 * @returns The profile fields of the request: the service ignores everything else
*/
function handleFileUpload (event: IncomingHttpEvent): UserProfile {
  const { name, email } = event.getBody<UserProfile>({})
  const profile: UserProfile = { name, email }

  if (event.hasFile('avatar')) {
    const file = event.getFile('avatar')?.[0]
    profile.avatar = `${crypto.randomUUID()}-${String(file?.getClientOriginalName())}`
    file?.move(UPLOADS_DIRECTORY, profile.avatar)
  }

  return profile
}

/**
 * User Event Handler
*/
export const UserEventHandler = defineRoutes(
  [
    [factoryUserListEventHandler, { isFactory: true, path: '/users/', method: GET, name: 'users.list' }],
    [factoryUserCreateEventHandler, { isFactory: true, path: '/users/', method: POST, name: 'users.create' }],
    [factoryUserDeleteEventHandler, { isFactory: true, path: '/users/:id', method: DELETE, name: 'users.delete', rules: { id: /\d+/ } }],
    [factoryUserShowCurrentEventHandler, { isFactory: true, path: '/users/me', method: GET, name: 'users.show-current' }],
    [factoryUserUpdateCurrentEventHandler, { isFactory: true, path: '/users/me', method: PATCH, name: 'users.update-current' }],
    [factoryUserUpdateEventHandler, { isFactory: true, path: '/users/:id', method: PATCH, name: 'users.update', rules: { id: /\d+/ } }],
    [factoryUserShowEventHandler, { isFactory: true, path: '/users/:user@id(\\d+)', method: GET, name: 'users.show', bindings: { user: userResolveRouteBinding } }],
    [factoryUserAvatarEventHandler, { isFactory: true, path: '/users/:user@id(\\d+)/avatar', method: GET, name: 'users.avatar', bindings: { user: userResolveRouteBinding } }]
  ]
)

import { ILogger } from '@stone-js/core'
import { File } from '@stone-js/filesystem'
import { UserService } from '../services/UserService'
import { UPLOADS_DIRECTORY, uploadedFilePath } from '../security/uploads'
import { User, UserProfile, UserResponse } from '../models/User'
import { IncomingHttpEvent, JsonHttpResponse, NoContentHttpResponse } from '@stone-js/http-core'
import { Delete, EventHandler, Get, Patch, Post } from '@stone-js/router'
import { parseLimit } from '../helpers/query'

/**
 * User Event Handler Options
*/
export interface UserEventHandlerOptions {
  logger: ILogger
  userService: UserService
}

/**
 * User Event Handler
 *
 * @EventHandler() is a decorator that marks a class as a handler.
 * @EventHandler() think about it as a controller in other frameworks.
 * Stone.js also provides a @Controller() decorator that is an alias to @EventHandler().
 * If you are familiar with other frameworks, you can use @Controller() instead of @EventHandler().
*/
@EventHandler('/users', { name: 'users' })
export class UserEventHandler {
  private readonly logger: ILogger
  private readonly userService: UserService

  /**
   * Create a new instance of UserEventHandler
   *
   * @param userService
   * @param logger
   */
  constructor ({ logger, userService }: UserEventHandlerOptions) {
    this.logger = logger
    this.userService = userService
  }

  /**
   * List all users
   *
   * With explicit json response type.
  */
  @Get('/', { name: 'list' })
  @JsonHttpResponse(200)
  async list (event: IncomingHttpEvent): Promise<UserResponse[]> {
    return await this.userService.list(parseLimit(event.query.get('limit')))
  }

  /**
   * Show current user
   *
   * @param event - IncomingHttpEvent
   * @returns User
  */
  @Get('/me')
  showCurrent (event: IncomingHttpEvent): UserResponse {
    return event.getUser<User>() as UserResponse
  }

  /**
   * Show a user
   *
   * With implicit rules definition.
   * Explicit bindings definition for model resolution.
   * Implicit json response type.
   * Because literal object is returned as json.
  */
  @Get('/:user@id(\\d+)', { bindings: { user: UserService } })
  show (event: IncomingHttpEvent): UserResponse {
    return event.getParam<UserResponse>('user', {} as unknown as UserResponse)
  }

  /**
   * Show a user avatar
   *
   * @param event - IncomingHttpEvent
   * @returns File
   * @throws FileError if the file is not valid.
   * @throws NotFoundError if the user is not found, has no avatar, or the stored avatar is not a plain
   * file name inside the uploads directory.
   */
  @Get('/:user@id(\\d+)/avatar', { bindings: { user: UserService } })
  avatar (event: IncomingHttpEvent): File {
    const user = event.getParam<UserResponse>('user', {} as unknown as UserResponse)
    return File.create(uploadedFilePath(user.avatar))
  }

  /**
   * Create a user
   *
   * With explicit no content json response type.
   * Using headers to define the content type.
  */
  @Post('/')
  async create (event: IncomingHttpEvent): Promise<{ id?: number }> {
    const id = await this.userService.create(this.handleFileUpload(event))
    return { id: Number(id) }
  }

  /**
   * Update the current user
   *
   * With explicit rules definition.
  */
  @Patch('/me')
  @NoContentHttpResponse({ 'content-type': 'application/json' })
  async updateCurrent (event: IncomingHttpEvent): Promise<void> {
    const actor = event.getUser<User>()
    await this.userService.update(actor, actor?.id ?? 0, this.handleFileUpload(event))
  }

  /**
   * Update a user
   *
   * With explicit rules definition.
   * The service decides who may: only the user themself.
  */
  @Patch('/:id', { rules: { id: /\d+/ } })
  @NoContentHttpResponse({ 'content-type': 'application/json' })
  async update (event: IncomingHttpEvent): Promise<void> {
    await this.userService.update(
      event.getUser<User>(),
      Number(event.getParam<number>('id', 0)),
      this.handleFileUpload(event)
    )
  }

  /**
   * Delete a user
   *
   * Explcitily returning a status code.
   * The service decides who may: only the user themself.
  */
  @Delete('/:id', { rules: { id: /\d+/ } })
  async delete (event: IncomingHttpEvent): Promise<{ statusCode: number }> {
    await this.userService.delete(event.getUser<User>(), Number(event.getParam<number>('id', 0)))
    this.logger.info(`User deleted: ${String(event.getParam<number>('id'))}, by user: ${String(event.getUser<User>()?.id)}`)
    return { statusCode: 204 }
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
  private handleFileUpload (event: IncomingHttpEvent): UserProfile {
    const { name, email } = event.getBody<UserProfile>({})
    const profile: UserProfile = { name, email }

    if (event.hasFile('avatar')) {
      const file = event.getFile('avatar')?.[0]
      profile.avatar = `${crypto.randomUUID()}-${String(file?.getClientOriginalName())}`
      file?.move(UPLOADS_DIRECTORY, profile.avatar)
    }

    return profile
  }
}

import { User } from '../models/User'
import { ILogger } from '@stone-js/core'
import { PostService } from '../services/PostService'
import { PostModel, PostResponse, PostUpdateRequest } from '../models/Post'
import { Delete, EventHandler, Get, Patch, Post } from '@stone-js/router'
import { IncomingHttpEvent, JsonHttpResponse, NoContentHttpResponse } from '@stone-js/http-core'
import { parseLimit } from '../helpers/query'

/**
 * Post Event Handler Options
 */
export interface PostEventHandlerOptions {
  logger: ILogger
  postService: PostService
}

/**
 * Post Event Handler
 *
 * @EventHandler() is a decorator that marks a class as a handler.
 * It acts like a controller in other frameworks.
 */
@EventHandler('/posts', { name: 'posts' })
export class PostEventHandler {
  private readonly logger: ILogger
  private readonly postService: PostService

  /**
   * Create a new instance of PostEventHandler
   *
   * @param postService
   * @param logger
   */
  constructor ({ postService, logger }: PostEventHandlerOptions) {
    this.logger = logger
    this.postService = postService
  }

  /**
   * List all posts
   */
  @Get('/', { name: 'list' })
  @JsonHttpResponse(200)
  async list (event: IncomingHttpEvent): Promise<PostResponse[]> {
    return await this.postService.list(parseLimit(event.query.get('limit')))
  }

  /**
   * List all posts by a specific author
   */
  @Get('/authors/:id(\\d+)', { name: 'listByAuthor' })
  @JsonHttpResponse(200)
  async listByAuthor (event: IncomingHttpEvent): Promise<PostResponse[]> {
    return await this.postService.listByAuthor(
      event.getParam<number>('id', 0),
      parseLimit(event.query.get('limit'))
    )
  }

  /**
   * Show a post by ID
   */
  @Get('/:post@id(\\d+)', { bindings: { post: PostService } })
  show (event: IncomingHttpEvent): PostResponse {
    return event.getParam<PostResponse>('post', {} as unknown as PostResponse)
  }

  /**
   * Create a post
   */
  @Post('/')
  async create (event: IncomingHttpEvent): Promise<{ id?: number }> {
    const id = await this.postService.create({
      ...event.getBody<PostModel>({} as any),
      authorId: event.getUser<User>()?.id ?? 0
    })

    return { id: Number(id) }
  }

  /**
   * Update a post
   *
   * The service decides who may: only the author, and only the title and the content.
   */
  @Patch('/:id', { rules: { id: /\d+/ } })
  @NoContentHttpResponse({ 'content-type': 'application/json' })
  async update (event: IncomingHttpEvent): Promise<void> {
    await this.postService.update(
      event.getUser<User>(),
      Number(event.getParam<number>('id', 0)),
      event.getBody<PostUpdateRequest>({})
    )
  }

  /**
   * Delete a post
   *
   * The service decides who may: only the author.
   */
  @Delete('/:id', { rules: { id: /\d+/ } })
  async delete (event: IncomingHttpEvent): Promise<{ statusCode: number }> {
    await this.postService.delete(event.getUser<User>(), Number(event.getParam<number>('id', 0)))
    this.logger.info(`Post deleted: ${String(event.getParam<number>('id'))}, by user: ${String(event.getUser<User>()?.id)}`)
    return { statusCode: 204 }
  }
}

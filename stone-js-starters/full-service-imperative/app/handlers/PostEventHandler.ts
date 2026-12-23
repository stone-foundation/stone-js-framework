import { User } from '../models/User'
import { PostModel, PostResponse, PostUpdateRequest } from '../models/Post'
import { FunctionalEventHandler, ILogger } from '@stone-js/core'
import { IPostService } from '../services/contracts/IPostService'
import { postResolveRouteBinding } from '../services/PostService'
import { defineRoutes, DELETE, GET, PATCH, POST } from '@stone-js/router'
import { IncomingHttpEvent, noContentHttpResponse, OutgoingHttpResponse } from '@stone-js/http-core'
import { parseLimit } from '../helpers/query'

/**
 * Post Event Handler Options
 */
export interface PostEventHandlerOptions {
  logger: ILogger
  postService: IPostService
}

/**
 * List all posts
 */
export function factoryPostListEventHandler ({ postService }: PostEventHandlerOptions): FunctionalEventHandler<IncomingHttpEvent> {
  return async function (event: IncomingHttpEvent): Promise<PostResponse[]> {
    return await postService.list(parseLimit(event.query.get('limit')))
  }
}

/**
 * List all posts by a specific author
 */
export function factoryPostListByAuthorEventHandler ({ postService }: PostEventHandlerOptions): FunctionalEventHandler<IncomingHttpEvent> {
  return async function (event: IncomingHttpEvent): Promise<PostResponse[]> {
    return await postService.listByAuthor(
      event.getParam<number>('authorId', 0),
      parseLimit(event.query.get('limit'))
    )
  }
}

/**
 * Show a post by ID
 */
export function factoryPostShowEventHandler (): FunctionalEventHandler<IncomingHttpEvent> {
  return function (event: IncomingHttpEvent): PostResponse {
    return event.getParam<PostResponse>('post', {} as unknown as PostResponse)
  }
}

/**
 * Create a post
 */
export function factoryPostCreateEventHandler ({ postService }: PostEventHandlerOptions): FunctionalEventHandler<IncomingHttpEvent> {
  return async function (event: IncomingHttpEvent): Promise<{ id?: number }> {
    const id = await postService.create({
      ...event.getBody<PostModel>({} as any),
      authorId: event.getUser<User>()?.id ?? 0
    })

    return { id: Number(id) }
  }
}

/**
 * Update a post
 *
 * The service decides who may: only the author, and only the title and the content.
 */
export function factoryPostUpdateEventHandler ({ postService }: PostEventHandlerOptions): FunctionalEventHandler<IncomingHttpEvent> {
  return async function (event: IncomingHttpEvent): Promise<OutgoingHttpResponse> {
    await postService.update(
      event.getUser<User>(),
      Number(event.getParam<number>('id', 0)),
      event.getBody<PostUpdateRequest>({})
    )

    return noContentHttpResponse({ 'content-type': 'application/json' })
  }
}

/**
 * Delete a post
 *
 * The service decides who may: only the author.
 */
export function factoryPostDeleteEventHandler ({ postService, logger }: PostEventHandlerOptions): FunctionalEventHandler<IncomingHttpEvent> {
  return async function (event: IncomingHttpEvent): Promise<{ statusCode: number }> {
    await postService.delete(event.getUser<User>(), Number(event.getParam<number>('id', 0)))
    logger.info(`Post deleted: ${String(event.getParam<number>('id'))}, by user: ${String(event.getUser<User>()?.id)}`)
    return { statusCode: 204 }
  }
}

/**
 * Post Event Handler
*/
export const PostEventHandler = defineRoutes(
  [
    [factoryPostListEventHandler, { isFactory: true, path: '/posts/', method: GET, name: 'posts.list' }],
    [factoryPostCreateEventHandler, { isFactory: true, path: '/posts/', method: POST, name: 'posts.create' }],
    [factoryPostUpdateEventHandler, { isFactory: true, path: '/posts/:id', method: PATCH, name: 'posts.update', rules: { id: /\d+/ } }],
    [factoryPostDeleteEventHandler, { isFactory: true, path: '/posts/:id', method: DELETE, name: 'posts.delete', rules: { id: /\d+/ } }],
    [factoryPostListByAuthorEventHandler, { isFactory: true, path: '/posts/authors/:authorId(\\d+)', method: GET, name: 'posts.list-by-author' }],
    [factoryPostShowEventHandler, { isFactory: true, path: '/posts/:post@id(\\d+)', method: GET, name: 'posts.show', bindings: { post: postResolveRouteBinding } }]
  ]
)

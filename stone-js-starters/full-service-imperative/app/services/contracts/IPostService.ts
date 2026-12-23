import { User } from '../../models/User'
import { Post, PostCreateModel, PostUpdateRequest } from '../../models/Post'

/**
 * Post Service contract
 */
export interface IPostService {
  /**
   * List posts.
   *
   * @param limit - The limit of posts to list.
   */
  list: (limit?: number) => Promise<Post[]>

  /**
   * Retrieve posts by a specific user.
   *
   * @param authorId - The author ID.
   * @param limit - The number of posts to retrieve.
   */
  listByAuthor: (authorId: number, limit?: number) => Promise<Post[]>

  /**
   * Find a post by ID.
   *
   * @param id - The ID of the post.
   * @returns The found post.
   * @throws NotFoundError if post is not found.
   */
  findById: (id: number) => Promise<Post>

  /**
   * Create a new post.
   *
   * Only the title, the content and the author are taken: the id and the dates are the server's.
   *
   * @param payload - The post data to create.
   */
  create: (payload: Pick<PostCreateModel, 'title' | 'content' | 'authorId'>) => Promise<bigint | undefined>

  /**
   * Update an existing post. Only the author may, and only the title and the content.
   *
   * @param actor - The signed-in user who asks.
   * @param id - The ID of the post.
   * @param payload - The post data to update.
   * @throws NotFoundError if the post does not exist.
   * @throws ForbiddenError if the actor is not the author.
   */
  update: (actor: User | undefined, id: number, payload: PostUpdateRequest) => Promise<void>

  /**
   * Delete a post. Only the author may.
   *
   * @param actor - The signed-in user who asks.
   * @param id - The ID of the post.
   * @throws NotFoundError if the post does not exist.
   * @throws ForbiddenError if the actor is not the author.
   */
  delete: (actor: User | undefined, id: number) => Promise<void>
}

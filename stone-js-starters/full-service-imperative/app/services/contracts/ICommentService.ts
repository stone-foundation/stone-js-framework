import { User } from '../../models/User'
import { Comment, CommentModel } from '../../models/Comment'

/**
 * Comment Service contract
 */
export interface ICommentService {
  /**
   * List comments.
   *
   * @param limit - The limit of comments to list.
   */
  list: (limit?: number) => Promise<Comment[]>

  /**
   * Retrieve comments for a specific post.
   *
   * @param postId - The post ID.
   * @param limit - The number of comments to retrieve.
   */
  listByPost: (postId: number, limit?: number) => Promise<Comment[]>

  /**
   * Retrieve comments by a specific user.
   *
   * @param authorId - The author ID.
   * @param limit - The number of comments to retrieve.
   */
  listByAuthor: (authorId: number, limit?: number) => Promise<Comment[]>

  /**
   * Find a comment by ID.
   *
   * @param id - The ID of the comment.
   * @returns The found comment.
   * @throws NotFoundError if comment is not found.
   */
  findById: (id: number) => Promise<Comment>

  /**
   * Create a new comment.
   *
   * Only the content, the author and the post are taken: the id and the date are the server's.
   *
   * @param payload - The comment data to create.
   */
  create: (payload: Pick<CommentModel, 'content' | 'authorId' | 'postId'>) => Promise<bigint | undefined>

  /**
   * Update an existing comment. Only the author may, and only the content.
   *
   * @param actor - The signed-in user who asks.
   * @param id - The ID of the comment.
   * @param payload - The comment data to update.
   * @throws NotFoundError if comment is not found.
   * @throws ForbiddenError if the actor is not the author.
   */
  update: (actor: User | undefined, id: number, payload: Partial<CommentModel>) => Promise<void>

  /**
   * Delete a comment. Only the author may.
   *
   * @param actor - The signed-in user who asks.
   * @param id - The ID of the comment.
   * @throws NotFoundError if comment is not found.
   * @throws ForbiddenError if the actor is not the author.
   */
  delete: (actor: User | undefined, id: number) => Promise<void>
}

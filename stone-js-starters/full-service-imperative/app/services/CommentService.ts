import { BadRequestError, NotFoundError } from '@stone-js/http-core'
import { DependencyResolver } from '@stone-js/router'
import { User } from '../models/User'
import { assertOwner } from '../security/ownership'
import { Comment, CommentModel } from '../models/Comment'
import { defineService, isNotEmpty } from '@stone-js/core'
import { ICommentService } from './contracts/ICommentService'
import { ICommentRepository } from '../repositories/contracts/ICommentRepository'
import { isFilled } from '../helpers/input'

/**
 * Comment Service Options
 */
export interface CommentServiceOptions {
  commentRepository: ICommentRepository
}

/**
 * Factory Comment Service
 */
export function factoryCommentService ({ commentRepository }: CommentServiceOptions): ICommentService {
  return {
    /**
     * List comments.
     *
     * @param limit - The limit of comments to list.
     */
    async list (limit: number = 10): Promise<Comment[]> {
      return await commentRepository.list({ limit })
    },

    /**
     * Retrieve comments for a specific post.
     *
     * @param postId - The post ID.
     * @param limit - The number of comments to retrieve.
     */
    async listByPost (postId: number, limit: number = 10): Promise<Comment[]> {
      return await commentRepository.list({ postId, limit })
    },

    /**
     * Retrieve comments by a specific user.
     *
     * @param authorId - The author ID.
     * @param limit - The number of comments to retrieve.
     */
    async listByAuthor (authorId: number, limit: number = 10): Promise<Comment[]> {
      return await commentRepository.list({ authorId, limit })
    },

    /**
     * Find a comment by ID.
     *
     * @param id - The ID of the comment.
     * @returns The found comment.
     */
    async findById (id: number): Promise<Comment> {
      const comment: Comment | undefined = await commentRepository.findById(id)
      if (isNotEmpty<CommentModel>(comment)) return comment
      throw new NotFoundError(`Comment with ID ${id} not found`)
    },

    /**
     * Create a new comment.
     *
     * Only the content, the author and the post are taken: the id and the date are the server's.
     *
     * @param payload - The comment data to create.
     * @throws BadRequestError if the content is missing or is not a non-empty string.
     */
    async create ({ content, authorId, postId }: Pick<CommentModel, 'content' | 'authorId' | 'postId'>): Promise<bigint | undefined> {
      if (!isFilled(content)) {
        throw new BadRequestError('A content is required')
      }

      return await commentRepository.create({ content, authorId, postId, createdAt: Date.now() })
    },

    /**
     * Update an existing comment.
     *
     * Only the author may update it, and only the content. No route exposes it yet; when one does,
     * the guard is already here.
     *
     * @param actor - The signed-in user who asks.
     * @param id - The ID of the comment.
     * @param payload - The comment data to update.
     * @throws NotFoundError if the comment does not exist.
     * @throws ForbiddenError if the actor is not the author.
     */
    async update (actor: User | undefined, id: number, payload: Partial<CommentModel>): Promise<void> {
      const comment = await this.findById(id)
      assertOwner(actor, comment.author.id, 'comments')

      if (typeof payload.content === 'string') {
        await commentRepository.update(id, { content: payload.content })
      }
    },

    /**
     * Delete a comment.
     *
     * Only the author may delete it.
     *
     * @param actor - The signed-in user who asks.
     * @param id - The ID of the comment.
     * @throws NotFoundError if the comment does not exist.
     * @throws ForbiddenError if the actor is not the author.
     */
    async delete (actor: User | undefined, id: number): Promise<void> {
      const comment = await this.findById(id)
      assertOwner(actor, comment.author.id, 'comments')

      await commentRepository.delete(id)
    }
  }
}

/**
 * Resolve route binding.
 *
 * @param _key - The key of the binding.
 * @param value - The value of the binding.
 * @param container - The container instance.
 */
export async function commentResolveRouteBinding (_key: string, value: any, container?: DependencyResolver): Promise<Comment | undefined> {
  const commentService = container?.resolve<ICommentService>('commentService')
  return await commentService?.findById(Number(value))
}

/**
 * Comment Service
 */
export const CommentService = defineService(factoryCommentService, { isFactory: true, singleton: true, alias: 'commentService' })

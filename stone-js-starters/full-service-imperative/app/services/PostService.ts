import { BadRequestError, NotFoundError } from '@stone-js/http-core'
import { DependencyResolver } from '@stone-js/router'
import { IPostService } from './contracts/IPostService'
import { defineService, isNotEmpty } from '@stone-js/core'
import { User } from '../models/User'
import { assertOwner } from '../security/ownership'
import { Post, PostCreateModel, PostModel, PostUpdateRequest } from '../models/Post'
import { IPostRepository } from '../repositories/contracts/IPostRepository'
import { isFilled } from '../helpers/input'

/**
 * Post Service Options
 */
export interface PostServiceOptions {
  postRepository: IPostRepository
}

/**
 * Factory Post Service
 */
export function factoryPostService ({ postRepository }: PostServiceOptions): IPostService {
  return {
    /**
     * List posts.
     *
     * @param limit - The limit of posts to list.
     */
    async list (limit: number = 10): Promise<Post[]> {
      return await postRepository.list({ limit })
    },

    /**
     * Retrieve posts by a specific user.
     *
     * @param authorId - The author ID.
     * @param limit - The number of posts to retrieve.
     */
    async listByAuthor (authorId: number, limit: number = 10): Promise<Post[]> {
      return await postRepository.listByAuthor(authorId, limit)
    },

    /**
     * Find a post by ID.
     *
     * @param id - The ID of the post.
     * @returns The found post.
     */
    async findById (id: number): Promise<Post> {
      const post: Post | undefined = await postRepository.findById(id)
      if (isNotEmpty<PostModel>(post)) return post
      throw new NotFoundError(`Post with ID ${id} not found`)
    },

    /**
     * Create a new post.
     *
     * Only the title, the content and the author are taken: the id and the dates are the server's.
     *
     * @param payload - The post data to create.
     * @throws BadRequestError if the title or the content is missing or is not a non-empty string.
     */
    async create ({ title, content, authorId }: Pick<PostCreateModel, 'title' | 'content' | 'authorId'>): Promise<bigint | undefined> {
      if (!isFilled(title) || !isFilled(content)) {
        throw new BadRequestError('A title and a content are required')
      }

      return await postRepository.create({ title, content, authorId, createdAt: Date.now(), updatedAt: Date.now() })
    },

    /**
     * Update an existing post.
     *
     * Only the author may update it, and only the title and the content: the author, the id and the
     * creation date are never taken from the payload.
     *
     * @param actor - The signed-in user who asks.
     * @param id - The ID of the post.
     * @param payload - The post data to update.
     * @throws NotFoundError if the post does not exist.
     * @throws ForbiddenError if the actor is not the author.
     */
    async update (actor: User | undefined, id: number, payload: PostUpdateRequest): Promise<void> {
      const post = await this.findById(id)
      assertOwner(actor, post.author.id, 'posts')

      const changes: Partial<PostModel> = { updatedAt: Date.now() }
      if (typeof payload.title === 'string') changes.title = payload.title
      if (typeof payload.content === 'string') changes.content = payload.content

      await postRepository.update(id, changes)
    },

    /**
     * Delete a post.
     *
     * Only the author may delete it.
     *
     * @param actor - The signed-in user who asks.
     * @param id - The ID of the post.
     * @throws NotFoundError if the post does not exist.
     * @throws ForbiddenError if the actor is not the author.
     */
    async delete (actor: User | undefined, id: number): Promise<void> {
      const post = await this.findById(id)
      assertOwner(actor, post.author.id, 'posts')

      await postRepository.delete(id)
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
export async function postResolveRouteBinding (_key: string, value: any, container?: DependencyResolver): Promise<Post | undefined> {
  const postService = container?.resolve<IPostService>('postService')
  return await postService?.findById(Number(value))
}

/**
 * Post Service
 */
export const PostService = defineService(factoryPostService, { isFactory: true, singleton: true, alias: 'postService' })

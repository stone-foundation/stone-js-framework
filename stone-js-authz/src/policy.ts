import { IncomingEvent } from '@stone-js/core'

/**
 * The contract a policy class exposes.
 *
 * One method, `authorize(event)`, returning whether the caller may proceed. It receives the event, so
 * a policy can load the record it protects, and it is resolved by the container, so its constructor
 * receives the services it needs to do that:
 *
 * ```ts
 * @Policy('post.update')
 * export class UpdatePostPolicy implements IPolicy {
 *   constructor ({ posts, router }: { posts: PostService, router: Router }) {
 *     this.posts = posts
 *     this.router = router
 *   }
 *
 *   async authorize (event) {
 *     const post = await this.posts.find(await this.router.findParam(event, 'id'))
 *     return post.authorId === event.getMetadataValue('auth')?.sub
 *   }
 * }
 * ```
 *
 * A policy runs as route middleware, before the router has bound the route's parameters, so
 * `event.get('id')` and `event.getParam('id')` have nothing to read yet and throw
 * (`Event is not bound`). Ask the router: `findParam(event, 'id')` finds the route, binds it and
 * answers, once per event.
 *
 * That is the case an ability alone cannot express: "may update **this** post" needs the post. An
 * ability answers what a role may do; a policy answers what this caller may do to this record.
 *
 * The event type is a parameter because a policy reads its event: `implements IPolicy<IncomingHttpEvent>`
 * types `authorize (event)` as that event, headers and cookies included. Without it, narrowing the
 * parameter in an implementation is rejected outright, since a function-typed property is contravariant
 * on its parameters, and an application had to drop the `implements` clause to write what it meant.
 */
export interface IPolicy<EventType extends IncomingEvent = IncomingEvent> {
  /** Whether the caller may proceed. */
  authorize: (event: EventType) => boolean | Promise<boolean>
}

/** A class that can be resolved into an {@link IPolicy}. */
export type PolicyClass = new (...args: any[]) => IPolicy<any>

/**
 * Whether a value is a policy class rather than a policy.
 *
 * @param value - The candidate.
 * @returns Whether it must be resolved before use.
 */
export function isPolicyClass (value: unknown): value is PolicyClass {
  return typeof value === 'function' && typeof (value as any).prototype?.authorize === 'function'
}

/**
 * Whether a value is an already-built policy.
 *
 * @param value - The candidate.
 * @returns Whether it exposes `authorize`.
 */
export function isPolicy (value: unknown): value is IPolicy {
  return typeof value === 'object' && value !== null && typeof (value as any).authorize === 'function'
}

/**
 * The imperative counterpart of a policy class: a plain function.
 *
 * It receives the same dependencies a class would get through its constructor.
 *
 * @param authorize - Decides whether the caller may proceed.
 * @returns A factory producing a policy.
 *
 * @example
 * ```typescript
 * export const updatePostPolicy = definePolicy(({ posts, router }) => async (event) => {
 *   const post = await posts.find(await router.findParam(event, 'id'))
 *   return post.authorId === event.getMetadataValue('auth')?.sub
 * })
 * ```
 */
export function definePolicy (
  authorize: (dependencies: any) => (event: IncomingEvent) => boolean | Promise<boolean>
): (dependencies: any) => IPolicy {
  return (dependencies: any) => ({ authorize: authorize(dependencies) })
}

import { IResource } from '../declarations'
import { RETURNS_KEY } from './constants'
import { addMetadata, methodDecoratorLegacyWrapper } from '@stone-js/core'

/**
 * A resource class, which may be named instead of an instance. The container resolves it, so its
 * constructor receives the services it asked for.
 */
type ResourceClass = new (...args: any[]) => IResource<any, any>

/**
 * What a handler declares it exposes: a resource, a resource class, or the alias of a resource class
 * registered with `@ApiResource`.
 */
export type ReturnsInput = IResource<any, any> | ResourceClass | string

/**
 * What `@Returns` records for one handler method.
 */
export interface ReturnsMetadata {
  /** The decorated method's name, so the declaration can be found again at request time. */
  action: string | symbol
  /** What that method exposes. */
  resource: ReturnsInput
}

/**
 * Method decorator: declare what a handler exposes.
 *
 * ```ts
 * @Returns(userResource)   // the resource itself
 * @Returns(UserResource)   // its class, resolved through the container
 * @Returns('user')         // a registered resource class
 * ```
 *
 * The counterpart of `@Validate`: one says what comes in, the other what goes out, and between them
 * the handler is free to return its domain model whole. Whatever the model gains later, a password
 * hash, an internal flag, does not leak, because the resource decides what leaves.
 *
 * Like `@Validate`, the declaration is recorded on the handler under this module's own key, and it takes
 * effect where the router runs: the middleware that reads it is registered on the router's middleware
 * (`stone.router.middleware`), so it shapes what the router's handlers return. An application with no
 * router has nothing that reads it, so one that declares `@Returns` on its one handler does not start:
 * the handler's model would leave whole, hidden fields included. You may
 * instead put the resource on the route (`@Get('/users/:id', { resource: userResource })`), which keeps
 * everything a route does in one place; both forms end up in the same middleware.
 *
 * @param resource - What the handler exposes.
 * @returns A method decorator.
 */
export const Returns = <T extends Function = Function>(resource: ReturnsInput): MethodDecorator => {
  return methodDecoratorLegacyWrapper<T>((_target: T, context: ClassMethodDecoratorContext<T>): undefined => {
    addMetadata(context as ClassMethodDecoratorContext, RETURNS_KEY, { action: context.name, resource })
  })
}

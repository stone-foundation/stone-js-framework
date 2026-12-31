import { THROTTLE_KEY } from './constants'
import { RateLimitInput } from '../declarations'
import { addMetadata, methodDecoratorLegacyWrapper } from '@stone-js/core'

/**
 * Declare what a handler method is throttled by.
 *
 * The declaration is recorded on the handler, and it is enforced where the router runs: the middleware
 * that reads it is registered on the router's middleware (`stone.router.middleware`), so it throttles
 * what the router dispatches to the method. An application with no router has nothing that reads it,
 * so one that declares `@Throttle` on its one handler does not start.
 * Declaring it on the route is usually better, because the route is then the single description of
 * itself and a group can compose its own budget on top.
 *
 * @param rateLimit - One rule, or several that all apply.
 * @returns A method decorator.
 *
 * @example
 * ```ts
 * class AuthController {
 *   @Throttle({ max: 3, window: 900, by: 'email' })
 *   sendCode (event: IncomingHttpEvent) { … }
 * }
 * ```
 */
export const Throttle = <T extends Function = Function>(rateLimit: RateLimitInput): MethodDecorator => {
  return methodDecoratorLegacyWrapper<T>((_target: T, context: ClassMethodDecoratorContext<T>): undefined => {
    addMetadata(context as ClassMethodDecoratorContext, THROTTLE_KEY, { action: context.name, rateLimit })
  })
}

import { JwtClaims } from '../declarations'
import { normalizeScopes } from './guards'
import { PROTECT_KEY } from '../decorators/constants'
import { ProtectInput, ProtectMetadata } from '../decorators/Protect'
import { AuthenticationError, InsufficientScopeError } from '../errors/AuthErrors'
import {
  ClassType, IBlueprint, IncomingEvent, NextMiddleware, OutgoingResponse,
  getMetadata, hasMetadata, type MetaMiddleware
} from '@stone-js/core'

/**
 * Route middleware: enforce what a route or a handler declared it requires.
 *
 * ```ts
 * @Get('/me', { auth: true })
 * @Get('/tasks', { auth: 'tasks:write' })
 * ```
 *
 * The requirement is declared, not wired: that is what makes it readable. A guard buried in a
 * middleware list protects the endpoint but tells nothing else about it, so the contract cannot say
 * the endpoint is protected and a caller reads its 401 as a bug. Declared on the route or the handler,
 * the same fact serves both the runtime and the documentation.
 *
 * Anonymous callers get an `AuthenticationError` (401); an authenticated caller missing a scope gets
 * an `InsufficientScopeError` (403). Routes that declare nothing pass straight through.
 */
export class ProtectRouteMiddleware {
  private readonly blueprint: IBlueprint

  /**
   * @param dependencies - Auto-wired container services.
   */
  constructor ({ blueprint }: { blueprint: IBlueprint }) {
    this.blueprint = blueprint
  }

  /**
   * Enforce the declared requirement, then continue.
   *
   * @param event - The incoming event.
   * @param next - The next middleware.
   * @returns The response.
   */
  async handle (event: IncomingEvent, next: NextMiddleware<IncomingEvent, OutgoingResponse>): Promise<OutgoingResponse> {
    const required = this.requirementFor(event)

    if (required !== undefined) {
      const claims = event.getMetadataValue<JwtClaims>('auth')

      if (claims === undefined) {
        throw new AuthenticationError('Authentication required.')
      }

      // A route inside a group holds the group's requirement and its own (the router composes them
      // into a list), and `true` in that list only says "signed in", which the claims above settled.
      // Left in, it would be asked for as a scope. A scope named twice is asked for once.
      const scopes = [...new Set([required].flat().filter((scope) => scope !== true))]
      const granted = normalizeScopes(claims.scope)
      const missing = scopes.filter((scope) => !granted.includes(scope))

      if (missing.length > 0) {
        throw new InsufficientScopeError(`Missing required scope(s): ${missing.join(', ')}.`)
      }
    }

    return await next(event)
  }

  /**
   * What the route and the handler about to run require, both.
   *
   * A requirement is a gate, and a gate declared in two places holds in both: the scopes add up, and
   * the strictest guard wins. A route that says `auth: 'admin'` over a handler that says
   * `@Protect('write')` asks for `admin` and `write`; a route that only says `auth: true` cannot
   * loosen what its handler asks, nor a handler that says `@Protect()` loosen what the route asks.
   * It is the same rule that makes a group's requirement hold for every route inside it.
   *
   * @param event - The incoming event.
   * @returns The requirement, or `undefined` when nothing is required.
   */
  private requirementFor (event: IncomingEvent): ProtectInput | undefined {
    // Duck-typed throughout: the kernel is agnostic, and an event without a router carries no route.
    const route = (event as unknown as {
      getRoute?: () => { getOption?: <T>(k: string) => T } | undefined
    }).getRoute?.()

    const onRoute = route?.getOption?.<ProtectInput>('auth')
    const onHandler = this.declaredOnHandler(route)

    if (onRoute === undefined) { return onHandler }
    if (onHandler === undefined) { return onRoute }

    return [...new Set([onRoute, onHandler].flat())] as ProtectInput
  }

  /**
   * What the handler about to run declared with `@Protect`.
   *
   * @param route - The route of the event, when there is a router.
   * @returns The requirement, or `undefined` when the handler declares none.
   */
  private declaredOnHandler (route: { getOption?: <T>(k: string) => T } | undefined): ProtectInput | undefined {
    const handler = route?.getOption?.<{ module?: ClassType, action?: string | symbol }>('handler') ??
      this.blueprint.get<{ module?: ClassType, action?: string | symbol }>('stone.kernel.eventHandler', {})

    const module = handler?.module
    if (module === undefined || !hasMetadata(module, PROTECT_KEY)) { return undefined }

    const declarations = getMetadata<ClassType, ProtectMetadata[]>(module, PROTECT_KEY, [])
    const action = handler?.action

    return (
      action === undefined
        ? declarations[0]
        : declarations.find((declaration) => declaration.action === action)
    )?.auth
  }
}

/**
 * Meta middleware for route-declared authentication requirements.
 *
 * Its priority puts it ahead of validation: there is no point parsing a payload for a caller who is
 * not allowed to send one.
 */
export const MetaProtectRouteMiddleware: MetaMiddleware<any, any> = {
  module: ProtectRouteMiddleware,
  isClass: true,
  priority: 3
}

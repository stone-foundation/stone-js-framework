import { CAN_KEY } from '../decorators/constants'
import { isPolicy, isPolicyClass, IPolicy } from '../policy'
import { AuthzOptions, AppAbility } from '../declarations'
import { CanInput, CanMetadata } from '../decorators/Can'
import { AuthorizationError } from '../errors/AuthorizationError'
import {
  ClassType, IBlueprint, IContainer, IncomingEvent, NextMiddleware, OutgoingResponse,
  getMetadata, hasMetadata, type MetaMiddleware
} from '@stone-js/core'

/**
 * Name a subject for an error message.
 *
 * A subject is a string, a class or an instance, and `String(...)` on the last two yields
 * `[object Object]` — an authorization failure that says nothing about what was refused.
 *
 * @param subject - What the rule was checked against.
 * @returns Something worth reading.
 */
function describeSubject (subject: unknown): string {
  if (typeof subject === 'string') { return subject }
  if (typeof subject === 'function') { return subject.name }
  if (typeof subject === 'object' && subject !== null) { return subject.constructor.name }
  return String(subject)
}

/**
 * Route middleware: enforce what a route or a handler declared it authorizes.
 *
 * ```ts
 * @Delete('/posts/:id', { authz: { action: 'delete', subject: 'Post' } })
 * @Patch('/posts/:id', { authz: 'post.update' })   // a registered policy
 * ```
 *
 * An ability answers what a role may do and is checked against the ability `AbilityMiddleware`
 * attached. A **policy** answers what this caller may do to this record, so it receives the event and
 * is resolved by the container: "may update this post" needs the post, which an ability cannot load.
 *
 * Declared rather than wired, so the same fact serves the runtime and the contract: a guard hidden in
 * a middleware list protects the endpoint but tells nothing else about it.
 */
export class CanRouteMiddleware {
  private readonly blueprint: IBlueprint
  private readonly container?: IContainer

  /**
   * @param dependencies - Auto-wired container services.
   */
  constructor ({ blueprint, container }: { blueprint: IBlueprint, container?: IContainer }) {
    this.blueprint = blueprint
    this.container = container
  }

  /**
   * Enforce the declared rule, then continue.
   *
   * @param event - The incoming event.
   * @param next - The next middleware.
   * @returns The response.
   */
  async handle (event: IncomingEvent, next: NextMiddleware<IncomingEvent, OutgoingResponse>): Promise<OutgoingResponse> {
    const declared = this.ruleFor(event)

    if (declared !== undefined) {
      await this.enforce(event, declared)
    }

    return await next(event)
  }

  /**
   * Check the rule, whichever kind it is.
   *
   * @param event - The incoming event.
   * @param declared - The declared rule.
   * @throws {AuthorizationError} When the caller may not proceed.
   */
  private async enforce (event: IncomingEvent, declared: CanInput): Promise<void> {
    // A chain is a conjunction of gates, enforced in declaration order: the group's policy first,
    // then the child's, because that is the order the group composed them in and the outer gate is
    // the one that must not be reachable past. The first denial answers, and later gates never run,
    // for the same reason a guard runs before a transform.
    //
    // A chain is also a set. The router composes a group with its children once for every time the
    // key was declared composable, and the module's blueprint is merged once for every `@Policy`
    // class (and once more beside `@Authz` or `authzBlueprint`), arrays concatenating on the way:
    // N declarations composed the group's gate N times. A gate is a question about the event, so
    // asking it twice cannot change the answer, and neither can naming the same policy on the group
    // and on a route inside it. Each gate runs once, at the place it first appeared.
    if (Array.isArray(declared)) {
      for (const gate of new Set(declared)) {
        await this.enforce(event, gate)
      }
      return
    }

    if (typeof declared === 'string') {
      const policy = this.policy(declared)
      if (!(await policy.authorize(event))) {
        throw new AuthorizationError(`The policy '${declared}' denied this request.`)
      }
      return
    }

    const { action, subject, field } = declared
    const ability = event.getMetadataValue<AppAbility>('ability')

    if (ability?.can === undefined || !ability.can(action as any, subject as any, field)) {
      throw new AuthorizationError(`Not allowed to ${String(action)} ${describeSubject(subject)}.`)
    }
  }

  /**
   * The policy registered under a name, built through the container so it gets its services.
   *
   * @param name - The registered name.
   * @returns The policy.
   * @throws {AuthorizationError} When no policy is registered under that name, or when what is
   *   registered cannot be built into one.
   */
  private policy (name: string): IPolicy<any> {
    const registry = this.blueprint.get<AuthzOptions>('stone.authz', {}).policies ?? {}
    const entry = registry[name]

    if (entry === undefined) {
      throw new AuthorizationError(
        `The route declares \`authz: '${name}'\`, but no policy is registered under that name. ` +
        'Register one with `@Policy(\'' + name + '\')`, or name an ability instead. Denying is the ' +
        'only safe answer: a missing policy must never read as permission.'
      )
    }

    const policy = isPolicy(entry) ? entry : this.build(entry)

    if (!isPolicy(policy)) {
      throw new AuthorizationError(
        `The policy '${name}' is registered, but what is registered is not a policy: an entry is a policy ` +
        '(an object with `authorize`), a class with an `authorize` method, or a `definePolicy` factory. ' +
        'Denying is the only safe answer.'
      )
    }

    return policy
  }

  /**
   * Build what a registry entry stands for, when it is not a policy yet.
   *
   * A class and a `definePolicy` factory are both functions the container knows how to build: it
   * instantiates a class and calls a factory, handing either its services. That is what makes the
   * imperative form the twin of `@Policy`: `definePolicy(({ posts }) => ...)` receives what
   * `constructor ({ posts })` would.
   *
   * @param entry - The registered value.
   * @returns What the entry built, or `undefined` when it is not something that can be built.
   */
  private build (entry: unknown): unknown {
    if (typeof entry !== 'function') { return undefined }

    if (this.container?.resolve !== undefined) { return this.container.resolve(entry as any, true) }

    // No container (a bare unit test): a class gets no services, a factory an empty bag of them.
    if (isPolicyClass(entry)) {
      const PolicyClass = entry
      return new PolicyClass({})
    }

    return (entry as (dependencies: unknown) => unknown)({})
  }

  /**
   * What the route or the handler about to run authorizes.
   *
   * @param event - The incoming event.
   * @returns The rule, or `undefined` when nothing is declared.
   */
  private ruleFor (event: IncomingEvent): CanInput | undefined {
    // Duck-typed throughout: the kernel is agnostic, and an event without a router carries no route.
    const route = (event as unknown as {
      getRoute?: () => { getOption?: <T>(k: string) => T } | undefined
    }).getRoute?.()

    const onRoute = route?.getOption?.<CanInput>('authz')
    if (onRoute !== undefined) { return onRoute }

    const handler = route?.getOption?.<{ module?: ClassType, action?: string | symbol }>('handler') ??
      this.blueprint.get<{ module?: ClassType, action?: string | symbol }>('stone.kernel.eventHandler', {})

    const module = handler?.module
    if (module === undefined || !hasMetadata(module, CAN_KEY)) { return undefined }

    const declarations = getMetadata<ClassType, CanMetadata[]>(module, CAN_KEY, [])
    const action = handler?.action

    return (
      action === undefined
        ? declarations[0]
        : declarations.find((declaration) => declaration.action === action)
    )?.authz
  }
}

/**
 * Meta middleware for route-declared authorization.
 *
 * Its priority puts it just after authentication and ahead of validation: who the caller is, then
 * whether they may, then what they sent.
 */
export const MetaCanRouteMiddleware: MetaMiddleware<any, any> = {
  module: CanRouteMiddleware,
  isClass: true,
  priority: 4
}

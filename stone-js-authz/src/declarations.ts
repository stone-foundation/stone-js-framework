import { MongoAbility } from '@casl/ability'

/**
 * The application ability: what a given principal can and cannot do.
 *
 * Backed by CASL's `MongoAbility`, so it supports both RBAC (action + subject type) and ABAC
 * (conditions on subject instances). The very same ability works on the frontend to show/hide UI.
 */
export type AppAbility = MongoAbility

/** An action, e.g. `'read'`, `'update'`, `'manage'` (CASL's wildcard). */
export type Action = string

/**
 * A subject: a type name (`'Post'`) or a concrete instance for ABAC checks.
 *
 * An instance is any object, the value of an interface as much as a literal: `Record<PropertyKey, unknown>`
 * refused an instance typed by an `interface` (an interface has no index signature, so it is not
 * assignable to an index signature of `unknown`), which is what `subject('Task', task)` returns. An
 * index signature of `any` takes every object, as CASL's own subject type does.
 */
export type Subject = string | Record<PropertyKey, any>

/**
 * Builds the ability for a principal. Provide this via `stone.authz.resolveAbility`.
 *
 * The principal is the one your authentication produced, and no type of this package can name it, so the
 * parameter is `any`: a resolver typed on your own user, `(user?: User) => ...`, is a resolver. Typed
 * `unknown`, it refused one, since a function is contravariant in its parameters.
 */
export type AbilityResolver = (user: any) => AppAbility

/**
 * Authorization configuration (`stone.authz.*`).
 */
export interface AuthzOptions {
  /** Builds the ability for the current principal. Defaults to a deny-all ability. */
  resolveAbility?: AbilityResolver

  /**
   * Named policies a route or a handler can refer to by name.
   *
   * Filled by `@Policy`, and may be set by hand. An entry is a policy (an object with `authorize`), a
   * class with an `authorize` method, or what `definePolicy` builds: a class and a factory are built
   * by the container, from its services. Register by hand with `blueprint.add(...)`, which merges
   * with what `@Policy` declared (`set` would replace the whole registry). Naming a policy that is not
   * registered **denies** the request: a missing policy must never read as permission.
   */
  policies?: Record<string, unknown>
}

/**
 * The authorization service contract.
 */
export interface IAuthorizer<UserType = unknown> {
  /** Build the ability for a principal. */
  abilityFor: (user: UserType) => AppAbility
  /** Whether the principal may perform `action` on `subject`. */
  can: (user: UserType, action: Action, subject: Subject, field?: string) => boolean
  /** Whether the principal may NOT perform `action` on `subject`. */
  cannot: (user: UserType, action: Action, subject: Subject, field?: string) => boolean
  /** Assert the principal may perform `action` on `subject`, or throw. */
  authorize: (user: UserType, action: Action, subject: Subject, field?: string) => void
}

import type { IncomingEvent } from '@stone-js/core'
import {
  Authorizer,
  Authz,
  authorize,
  defineAbility,
  definePolicy,
  subject,
  type AbilityResolver,
  type AuthzOptions,
  type IAuthorizer,
  type IPolicy,
  type MongoAbility,
  type Subject
} from '@stone-js/authz'

/**
 * The patterns the documentation shows for this package, compiled under `strict`, against the built
 * declarations.
 *
 * Three types refused what the runtime takes, and each change only widens an input:
 * - `Subject` was `string | Record<PropertyKey, unknown>`, which refuses an instance typed by an
 *   `interface` (an interface has no index signature), and that is what `subject('Task', task)` returns;
 * - `AbilityResolver` was `(user: unknown) => AppAbility`, which refuses a resolver typed on the
 *   application's own user, since a function is contravariant in its parameters;
 * - `definePolicy` typed its event as the agnostic `IncomingEvent`, which has no `getUser`, with no way
 *   to say another, where `IPolicy` has one.
 */

interface User { id: string, role: string }
interface Task { id: string, ownerId: string }
interface HttpishEvent extends IncomingEvent { getUser: <T>() => T | undefined }

// An instance typed by an interface is a subject, and so is its `subject('Task', task)` form.
const task: Task = { id: '1', ownerId: 'u1' }
const authorizer = Authorizer.create()
export const instance: boolean = authorizer.can(undefined, 'update', task)
export const asSubject: boolean = authorizer.can(undefined, 'update', subject('Task', task))
export const byName: boolean = authorizer.can(undefined, 'update', 'Task')
export const viaTheContract = (contract: IAuthorizer): void => contract.authorize(undefined, 'update', subject('Task', task))
export const guarded = authorize('update', subject('Task', task))
export const named: Subject[] = ['Task', { id: 1 }, task]

// What is not a subject is still refused.
// @ts-expect-error a number is not a subject
export const aNumber: Subject = 42
// @ts-expect-error and neither is nothing
export const nothing: Subject = undefined

// A resolver typed on the application's own user, declared or given in place.
const abilityFor = (user?: User): MongoAbility => defineAbility((can) => { can('read', 'Task', { ownerId: user?.id }) })
export const resolver: AbilityResolver = abilityFor
export const options: AuthzOptions = { resolveAbility: abilityFor }
export const inPlace: AuthzOptions = { resolveAbility: (user: User) => defineAbility((can) => { can('manage', 'Task', { ownerId: user.id }) }) }
export const created = Authorizer.create(abilityFor)
export const declared = Authz({ resolveAbility: abilityFor })

// What compiled before compiles still: a resolver that takes what it cannot name.
export const unknownUser: AbilityResolver = (user: unknown) => defineAbility((can) => { if (user !== undefined) can('read', 'Task') })
export const anyUser: AbilityResolver = (user: any) => defineAbility((can) => { if (user?.role === 'admin') can('manage', 'all') })
export const noUser: AbilityResolver = () => defineAbility(() => {})
// @ts-expect-error a resolver returns an ability
export const notAnAbility: AbilityResolver = (user: User) => user.id

// A policy function says which event it reads, by a type argument or by annotating the parameter.
export const typedByArgument = definePolicy<HttpishEvent>(({ posts }) => async (event) => (await posts.find('1')).authorId === event.getUser<User>()?.id)
export const typedByParameter = definePolicy(() => (event: HttpishEvent) => event.getUser<User>() !== undefined)
export const asAPolicy: IPolicy<HttpishEvent> = typedByArgument({ posts: { find: async () => ({ authorId: 'u1' }) } })

// What compiled before compiles still: no type argument is the agnostic event, and `IPolicy` as it was.
export const agnostic = definePolicy(({ posts }) => async (event) => (await posts.find(event.get<string>('id'))) !== undefined)
export const agnosticPolicy: IPolicy = agnostic({ posts: { find: async () => 1 } })
export const agnosticContract: IPolicy<IncomingEvent> = agnostic({})
export const byMetadata = definePolicy(() => (event) => event.getMetadataValue('auth') !== undefined)
// @ts-expect-error the agnostic event has no `getUser`: name the event that has
export const notSaid = definePolicy(() => (event) => event.getUser() !== undefined)
// @ts-expect-error and the event is an event
export const notAnEvent = definePolicy<string>(() => (event) => event.length > 0)

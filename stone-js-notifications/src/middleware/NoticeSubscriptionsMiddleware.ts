import { NoticeDeclaration, NotificationsConfig } from '../declarations'
import { NotificationConfigurationError } from '../errors/NotificationError'
import { BlueprintContext, ClassType, IBlueprint, NextMiddleware, type MetaMiddleware } from '@stone-js/core'

/** The shape a resolved notifier answers, duck-typed so this file imports no service. */
interface NotifierLike {
  deliverNotice: (name: string, event: unknown) => Promise<unknown>
}

/**
 * Build-phase middleware: subscribes every notice that named a domain event.
 *
 * **This is what makes calling the notifier optional.** A notice declaring `on` becomes a handler of
 * the light key router, the same one `@stone-js/event-bus` routes incoming domain events through. So
 * a module emits what happened, and the notice says who learns about it: the emitting module imports
 * nothing, and is never reopened when a channel is added.
 *
 * A middleware rather than a static entry, because the notices are only known once everything has
 * been collected: `@Notice` contributes them, and so does configuration, and both are read here.
 *
 * The entry is a plain object of the shape the key router already accepts, so nothing here depends
 * on `@stone-js/router`. It is a key route (`stone.keyRouting.definitions`) whose handler is a class
 * the router resolves from the container, so that class is a service, declared on `stone.services`
 * with a prefixed alias, like any class this module asks the container to build. The router builds
 * its handlers when its provider registers, and `notifier` is a service too, so it is bound by then
 * whichever provider is listed first.
 *
 * **An event reaches one notice.** The key router keeps one handler per key and the last one
 * registered replaces the others, so two notices naming the same event used to boot and let only the
 * second one run, without a word. That is a mistake in the configuration, and it is refused here,
 * at startup, with the event and both notices named. Telling several people, or through several
 * channels, is one notice: `recipients(event)` can answer several people, and `notify` a body per
 * channel.
 *
 * @param context - The blueprint context.
 * @param next - The next blueprint middleware.
 * @returns The blueprint.
 * @throws {NotificationConfigurationError} When two different notices name the same event.
 */
export const NoticeSubscriptionsMiddleware = async (
  context: BlueprintContext<IBlueprint>,
  next: NextMiddleware<BlueprintContext<IBlueprint>, IBlueprint>
): Promise<IBlueprint> => {
  const blueprint = await next(context)
  const options = blueprint.get<NotificationsConfig>('stone.notifications', {})
  const subscribed = (options.notices ?? []).filter((notice) => typeof notice.on === 'string')

  if (subscribed.length === 0) { return blueprint }

  refuseSharedEvents(subscribed)

  // One subscription per notice. The same notice declared twice is one notice (`refuseSharedEvents`
  // lets it through), so it is subscribed once: a second class under the same alias would be a second
  // service claiming the first one's name, and the container refuses that.
  const subscriptions = subscribed
    .filter((notice, index) => subscribed.findIndex((other) => isSameNotice(other, notice)) === index)
    .map((notice) => ({ notice, module: subscriptionTo(notice) }))

  blueprint.add('stone.services', subscriptions.map(({ notice, module }) => ({
    module,
    isClass: true,
    alias: [`noticeSubscription:${notice.name}`]
  })))

  blueprint.add('stone.keyRouting.definitions', subscriptions.map(({ notice, module }) => ({
    key: notice.on,
    module,
    isClass: true,
    action: 'handle'
  })))

  return blueprint
}

/**
 * Whether two declarations are one notice: the same name, carried by the same module.
 *
 * @param first - A declaration.
 * @param second - Another declaration.
 * @returns `true` when both declare the same notice.
 */
function isSameNotice (first: NoticeDeclaration, second: NoticeDeclaration): boolean {
  return first.name === second.name && first.module === second.module
}

/**
 * Refuse an event that two different notices name.
 *
 * The same notice declared twice, for instance by its decorator and again by configuration, is one
 * notice and is let through: what is refused is two notices competing for one key.
 *
 * @param notices - The notices that named an event.
 * @throws {NotificationConfigurationError} Naming the event and every notice that claims it.
 */
function refuseSharedEvents (notices: NoticeDeclaration[]): void {
  const byEvent = new Map<string, NoticeDeclaration[]>()

  for (const notice of notices) {
    const claiming = byEvent.get(notice.on as string) ?? []
    const known = claiming.some((other) => isSameNotice(other, notice))

    byEvent.set(notice.on as string, known ? claiming : [...claiming, notice])
  }

  for (const [event, claiming] of byEvent) {
    if (claiming.length < 2) { continue }

    throw new NotificationConfigurationError(
      `${claiming.length} notices react to the event '${event}': ${claiming.map(describe).join(', ')}. ` +
      'An event reaches one notice: the key router keeps one handler per key, so the last one registered ' +
      'would replace the others and the others would never run. To tell several people, or to use ' +
      'several channels, say it in one notice: `recipients(event)` can answer several people and ' +
      '`notify(event, { recipient })` a body per channel. Otherwise give each notice its own event.'
    )
  }
}

/**
 * How a notice is named in an error: by its name, and by its class when it has one.
 *
 * @param notice - What was declared.
 * @returns A short description.
 */
function describe (notice: NoticeDeclaration): string {
  const module = notice.module
  const className = typeof module === 'function' && module.name.length > 0 ? ` (${module.name})` : ''

  return `'${notice.name}'${className}`
}

/**
 * The class that carries one notice's event to the notifier.
 *
 * One class per notice, because the key router hands a handler the event and not the key it was
 * routed by, so the notice's name can only live in the handler. It holds nothing else, and nothing
 * between events: the notifier is the one the container built for the event that arrives.
 *
 * @param notice - What was declared.
 * @returns The subscription's class.
 */
function subscriptionTo (notice: NoticeDeclaration): ClassType {
  const Subscription = class {
    private readonly notifier: NotifierLike

    constructor ({ notifier }: { notifier: NotifierLike }) {
      this.notifier = notifier
    }

    async handle (event: unknown): Promise<unknown> {
      return await this.notifier.deliverNotice(notice.name, event)
    }
  }

  // Named after the notice, so a route listing or an error message says which notice it is.
  Object.defineProperty(Subscription, 'name', { value: `NoticeSubscription(${notice.name})` })

  return Subscription
}

/**
 * Meta blueprint middleware for the notice subscriptions.
 */
export const MetaNoticeSubscriptionsMiddleware: MetaMiddleware<BlueprintContext<IBlueprint>, IBlueprint> = {
  module: NoticeSubscriptionsMiddleware,
  priority: 5
}

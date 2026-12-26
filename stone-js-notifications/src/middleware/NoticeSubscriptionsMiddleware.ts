import { NoticeDeclaration, NotificationsConfig } from '../declarations'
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
 * @param context - The blueprint context.
 * @param next - The next blueprint middleware.
 * @returns The blueprint.
 */
export const NoticeSubscriptionsMiddleware = async (
  context: BlueprintContext<IBlueprint>,
  next: NextMiddleware<BlueprintContext<IBlueprint>, IBlueprint>
): Promise<IBlueprint> => {
  const blueprint = await next(context)
  const options = blueprint.get<NotificationsConfig>('stone.notifications', {})
  const subscribed = (options.notices ?? []).filter((notice) => typeof notice.on === 'string')

  if (subscribed.length === 0) { return blueprint }

  const subscriptions = subscribed.map((notice) => ({ notice, module: subscriptionTo(notice) }))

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

import {
  isEmpty,
  isNotEmpty,
  isFunctionModule,
  isMetaFactoryModule,
  isMetaFunctionModule
} from '../utils'
import {
  ClassType,
  IBlueprint,
  ServiceOptions,
  ListenerOptions,
  BlueprintContext,
  MixedEventHandler,
  MiddlewareOptions,
  ErrorHandlerOptions,
  AdapterMiddlewareOptions,
  AdapterErrorHandlerOptions
} from '../declarations'
import {
  getMetadata,
  hasMetadata
} from '../decorators/Metadata'
import {
  SERVICE_KEY,
  LISTENER_KEY,
  PROVIDER_KEY,
  STONE_APP_KEY,
  MIDDLEWARE_KEY,
  SUBSCRIBER_KEY,
  ERROR_HANDLER_KEY,
  ADAPTER_MIDDLEWARE_KEY,
  ADAPTER_ERROR_HANDLER_KEY
} from '../decorators/constants'
import { Logger } from '../logger/Logger'
import { SetupError } from '../errors/SetupError'
import { AdapterConfig } from '../options/AdapterConfig'
import { isMatchedAdapter } from '../blueprint/AdapterUtils'
import { MetaPipe, NextPipe, PipeClass } from '@stone-js/pipeline'

/**
 * Middleware to set the main event handler in the blueprint.
 *
 * This middleware identifies the module marked as the main application and sets it in the
 * blueprint as the main event handler. If no entry point is found, an error is thrown.
 *
 * Note: This middleware is executed in a way to set a default event handler
 * if none is provided by third-party modules.
 *
 * @param context - The configuration context containing modules and blueprint.
 * @param next - The next function in the pipeline.
 * @returns The updated blueprint.
 *
 * @example
 * ```typescript
 * MainEventHandlerMiddleware({ modules, blueprint }, next);
 * ```
 */
export const MainEventHandlerMiddleware = async (
  context: BlueprintContext<IBlueprint, ClassType>,
  next: NextPipe<BlueprintContext<IBlueprint, ClassType>, IBlueprint>
): Promise<IBlueprint> => {
  const blueprint = await next(context)
  const module = context.modules.find(module => hasMetadata(module, STONE_APP_KEY))

  if (isNotEmpty<ClassType>(module) && isNotEmpty(module.prototype?.handle)) {
    blueprint.setIf('stone.kernel.eventHandler', { ...getMetadata(module, STONE_APP_KEY, {}), module })
  }

  const eventHandler = blueprint.get<MixedEventHandler>('stone.kernel.eventHandler')

  if (
    isEmpty(eventHandler) ||
    (!isFunctionModule(eventHandler) &&
    !isMetaFunctionModule(eventHandler) &&
    !isMetaFactoryModule(eventHandler) &&
    isEmpty((eventHandler as { module?: ClassType }).module?.prototype?.handle))
  ) {
    throw new SetupError(
      'No main event handler found. Every Stone.js app must define one main event handler: ' +
      'a class with a `handle` method declared under `@StoneApp()`, or a handler set on `stone.kernel.eventHandler`.',
      { code: 'STONE_NO_EVENT_HANDLER', metadata: { docs: '/docs/essentials/event-handlers', where: 'stone.kernel.eventHandler' } }
    )
  }

  return blueprint
}

/**
 * What an adapter is called in a log line: its alias, else its platform.
 *
 * @param adapter - The adapter configuration.
 * @returns The name, or `unnamed` when it carries neither.
 */
const adapterName = (adapter: AdapterConfig): string => adapter.alias ?? adapter.platform ?? 'unnamed'

/**
 * Pick the adapter among the registered ones, and say why.
 *
 * The order is the rule: the only adapter there is, then one marked `current`, then the alias that was
 * requested, then the platform that was requested, and last the one marked `default`. An explicit
 * `default: true` is therefore kept in every runtime: it gives way to a request that names another
 * adapter, never to the place the code happens to run in.
 *
 * @param adapters - The registered adapters.
 * @param requested - What the blueprint already says about the adapter to use (`stone.adapter`).
 * @returns The adapter (an empty configuration when none qualifies) and the reason, empty when there was no choice to explain.
 */
const selectAdapter = (adapters: AdapterConfig[], requested?: AdapterConfig): { adapter: AdapterConfig, reason: string } => {
  const alias = requested?.alias
  const platform = requested?.platform
  const byCurrent = adapters.find(v => v.current === true)
  const byAlias = adapters.find(v => isNotEmpty(alias) && v.alias === alias)
  const byPlatform = adapters.find(v => isNotEmpty(platform) && v.platform === platform)
  const byDefault = adapters.find(v => v.default === true)

  // Nothing to explain: there was no choice to make, so there is no line.
  if (adapters.length === 1) return { adapter: adapters[0], reason: '' }
  if (byCurrent !== undefined) return { adapter: byCurrent, reason: 'it is marked `current: true`' }
  if (byAlias !== undefined) return { adapter: byAlias, reason: 'its alias matches the requested one' }
  if (byPlatform !== undefined) return { adapter: byPlatform, reason: 'its platform matches the requested one' }
  if (byDefault === undefined) return { adapter: {} as unknown as AdapterConfig, reason: '' }

  // What was asked for and found nothing: the alias when there is one, otherwise the platform.
  let unmatched: string | undefined

  if (isNotEmpty<string>(alias)) {
    unmatched = `the requested alias "${alias}"`
  } else if (isNotEmpty<string>(platform)) {
    unmatched = `the requested platform "${platform}"`
  }

  return {
    adapter: byDefault,
    reason: unmatched === undefined
      ? 'it is marked `default: true` and no adapter was requested'
      : `it is marked \`default: true\` and ${unmatched} matches no adapter`
  }
}

/**
 * Middleware to set the current adapter configuration in the blueprint.
 *
 * This middleware checks if there is only one adapter in the list, if yes return it,
 * otherwise it looks for the preferred adapter, followed by the adapter with the matching alias,
 * and finally the default adapter. The selected adapter is then set in the blueprint, and, when there
 * was a choice to make (more than one adapter registered), one line at the `info` level says which it
 * is and why.
 *
 * The line goes to the logger the run started with, which `StoneFactory` initialises before the build.
 * A logger that a blueprint middleware contributes is installed after the build, so it does not see this
 * line, and a blueprint built without the factory has no logger at all: the line is then skipped, because
 * a line of diagnosis never stops a boot.
 *
 * @param context - The configuration context containing the modules and blueprint.
 * @param next - The next function in the pipeline to continue processing.
 * @returns The updated blueprint or a promise resolving to the updated blueprint.
 *
 * @example
 * ```typescript
 * await SetCurrentAdapterMiddleware({ modules, blueprint }, next);
 * ```
 */
export const SetCurrentAdapterMiddleware = async (
  context: BlueprintContext<IBlueprint, ClassType>,
  next: NextPipe<BlueprintContext<IBlueprint, ClassType>, IBlueprint>
): Promise<IBlueprint> => {
  const { adapter, reason } = selectAdapter(
    context.blueprint.get<AdapterConfig[]>('stone.adapters', []),
    context.blueprint.get<AdapterConfig>('stone.adapter')
  )

  context.blueprint.set('stone.adapter', adapter)

  if (reason !== '') {
    try {
      Logger.info(`Adapter selected: ${adapterName(adapter)}, ${reason}.`)
    } catch {
      // A line of diagnosis never stops a boot: a blueprint built without `StoneFactory` has no logger yet.
    }
  }

  return await next(context)
}

/**
 * Middleware to add service providers to the blueprint.
 *
 * This middleware identifies modules marked as service providers and adds them to the blueprint's
 * list of providers.
 *
 * @param context - The configuration context containing modules and blueprint.
 * @param next - The next function in the pipeline.
 * @returns The updated blueprint.
 *
 * @example
 * ```typescript
 * ProviderMiddleware({ modules, blueprint }, next);
 * ```
 */
export const ProviderMiddleware = async (
  context: BlueprintContext<IBlueprint, ClassType>,
  next: NextPipe<BlueprintContext<IBlueprint, ClassType>, IBlueprint>
): Promise<IBlueprint> => {
  const providers = context.modules
    .filter(module => hasMetadata(module, PROVIDER_KEY))
    .map(module => ({ ...getMetadata(module, PROVIDER_KEY, {}), module }))

  context.blueprint.add('stone.providers', providers)

  return await next(context)
}

/**
 * The names of the errors a declared error handler stands for.
 *
 * A handler that names no error stood for none, and was registered under the key `undefined`: the
 * application started and the errors it was written for went to the default handler. It is refused
 * instead, with the class named, so the mistake is found at startup.
 *
 * @param decorator - The decorator the handler was declared with, for the message.
 * @param module - The class that was decorated.
 * @param options - What the decorator carried.
 * @returns The names of the errors, at least one.
 * @throws {SetupError} When no error is named, or a name is not a non-empty string.
 */
const errorNamesOf = (decorator: string, module: ClassType, options?: { error?: unknown }): string[] => {
  const names = [options?.error].flat()

  if (names.length === 0 || names.some((name) => typeof name !== 'string' || name.length === 0)) {
    throw new SetupError(
      `@${decorator} on ${module.name !== '' ? module.name : 'an anonymous class'} names no error to handle. ` +
      `Say which one: @${decorator}({ error: 'MyError' }), a list of names, or 'default' for the handler of every other error.`
    )
  }

  return names as string[]
}

/**
 * Middleware to add error handlers to the blueprint.
 *
 * This middleware identifies modules marked as error handlers and adds them to the blueprint's list
 * of kernel.errorhandlers.
 *
 * Note: User defined error handlers take precedence over built-in and third-party error handlers.
 * So the users can override the default error handlers.
 *
 * @param context - The configuration context containing modules and blueprint.
 * @param next - The next function in the pipeline.
 * @returns The updated blueprint.
 *
 * @example
 * ```typescript
 * ErrorHandlerMiddleware({ modules, blueprint }, next);
 * ```
 */
export const ErrorHandlerMiddleware = async (
  context: BlueprintContext<IBlueprint, ClassType>,
  next: NextPipe<BlueprintContext<IBlueprint, ClassType>, IBlueprint>
): Promise<IBlueprint> => {
  const blueprint = await next(context)
  context.modules
    .filter(module => hasMetadata(module, ERROR_HANDLER_KEY))
    .forEach(module => {
      const options: ErrorHandlerOptions = getMetadata(module, ERROR_HANDLER_KEY, { error: 'default' })
      errorNamesOf('ErrorHandler', module, options)
        .forEach(error => blueprint.set(`stone.kernel.errorHandlers.${error}`, { ...options, error, module }))
    })

  return blueprint
}

/**
 * Middleware to add adapter error handlers to the blueprint.
 *
 * This middleware identifies modules marked as adapter error handlers and adds them to the blueprint's list
 * of adapter.errorhandlers.
 *
 * Note: User defined error handlers take precedence over built-in and third-party error handlers.
 * So the users can override the default error handlers.
 *
 * @param context - The configuration context containing modules and blueprint.
 * @param next - The next function in the pipeline.
 * @returns The updated blueprint.
 *
 * @example
 * ```typescript
 * AdapterErrorHandlerMiddleware({ modules, blueprint }, next);
 * ```
 */
export const AdapterErrorHandlerMiddleware = async (
  context: BlueprintContext<IBlueprint, ClassType>,
  next: NextPipe<BlueprintContext<IBlueprint, ClassType>, IBlueprint>
): Promise<IBlueprint> => {
  const blueprint = await next(context)
  context.modules
    .filter(module => hasMetadata(module, ADAPTER_ERROR_HANDLER_KEY))
    .forEach(module => {
      const options: AdapterErrorHandlerOptions = getMetadata(module, ADAPTER_ERROR_HANDLER_KEY, { error: 'default' })
      const errors = errorNamesOf('AdapterErrorHandler', module, options)
      if (isMatchedAdapter(blueprint, options.platform, options.adapterAlias)) {
        errors.forEach(error => blueprint.set(`stone.adapter.errorHandlers.${error}`, { ...options, error, module }))
      }
    })

  return blueprint
}

/**
 * Middleware to add services to the blueprint.
 *
 * This middleware identifies modules marked as services and adds them to the blueprint's list
 * of services.
 *
 * @param context - The configuration context containing modules and blueprint.
 * @param next - The next function in the pipeline.
 * @returns The updated blueprint.
 *
 * @example
 * ```typescript
 * ServiceMiddleware({ modules, blueprint }, next);
 * ```
 */
export const ServiceMiddleware = async (
  context: BlueprintContext<IBlueprint, ClassType>,
  next: NextPipe<BlueprintContext<IBlueprint, ClassType>, IBlueprint>
): Promise<IBlueprint> => {
  context.modules
    .filter(module => hasMetadata(module, SERVICE_KEY))
    .forEach(module => {
      const options: ServiceOptions = getMetadata(module, SERVICE_KEY, { alias: '' })
      context.blueprint.add('stone.services', [{ ...options, module }])
    })

  return await next(context)
}

/**
 * Middleware to add listeners to the blueprint.
 *
 * This middleware processes modules marked as listeners and associates them with the relevant
 * events within the blueprint. Throws an error if no event name is provided for a listener.
 *
 * @param context - The configuration context containing modules and blueprint.
 * @param next - The next function in the pipeline.
 * @returns The updated blueprint.
 *
 * @example
 * ```typescript
 * ListenerMiddleware({ modules, blueprint }, next);
 * ```
 */
export const ListenerMiddleware = async (
  context: BlueprintContext<IBlueprint, ClassType>,
  next: NextPipe<BlueprintContext<IBlueprint, ClassType>, IBlueprint>
): Promise<IBlueprint> => {
  context.modules
    .filter(module => hasMetadata(module, LISTENER_KEY))
    .forEach(module => {
      const options: ListenerOptions = getMetadata(module, LISTENER_KEY, { event: '' })
      if (options.event === undefined || options.event.length === 0) { throw new SetupError(`No event name provided for this listener ${String(typeof module)}`) }
      context.blueprint.add('stone.listeners', [{ ...options, module }])
    })

  return await next(context)
}

/**
 * Middleware to add subscribers to the blueprint.
 *
 * This middleware identifies modules marked as subscribers and adds them to the blueprint's
 * list of subscribers.
 *
 * @param context - The configuration context containing modules and blueprint.
 * @param next - The next function in the pipeline.
 * @returns The updated blueprint.
 *
 * @example
 * ```typescript
 * SubscriberMiddleware({ modules, blueprint }, next);
 * ```
 */
export const SubscriberMiddleware = async (
  context: BlueprintContext<IBlueprint, ClassType>,
  next: NextPipe<BlueprintContext<IBlueprint, ClassType>, IBlueprint>
): Promise<IBlueprint> => {
  const subscribers = context.modules
    .filter(module => hasMetadata(module, SUBSCRIBER_KEY))
    .map(module => ({ ...getMetadata(module, SUBSCRIBER_KEY, {}), module }))

  context.blueprint.add('stone.subscribers', subscribers)

  return await next(context)
}

/**
 * Middleware to add adapter-specific middleware to the blueprint.
 *
 * This middleware processes modules marked as adapter middleware and associates them with the
 * appropriate adapter configuration in the blueprint.
 *
 * @param context - The configuration context containing modules and blueprint.
 * @param next - The next function in the pipeline.
 * @returns The updated blueprint.
 *
 * @example
 * ```typescript
 * AdapterMiddlewareMiddleware({ modules, blueprint }, next);
 * ```
 */
export const AdapterMiddlewareMiddleware = async (
  context: BlueprintContext<IBlueprint, PipeClass>,
  next: NextPipe<BlueprintContext<IBlueprint, PipeClass>, IBlueprint>
): Promise<IBlueprint> => {
  const blueprint = await next(context)

  context.modules
    .filter(module => hasMetadata(module, ADAPTER_MIDDLEWARE_KEY))
    .forEach(module => {
      const options: AdapterMiddlewareOptions = getMetadata(module, ADAPTER_MIDDLEWARE_KEY, {})
      const matchesAdapter =
        (isEmpty(options?.adapterAlias) && isEmpty(options?.platform)) ||
        (isNotEmpty<string>(options?.platform) && blueprint.is('stone.adapter.platform', options.platform)) ||
        (isNotEmpty<string>(options?.adapterAlias) && blueprint.is('stone.adapter.alias', options.adapterAlias))

      if (matchesAdapter) {
        blueprint.add('stone.adapter.middleware', [{
          ...options,
          module,
          isClass: true
        }])
      }
    })

  return blueprint
}

/**
 * Where a declared middleware belongs.
 *
 * Layers, because there are several pipelines: the application's own middleware and the kernel's, which
 * the core knows, and the ones the modules add. The router has one, the only one that runs with a route
 * matched and can therefore read what a route declares. A layer other than the two of the core keeps its
 * middleware in its own namespace, `stone.<layer>.middleware`, so the core never names a module: the
 * module declares the layer by merging into {@link MiddlewareLayers}. `global: true` keeps meaning the
 * kernel, and `layer` wins when both are given, since naming the layer is the more precise statement.
 *
 * A middleware needing the matched route previously had nowhere to be declared from: both branches
 * led to the kernel, where nothing has been matched yet. Writing a key another module reads is how a
 * blueprint works, and how `@AdapterMiddleware` has always reached `stone.adapter.middleware`: an
 * unread key costs nothing when that module is absent.
 *
 * @param options - What the decorator declared.
 * @returns The blueprint key to add it to.
 */
export function middlewareLayerOf (options: MiddlewareOptions): string {
  if (options.layer === 'app') { return 'stone.middleware' }

  if (options.layer !== undefined) { return `stone.${options.layer}.middleware` }

  return options.global === true ? 'stone.kernel.middleware' : 'stone.middleware'
}

/**
 * Middleware to add global and specific middleware to the kernel blueprint.
 *
 * This middleware processes modules marked as general middleware and associates them with the
 * kernel's configuration in the blueprint.
 *
 * @param context - The configuration context containing modules and blueprint.
 * @param next - The next function in the pipeline.
 * @returns The updated blueprint.
 *
 * @example
 * ```typescript
 * MiddlewareMiddleware({ modules, blueprint }, next);
 * ```
 */
export const MiddlewareMiddleware = async (
  context: BlueprintContext<IBlueprint, PipeClass>,
  next: NextPipe<BlueprintContext<IBlueprint, PipeClass>, IBlueprint>
): Promise<IBlueprint> => {
  context.modules
    .filter(module => hasMetadata(module, MIDDLEWARE_KEY))
    .forEach(module => {
      const options: MiddlewareOptions = getMetadata(module, MIDDLEWARE_KEY, {})
      const middleware: MetaPipe = { ...options, module }
      context.blueprint.add(middlewareLayerOf(options), [middleware])
    })

  return await next(context)
}

/**
 * Array representing the core configuration middleware for the application.
 *
 * This array contains the list of core middleware functions that are used to process the application
 * configuration in a specific order. Each middleware is associated with a priority that determines
 * the sequence in which it is executed. Middleware functions are used to build the application's blueprint,
 * set up the adapter, register providers, and handle other essential configuration steps.
 *
 * @type {MetaPipe[]}
 * @example
 * ```typescript
 * import { coreBlueprintMiddleware } from './BlueprintMiddleware';
 *
 * // The middleware will be used to configure the application's settings before it starts.
 * ```
 */
export const metaCoreBlueprintMiddleware: Array<MetaPipe<BlueprintContext<IBlueprint, ClassType | PipeClass>, IBlueprint>> = [
  { module: MainEventHandlerMiddleware, priority: 0 },
  { module: SetCurrentAdapterMiddleware, priority: 0.1 },
  { module: ProviderMiddleware, priority: 0.6 },
  { module: ServiceMiddleware, priority: 0.7 },
  { module: ListenerMiddleware, priority: 0.7 },
  { module: SubscriberMiddleware, priority: 0.7 },
  { module: ErrorHandlerMiddleware, priority: 0.7 },
  { module: AdapterErrorHandlerMiddleware, priority: 0.7 },
  { module: AdapterMiddlewareMiddleware, priority: 3 },
  { module: MiddlewareMiddleware, priority: 3 }
]

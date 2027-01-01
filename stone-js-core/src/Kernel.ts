import {
  isEmpty,
  isNotEmpty,
  isFunctionModule,
  isMetaClassModule,
  isMetaFactoryModule,
  isMetaFunctionModule
} from './utils'
import {
  MetaPipe,
  Pipeline,
  MixedPipe,
  isClassPipe,
  isAliasPipe,
  PipeInstance,
  isConstructor,
  isFactoryPipe,
  PipelineOptions
} from '@stone-js/pipeline'
import {
  IBlueprint,
  IErrorHandler,
  IEventHandler,
  KernelHookType,
  IConfiguration,
  KernelHookName,
  IServiceProvider,
  ResponseResolver,
  MetaErrorHandler,
  MixedEventHandler,
  EventHandlerClass,
  ConfigurationClass,
  IErrorHandlerClass,
  MixedConfiguration,
  FactoryEventHandler,
  FactoryErrorHandler,
  MixedServiceProvider,
  IServiceProviderClass,
  FunctionalEventHandler,
  FunctionalErrorHandler,
  FactoryServiceProvider,
  ResponseResolverOptions,
  FunctionalConfiguration,
  ILifecycleAdapterEventHandler
} from './declarations'
import { Logger } from './logger/Logger'
import { Config } from '@stone-js/config'
import { EventEmitter } from './events/EventEmitter'
import { IncomingEvent } from './events/IncomingEvent'
import { Container } from '@stone-js/service-container'
import { OutgoingResponse } from './events/OutgoingResponse'
import { InitializationError } from './errors/InitializationError'

/**
 * KernelOptions.
 */
export interface KernelOptions {
  container: Container
  blueprint: IBlueprint
  eventEmitter: EventEmitter
}

/**
 * What one event has been through already, kept for that event only.
 *
 * An event reaches the end of the pipeline having been answered once at the handler, so the kernel
 * must know which responses it already resolved and which errors it already gave to the error
 * handlers: it announces each of them once.
 */
interface EventScope {
  /** The errors already routed to the error handlers during this event (anything can be thrown). */
  routedErrors: Set<unknown>
  /** The responses the platform's resolver already produced during this event. */
  resolvedResponses: WeakSet<object>
}

/**
 * Class representing a Kernel.
 *
 * The Kernel class is responsible for managing the main lifecycle of the application, including middleware
 * registration and provider management. It manages the initialization, registration, and booting of the
 * components required for a fully functional application.
 *
 * @author Mr. Stone <evensstone@gmail.com>
 */
export class Kernel<
  IncomingEventType extends IncomingEvent,
  OutgoingResponseType extends OutgoingResponse
> implements ILifecycleAdapterEventHandler<IncomingEventType, OutgoingResponseType> {
  private readonly container: Container
  private readonly eventEmitter: EventEmitter
  private readonly processBlueprint: IBlueprint
  private readonly providers: Set<IServiceProvider>
  private readonly registeredProviders: Set<IServiceProvider>
  private readonly bootedProviders: Map<IServiceProvider, Promise<void>>
  private readonly hooks: KernelHookType<IncomingEventType, OutgoingResponseType>
  private readonly middleware: Array<MixedPipe<IncomingEventType, OutgoingResponseType>>
  private readonly resolvedErrorHandlers: Record<string, IErrorHandler<IncomingEventType, OutgoingResponseType>>

  private blueprint: IBlueprint
  private resolvedEventHandler?: IEventHandler<IncomingEventType, OutgoingResponseType>

  /**
   * Create a Kernel.
   *
   * @param options - Kernel configuration options.
   * @returns A new Kernel instance.
   */
  public static create<
    IncomingEventType extends IncomingEvent,
    OutgoingResponseType extends OutgoingResponse
  >(options: KernelOptions): Kernel<IncomingEventType, OutgoingResponseType> {
    return new this(options)
  }

  /**
   * Create a Kernel.
   *
   * @param options - Kernel configuration options.
   */
  private constructor ({ blueprint, container, eventEmitter }: KernelOptions) {
    this.validateOptions({ blueprint, container, eventEmitter })

    this.providers = new Set()
    this.blueprint = blueprint
    this.processBlueprint = blueprint
    this.container = container
    this.resolvedErrorHandlers = {}
    this.eventEmitter = eventEmitter
    this.registeredProviders = new Set()
    this.bootedProviders = new Map()
    this.hooks = blueprint.get('stone.lifecycleHooks', {})
    this.middleware = blueprint.get('stone.kernel.skipMiddleware', false) ? [] : blueprint.get('stone.kernel.middleware', [])
  }

  /**
   * Populate the context with the given bindings.
   * The context here is the service container.
   * Invoke subsequent hooks.
   * Note: Execution order is important here, never change it.
   */
  public async onInit (): Promise<void> {
    this.isolateLiveConfigurations()
    this.registerBaseBindings()

    await this.runLiveConfigurations()
    await this.resolveProviders()
    await this.registerProviders()
    await this.executeHooks('onInit')
  }

  /**
   * Boot the providers.
   * Invoke subsequent hooks.
   * Note: Execution order is important here, never change it.
   */
  public async onHandlingEvent (): Promise<void> {
    await this.bootProviders()
    await this.executeHooks('onHandlingEvent')
  }

  /**
   * Handle Stone IncomingEvent.
   *
   * @param event - The Stone incoming event to handle.
   * @returns The Stone outgoing response.
   */
  public async handle (event: IncomingEventType): Promise<OutgoingResponseType> {
    return await this.sendEventThroughDestination(event)
  }

  /**
   * Invoke subsequent hooks after handling the event.
   */
  public async onEventHandled (): Promise<void> {
    await this.executeHooks('onEventHandled')
  }

  /**
   * Invoke subsequent hooks on termination.
   */
  public async onTerminate (): Promise<void> {
    await this.executeHooks('onTerminate')
  }

  /**
   * Send event to the destination.
   *
   * @param event - The incoming event.
   * @returns The prepared response.
   * @throws InitializationError if no IncomingEvent is provided.
   */
  private async sendEventThroughDestination (event: IncomingEventType): Promise<OutgoingResponseType> {
    if (isEmpty(event)) { throw new InitializationError('No IncomingEvent provided.') }
    if (isFunctionModule(event.clone)) { this.container.instance('originalEvent', event.clone()) }

    this.container.instance('event', event)

    await this.executeHooks('onEvent')

    const scope: EventScope = { routedErrors: new Set(), resolvedResponses: new WeakSet() }

    try {
      const response = await Pipeline
        .create(this.makePipelineOptions())
        .send(event)
        .through(...this.middleware)
        .then(async (ev) => await this.handleEvent(ev, scope))
      // We also need to prepare the response here
      // because the middleware might return a non-prepared response instance.
      return await this.prepareResponse(event, response, scope)
    } catch (error: any) {
      return await this.handleError(error, event, scope)
    }
  }

  /**
   * Handle the event.
   *
   * @param event - The incoming event.
   * @param scope - What this event has been through already.
   * @returns The outgoing response.
   */
  private async handleEvent (event: IncomingEventType, scope: EventScope): Promise<OutgoingResponseType> {
    await this.executeHooks('onExecutingEventHandler')

    try {
      const response = await this.resolveEventHandler().handle(event)
      // We need to prepare the response here
      // because the response middleware might need a prepared response.
      return await this.prepareResponse(event, response, scope)
    } catch (error: any) {
      return await this.handleError(error, event, scope)
    }
  }

  /**
   * Handle error.
   *
   * An error is given to the error handlers once. It is caught where it was thrown, and again where
   * the pipeline catches what the first catch could not answer (no handler for it, or a handler that
   * threw it back): the second time it is not announced again, it goes on to the adapter as it is.
   *
   * @param error - The error to handle.
   * @param event - The incoming event.
   * @param scope - What this event has been through already.
   * @returns The outgoing response.
   */
  private async handleError (error: Error, event: IncomingEventType, scope: EventScope): Promise<OutgoingResponseType> {
    if (scope.routedErrors.has(error)) { throw error }
    scope.routedErrors.add(error)

    this.container.instance('error', error)

    await this.executeHooks('onExecutingErrorHandler')

    const response = await this.resolveErrorHandler(error).handle(error, event)

    return await this.prepareResponse(event, response, scope)
  }

  /**
   * Prepare response before sending
   *
   * @param event - The Kernel event.
   * @param response - The response to prepare.
   * @param scope - What this event has been through already.
   * @returns The prepared response.
   */
  private async prepareResponse (event: IncomingEventType, response: unknown, scope: EventScope): Promise<OutgoingResponseType> {
    const validatedResponse = await this.validateAndResolveResponse(response, scope)

    if (validatedResponse.isPrepared) { return validatedResponse }

    this.container.instance('response', validatedResponse)

    await this.executeHooks('onPreparingResponse')

    const preparedResponse = await validatedResponse.prepare(event, this.container)

    await this.executeHooks('onResponsePrepared')

    this.container.instance('response', preparedResponse)
    scope.resolvedResponses.add(preparedResponse)

    return preparedResponse
  }

  /**
   * Creates pipeline options for the Kernel.
   *
   * @returns The pipeline options for configuring middleware.
   */
  private makePipelineOptions (): PipelineOptions<IncomingEventType, OutgoingResponseType> {
    return {
      hooks: {
        onPipeProcessed: this.hooks.onKernelMiddlewareProcessed ?? [],
        onProcessingPipe: this.hooks.onProcessingKernelMiddleware ?? []
      },
      resolver: (metaPipe: MetaPipe<IncomingEventType, OutgoingResponseType>) => {
        if (isClassPipe(metaPipe) || isAliasPipe(metaPipe)) {
          return this.container.resolve<PipeInstance<IncomingEventType, OutgoingResponseType>>(metaPipe.module, true)
        } else if (isFactoryPipe(metaPipe)) {
          return metaPipe.module(this.container)
        }
      }
    }
  }

  /**
   * Registers the base bindings into the container.
   *
   * @private
   * @returns The Kernel instance.
   */
  private registerBaseBindings (): this {
    this.container
      .instance(Config, this.blueprint)
      .instance(Container, this.container)
      .instance(Logger, Logger.getInstance())
      .instance(EventEmitter, this.eventEmitter)
      .alias(Config, 'config')
      .alias(Logger, 'logger')
      .alias(Config, 'blueprint')
      .alias(Container, 'container')
      .alias(EventEmitter, 'events')
      .alias(EventEmitter, 'eventEmitter')

    return this
  }

  /**
   * Resolves the app event handler from the container.
   *
   * @returns The resolved event handler or undefined if not found.
   * @throws InitializationError if no event handler is found.
   */
  private resolveEventHandler (): IEventHandler<IncomingEventType, OutgoingResponseType> {
    if (isEmpty(this.resolvedEventHandler)) {
      const mixedEventHandler = this.blueprint.get<MixedEventHandler<IncomingEventType, OutgoingResponseType>>(
        'stone.kernel.eventHandler'
      )

      if (isMetaClassModule<EventHandlerClass<IncomingEventType, OutgoingResponseType>>(mixedEventHandler)) {
        this.resolvedEventHandler = this.container.resolve(mixedEventHandler.module, true)
      } else if (isMetaFactoryModule<FactoryEventHandler<IncomingEventType, OutgoingResponseType>>(mixedEventHandler)) {
        this.resolvedEventHandler = { handle: mixedEventHandler.module(this.container) }
      } else if (isMetaFunctionModule<FunctionalEventHandler<IncomingEventType, OutgoingResponseType>>(mixedEventHandler)) {
        this.resolvedEventHandler = { handle: mixedEventHandler.module }
      } else if (isFunctionModule<FunctionalEventHandler<IncomingEventType, OutgoingResponseType>>(mixedEventHandler)) {
        this.resolvedEventHandler = { handle: mixedEventHandler }
      } else {
        throw new InitializationError('No event handler has been provided.')
      }
    }

    return this.resolvedEventHandler
  }

  /**
   * Get the error handler for the given error.
   *
   * @param error - The error to get the handler for.
   * @returns The error handler.
   * @throws Error if no error handler is found.
   */
  private resolveErrorHandler (error: Error): IErrorHandler<IncomingEventType, OutgoingResponseType> {
    if (isEmpty(this.resolvedErrorHandlers[error.name])) {
      const metaErrorHandler = this.resolveErrorHandlerMeta(error)

      if (isMetaClassModule<IErrorHandlerClass>(metaErrorHandler)) {
        this.resolvedErrorHandlers[error.name] = this.container.resolve<
        IErrorHandler<IncomingEventType, OutgoingResponseType>
        >(metaErrorHandler.module, true)
      } else if (isMetaFactoryModule<FactoryErrorHandler<IncomingEventType, OutgoingResponseType>>(metaErrorHandler)) {
        this.resolvedErrorHandlers[error.name] = { handle: metaErrorHandler.module(this.container) }
      } else if (isMetaFunctionModule<FunctionalErrorHandler<IncomingEventType, OutgoingResponseType>>(metaErrorHandler)) {
        this.resolvedErrorHandlers[error.name] = { handle: metaErrorHandler.module }
      } else {
        throw error
      }
    }

    return this.resolvedErrorHandlers[error.name]
  }

  /**
   * Resolve the registered meta error handler for an error, honouring inheritance.
   *
   * Error handlers are registered by class name under `stone.kernel.errorHandlers.<name>`.
   * We walk the error's prototype chain (its own name first, then each ancestor's name)
   * so a subclass without its own handler falls back to an ancestor's handler
   * (e.g. `PaymentError extends DomainError`), and finally to `default`.
   *
   * @param error - The error being handled.
   * @returns The matching meta error handler, or the default (possibly empty).
   */
  private resolveErrorHandlerMeta (error: Error): MetaErrorHandler<IncomingEventType, OutgoingResponseType> {
    const names: string[] = []
    let current: any = error?.constructor

    while (typeof current === 'function' && typeof current.name === 'string' && current.name.length > 0) {
      if (!names.includes(current.name)) { names.push(current.name) }
      current = Object.getPrototypeOf(current)
    }

    // `error.name` may differ from the constructor name (explicitly set for minification safety).
    if (typeof error?.name === 'string' && !names.includes(error.name)) { names.unshift(error.name) }

    for (const name of names) {
      const handler = this.blueprint.get<MetaErrorHandler<IncomingEventType, OutgoingResponseType>>(
        `stone.kernel.errorHandlers.${name}`
      )
      if (isNotEmpty<MetaErrorHandler<IncomingEventType, OutgoingResponseType>>(handler)) { return handler }
    }

    return this.blueprint.get<MetaErrorHandler<IncomingEventType, OutgoingResponseType>>(
      'stone.kernel.errorHandlers.default',
      {} as any
    )
  }

  /**
   * Resolves all providers defined in the blueprint.
   *
   * @private
   * @returns The Kernel instance.
   */
  private async resolveProviders (): Promise<void> {
    const providers = this.blueprint.get<MixedServiceProvider[]>('stone.providers', [])

    for (const provider of providers) {
      let resolvedProvider: IServiceProvider | undefined

      if (isMetaClassModule<IServiceProviderClass>(provider)) {
        resolvedProvider = this.container.resolve<IServiceProvider>(provider.module, true)
      } else if (isMetaFactoryModule<FactoryServiceProvider>(provider)) {
        resolvedProvider = provider.module(this.container)
      } else if (isConstructor<IServiceProviderClass>(provider)) {
        resolvedProvider = this.container.resolve<IServiceProvider>(provider, true)
      }

      if (resolvedProvider !== undefined && (isEmpty(resolvedProvider.mustSkip) || !(await resolvedProvider.mustSkip()))) {
        this.providers.add(resolvedProvider)
      }
    }
  }

  /**
   * Registers the providers.
   *
   * @private
   * @returns A promise that resolves when all providers are registered.
   */
  private async registerProviders (): Promise<void> {
    for (const provider of this.providers) {
      // Dedupe by instance identity, not `constructor.name`: factory providers all
      // report `Object`, and class names collide under minification.
      if (isEmpty(provider.register) || this.registeredProviders.has(provider)) { continue }
      await provider.register()
      this.registeredProviders.add(provider)
    }
  }

  /**
   * Boots the providers, once per kernel (that is, once per container).
   *
   * A container that lives for several events (a browser or a mobile app keeps one for the whole
   * visit and handles one event per navigation) boots a provider on its first event only, like
   * `register()`. A container that handles a single event (Node HTTP, FaaS) boots it on that event.
   * A provider whose `boot()` fails is booted again on the next event. An event that arrives while
   * a provider is still booting waits for that same `boot()` instead of starting another.
   *
   * @private
   * @returns A promise that resolves when all providers have been booted.
   */
  private async bootProviders (): Promise<void> {
    for (const provider of this.providers) {
      if (isEmpty(provider.boot)) { continue }

      let booting = this.bootedProviders.get(provider)

      if (booting === undefined) {
        booting = (async () => { await provider.boot?.() })()
        this.bootedProviders.set(provider, booting)
        // A failed boot is forgotten so that the next event tries it again.
        booting.catch(() => { this.bootedProviders.delete(provider) })
      }

      await booting
    }
  }

  /**
   * Validate and resolve the response.
   *
   * @param returnedValue - The returned value that might be a response.
   * @param scope - What this event has been through already.
   * @returns The validated and resolved response.
   * @throws InitializationError if the response is invalid or undefined.
   */
  private async validateAndResolveResponse (
    returnedValue: unknown,
    scope?: EventScope
  ): Promise<OutgoingResponseType> {
    const reached: EventScope = scope ?? { routedErrors: new Set(), resolvedResponses: new WeakSet() }
    const resolver = this.blueprint.get<ResponseResolver<OutgoingResponseType>>('stone.kernel.responseResolver')
    // What the resolver answers is what the platform wants: it is remembered, so the end of the
    // pipeline does not translate it a second time (the default resolver answers with the base
    // response, which would otherwise be taken for one a module built and translated again).
    const responseResolver = isEmpty(resolver)
      ? resolver
      : async (options: ResponseResolverOptions): Promise<OutgoingResponseType> => {
        const resolved = await resolver(options)
        reached.resolvedResponses.add(resolved)
        return resolved
      }

    // Important: Never change this type guard
    // It is used to check if the response is null or undefined
    if (returnedValue === undefined || returnedValue === null) {
      if (isEmpty(responseResolver)) {
        throw new InitializationError('No response was returned')
      }
      return await responseResolver({})
    }

    if (!(returnedValue instanceof OutgoingResponse)) {
      if (isEmpty(responseResolver)) {
        throw new InitializationError('Returned response must be an instance of `OutgoingResponse` or a subclass of it.')
      }
      const valueOptions = returnedValue as ResponseResolverOptions
      // The kernel stays platform-agnostic: it wraps a bare value as `content` and lets the
      // platform's responseResolver assign the default status (HTTP defaults to 200, a CLI
      // adapter to its own exit code). No HTTP semantics are baked into the core here.
      // A status code of `0` is a status code (the console platform answers with an exit code, and a
      // success exits with 0): only the absence of one, or a value that is not one, makes it content.
      const options = (
        valueOptions?.statusCode === 0 || isNotEmpty(valueOptions?.statusCode)
          ? returnedValue
          : { content: returnedValue }
      ) as ResponseResolverOptions
      return await responseResolver(options)
    }

    // The agnostic response, exactly: a module that stays platform-neutral builds `OutgoingResponse`,
    // and every platform has its own subclass to actually answer with. Handing the base class straight
    // to an adapter fails where it writes, with an error about a chunk that names nothing. Its options
    // go through the platform's resolver instead, which is the same translation a bare value gets.
    // A platform subclass is already what the adapter wants and passes through untouched.
    if (returnedValue.constructor === OutgoingResponse && !reached.resolvedResponses.has(returnedValue) && !isEmpty(responseResolver)) {
      const options: ResponseResolverOptions = {
        content: returnedValue.content,
        statusCode: returnedValue.statusCode,
        statusMessage: returnedValue.statusMessage
      }
      return await responseResolver(options)
    }

    return returnedValue as OutgoingResponseType
  }

  /**
   * Give the event its own Blueprint when the application declares live configurations.
   *
   * A live configuration runs for each event and writes what it needs for that event. The Blueprint
   * of the process is shared by every event, so writing on it would carry a key set while answering
   * one event over to the next, and append to a list once more for each event for as long as the
   * process lives. The live configurations work on a copy instead: the container binds that copy,
   * so every provider and handler of the event reads it, and the Blueprint of the process stays as it
   * was built. Without a live configuration there is nothing to isolate and nothing is copied.
   *
   * @private
   */
  private isolateLiveConfigurations (): void {
    const liveConfigurations = this.processBlueprint.get<MixedConfiguration[]>('stone.liveConfigurations', [])

    this.blueprint = liveConfigurations.length > 0
      ? Config.create(this.processBlueprint.all() as Record<PropertyKey, unknown>)
      : this.processBlueprint
  }

  /**
   * Run live configurations.
   * Live configurations are loaded at each request, on the Blueprint of that request.
   */
  private async runLiveConfigurations (): Promise<void> {
    const liveConfigurations = this.blueprint.get<MixedConfiguration[]>('stone.liveConfigurations', [])

    for (const configuration of liveConfigurations) {
      if (isMetaClassModule<ConfigurationClass>(configuration)) {
        await this.container.resolve<IConfiguration>(configuration.module).configure?.(this.blueprint)
      } else if (isFunctionModule<FunctionalConfiguration>(configuration)) {
        await configuration(this.blueprint)
      }
    }
  }

  /**
   * Execute lifecycle hooks.
   *
   * @param name - The hook's name.
   */
  private async executeHooks (name: KernelHookName): Promise<void> {
    if (
      Array.isArray(this.hooks[name]) &&
      name !== 'onKernelMiddlewareProcessed' &&
      name !== 'onProcessingKernelMiddleware'
    ) {
      for (const listener of this.hooks[name]) {
        await listener(this.container)
      }
    }
  }

  /**
   * Validate the Kernel options.
   *
   * @param options - The Kernel options to validate.
   * @throws InitializationError if the options are invalid.
   */
  private validateOptions (options: KernelOptions): void {
    if (!(options.blueprint instanceof Config)) { throw new InitializationError('Blueprint is required to create a Kernel instance.') }
    if (!(options.container instanceof Container)) { throw new InitializationError('Container is required to create a Kernel instance.') }
    if (!(options.eventEmitter instanceof EventEmitter)) { throw new InitializationError('EventEmitter is required to create a Kernel instance.') }
  }
}

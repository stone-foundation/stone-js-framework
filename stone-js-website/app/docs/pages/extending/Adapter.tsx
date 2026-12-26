import { JSX } from 'react'
import { Code, CodeTabs } from '../../components/Code'
import { siblings } from '../../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent, StoneLink } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, H3, Callout, Principle, Aphorism, PropsTable, SeeAlso, Pager } from '../../components/content'

const PATH = '/docs/extending/adapter'

const ADAPTER = `import {
  Adapter,
  IBlueprint,
  IncomingEvent,
  AdapterContext,
  OutgoingResponse,
  RawResponseOptions,
  AdapterEventBuilder,
  IRawResponseWrapper,
  IncomingEventOptions
} from '@stone-js/core'

export type Cause = Record<string, unknown>    // what the platform hands over
export type Effect = Record<string, unknown>   // what the platform expects back
export type MyPlatformContext = AdapterContext<Cause, Effect, object, IncomingEvent, IncomingEventOptions, OutgoingResponse>

export class MyPlatformAdapter extends Adapter<Cause, Effect, object, IncomingEvent, IncomingEventOptions, OutgoingResponse> {
  // The constructor is inherited and protected: an adapter is made with create().
  static create (blueprint: IBlueprint): MyPlatformAdapter {
    return new this(blueprint)
  }

  // Start the adapter, and give the platform the function it calls once per cause.
  async run<Handler = (cause: Cause) => Promise<Effect>> (): Promise<Handler> {
    await this.executeHooks('onStart')
    return (async (cause: Cause) => await this.eventListener(cause)) as Handler
  }

  protected async eventListener (rawEvent: Cause): Promise<Effect> {
    const context: MyPlatformContext = {
      rawEvent,
      executionContext: {},
      incomingEventBuilder: AdapterEventBuilder.create<IncomingEventOptions, IncomingEvent>({
        resolver: (options) => IncomingEvent.create(options)
      }),
      rawResponseBuilder: AdapterEventBuilder.create<RawResponseOptions, IRawResponseWrapper<Effect>>({
        resolver: (options) => ({ respond: () => ({ ...options }) })
      })
    }

    try {
      // The kernel is the event handler the blueprint names: a fresh container per event.
      return await this.sendEventThroughDestination(context, this.resolveEventHandler())
    } catch (error: any) {
      const rawResponseBuilder = await this.handleError(error, context)
      return await this.buildRawResponse({ ...context, rawResponseBuilder })
    }
  }
}`

const PIPELINE = `import { Cause, Effect, MyPlatformContext } from './MyPlatformAdapter'
import { AdapterErrorContext, IAdapterEventBuilder, IRawResponseWrapper, NextMiddleware, RawResponseOptions } from '@stone-js/core'

type Builder = IAdapterEventBuilder<RawResponseOptions, IRawResponseWrapper<Effect>>

export class IncomingEventMiddleware {
  async handle (context: MyPlatformContext, next: NextMiddleware<MyPlatformContext, Builder>): Promise<Builder> {
    // Normalise: the cause becomes the intention the kernel reads.
    context.incomingEventBuilder
      .add('metadata', context.rawEvent)
      .add('source', { platform: 'my-platform', rawEvent: context.rawEvent, rawContext: context.executionContext })

    const rawResponseBuilder = await next(context)

    // Emit: what the handler returned becomes the effect the platform gets back.
    Object.entries(context.outgoingResponse?.content ?? {}).forEach(([key, value]) => rawResponseBuilder.add(key, value))

    return rawResponseBuilder
  }
}

export class MyPlatformErrorHandler {
  // Answers every failure that has no handler of its own.
  handle (error: Error, context: AdapterErrorContext<Cause, Effect, object>): Builder {
    return context.rawResponseBuilder.add('error', error.message)
  }
}`

const BLUEPRINT = `import { cloneValue } from '@stone-js/config'
import { MyPlatformAdapter } from './MyPlatformAdapter'
import { IncomingEventMiddleware, MyPlatformErrorHandler } from './pipeline'
import { addBlueprint, classDecoratorLegacyWrapper, ClassType, defaultKernelResolver, IBlueprint, StoneBlueprint } from '@stone-js/core'

export const myPlatformAdapterBlueprint: StoneBlueprint = {
  stone: {
    adapters: [{
      current: false,
      default: false,
      variant: 'server',
      platform: 'my-platform',
      middleware: [{ module: IncomingEventMiddleware, isClass: true }],
      resolver: (blueprint: IBlueprint) => MyPlatformAdapter.create(blueprint),
      eventHandlerResolver: defaultKernelResolver,
      errorHandlers: { default: { module: MyPlatformErrorHandler, isClass: true } }
    }]
  }
}

// The declarative way in: a decorator that contributes a copy of the same blueprint.
export const MyPlatform = <T extends ClassType = ClassType>(): ClassDecorator => {
  return classDecoratorLegacyWrapper<T>((target: T, context: ClassDecoratorContext<T>): undefined => {
    addBlueprint(target, context, cloneValue(myPlatformAdapterBlueprint))
  })
}`

const USE_DECL = `
import { StoneApp, IncomingEvent, IEventHandler } from '@stone-js/core'
import { MyPlatform } from 'my-platform-adapter'

@MyPlatform()
@StoneApp({ name: 'greeter' })
export class Application implements IEventHandler<IncomingEvent> {
  handle (event: IncomingEvent) {
    return { hello: event.get<string>('name') }
  }
}
`

const USE_IMP = `
import { defineStoneApp, IncomingEvent } from '@stone-js/core'
import { myPlatformAdapterBlueprint } from 'my-platform-adapter'

const handler = (event: IncomingEvent) => ({ hello: event.get<string>('name') })

export const App = defineStoneApp(handler, { name: 'greeter' }, [myPlatformAdapterBlueprint])
`

const ENTRY_DECL = `
import { stoneApp } from '@stone-js/core'
import { Application } from './app/Application'

export const handler = await stoneApp({ modules: [Application] }).run()

// The platform calls it once per cause: await handler({ name: 'Ada' })  =>  { hello: 'Ada' }
`

const ENTRY_IMP = `
import { stoneApp } from '@stone-js/core'
import { App } from './app/Application'

export const handler = await stoneApp({ modules: [App] }).run()

// The platform calls it once per cause: await handler({ name: 'Ada' })  =>  { hello: 'Ada' }
`

const BOUNDARY_DECL = `
import { Cause, Effect, MyPlatformContext } from './MyPlatformAdapter'
import { AdapterMiddleware, AdapterErrorHandler, AdapterErrorContext, IntegrationError } from '@stone-js/core'

export class MalformedCauseError extends IntegrationError {
  constructor (message: string) {
    super(message)
    this.name = 'MalformedCauseError'
  }
}

// Runs on the raw cause, around the kernel call, before any event exists.
@AdapterMiddleware({ platform: 'my-platform' })
export class RejectMalformed {
  handle (context: MyPlatformContext, next: (context: MyPlatformContext) => unknown) {
    if (typeof context.rawEvent.name !== 'string') { throw new MalformedCauseError('A cause needs a name.') }
    return next(context)
  }
}

// The kernel never ran: turn the failure into an effect the platform understands.
@AdapterErrorHandler({ platform: 'my-platform', error: 'MalformedCauseError' })
export class OnMalformed {
  handle (error: Error, context: AdapterErrorContext<Cause, Effect, object>) {
    return context.rawResponseBuilder.add('error', 'Bad request').add('reason', error.message)
  }
}
`

const BOUNDARY_IMP = `
import { Cause, Effect, MyPlatformContext } from './MyPlatformAdapter'
import { IntegrationError, AdapterErrorContext, defineAdapterMiddleware, defineAdapterErrorHandler } from '@stone-js/core'

export class MalformedCauseError extends IntegrationError {
  constructor (message: string) {
    super(message)
    this.name = 'MalformedCauseError'
  }
}

// Runs on the raw cause, around the kernel call, before any event exists.
export const rejectMalformed = defineAdapterMiddleware((context: MyPlatformContext, next: (context: MyPlatformContext) => unknown) => {
  if (typeof context.rawEvent.name !== 'string') { throw new MalformedCauseError('A cause needs a name.') }
  return next(context)
}, { platform: 'my-platform' })

// The kernel never ran: turn the failure into an effect the platform understands.
export const onMalformed = defineAdapterErrorHandler(
  (error: Error, context: AdapterErrorContext<Cause, Effect, object>) => context.rawResponseBuilder.add('error', 'Bad request').add('reason', error.message),
  { platform: 'my-platform', error: 'MalformedCauseError' }
)
`

/**
 * Extending: write your own adapter.
 */
@Page(PATH, { layout: 'docs' })
export class Adapter implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'Write your own adapter',
      description: 'Open a new context: capture a platform cause, normalise it to an intention, emit the effect, and register it with a blueprint.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Extending' title='Write your own adapter' />
        <Lead>
          When a runtime has no first-party adapter, you write one, and your existing domain runs there
          unchanged. An adapter is the integration dimension: it turns a platform's raw cause into an
          intention, runs the kernel, and turns the result back into a native effect.
        </Lead>

        <H2>What an adapter is</H2>
        <Principle
          principle={
            <p>
              An adapter is a translator at the boundary. Inbound, it turns a raw platform cause into a
              normalised intention. Outbound, it turns the domain's resolution into a native effect.
              Nothing inward needs to know the platform exists.
            </p>
          }
          incarnation={
            <p>
              It is the only long-lived thing in the app. It builds an <code>IncomingEvent</code> from
              the cause, hands it to the kernel (a fresh container per event), and maps the returned
              response back to the platform's response type.
            </p>
          }
        />

        <H2>The three responsibilities</H2>
        <ul>
          <li><strong>Capture</strong> the raw cause the platform delivers (a request, a message, an argv).</li>
          <li><strong>Normalise</strong> it into an <code>IncomingEvent</code>, the intention the kernel reads.</li>
          <li><strong>Emit</strong> the kernel's response as the platform's native effect.</li>
        </ul>
        <Aphorism>Capture the cause. Collapse it to an intention. Emit the effect. That is a context, in three verbs.</Aphorism>

        <H3>The shape of one</H3>
        <p>
          An adapter extends the abstract <code>Adapter</code> of <code>@stone-js/core</code>. Its
          constructor is protected, so it is made by a static <code>create(blueprint)</code>, and
          <code> run()</code> takes no argument: the adapter finds its event handler itself, from the
          blueprint. What <code>run()</code> returns is whatever the platform expects. A function
          platform wants the handler it will call once per cause, as here; a server returns the
          server it started.
        </p>
        <Code file='src/MyPlatformAdapter.ts'>{ADAPTER}</Code>
        <p>
          The adapter only captures the cause and drives the pipeline. Normalising and emitting are
          the work of its middleware: the first half of one builds the intention from the cause, the
          second half, after the kernel answered, builds the effect from the response. A failure
          nobody claimed goes to the default error handler.
        </p>
        <Code file='src/pipeline.ts'>{PIPELINE}</Code>

        <H2>Register it with a blueprint</H2>
        <p>
          Adapters graft onto the kernel through a blueprint, never the other way around. Publish a
          blueprint (and, if you like, a decorator), and your adapter stacks alongside the first-party
          ones exactly as they stack with each other. An entry of <code>stone.adapters</code> says
          everything the kernel needs to know about it.
        </p>
        <PropsTable nameHeader='Key' rows={[
          { name: 'platform', type: 'string', desc: 'The name of the platform. It is what an adapter middleware or error handler matches on.' },
          { name: 'variant', type: 'string', desc: <>A category for grouping: <code>server</code>, <code>browser</code>, <code>console</code>, <code>native</code> or one of your own. Nothing branches on it.</> },
          { name: 'resolver', type: '(blueprint) => adapter', desc: <>Makes the adapter, with <code>MyPlatformAdapter.create(blueprint)</code>.</> },
          { name: 'eventHandlerResolver', type: '(blueprint) => handler', desc: <>Hands the adapter the event handler to run. <code>defaultKernelResolver</code> is the kernel.</> },
          { name: 'middleware', type: 'MetaMiddleware[]', desc: 'The adapter’s own pipeline, around the kernel call.' },
          { name: 'errorHandlers', type: 'Record<string, handler>', desc: <>Error handlers by the <code>name</code> of the error; <code>default</code> answers the rest.</> },
          { name: 'default / current / alias', type: 'optional', desc: <>How the adapter is selected when several are stacked, see <StoneLink to='/docs/adapters'>Adapters</StoneLink>.</> }
        ]} />
        <Code file='src/blueprint.ts'>{BLUEPRINT}</Code>
        <p>
          The application chooses it like any other adapter: a decorator, or the blueprint.
        </p>
        <CodeTabs file='app/Application.ts' decl={USE_DECL} imp={USE_IMP} />
        <p>
          The entry file of the platform boots the application once and exports what
          <code> run()</code> resolves to. With this adapter that is a function, and it handles an
          event:
        </p>
        <CodeTabs file='index.ts' decl={ENTRY_DECL} imp={ENTRY_IMP} />

        <H2>Adapter-level concerns</H2>
        <p>
          Some work belongs at the boundary, on the raw cause and response, before the kernel builds an
          event: raw timing, platform headers, translating a low-level failure. Adapter authors have
          two public tools for that, distinct from kernel middleware. Give them your
          {' '}<code>platform</code> and they apply to your adapter and to no other.
        </p>
        <PropsTable nameHeader='Helper' rows={[
          { name: '@AdapterMiddleware(options) / defineAdapterMiddleware(fn, options)', type: 'raw pipe', desc: <>Runs on the platform context (raw cause and response), around the kernel call. <code>options</code>: <code>platform</code>, <code>priority</code>.</> },
          { name: '@AdapterErrorHandler(options) / defineAdapterErrorHandler(fn, options)', type: 'boundary errors', desc: <>Maps a failure that happens before or around the kernel into a native response. <code>options.error</code> is required: the name of the error, or a list of names.</> }
        ]} />
        <CodeTabs file='src/boundary.ts' decl={BOUNDARY_DECL} imp={BOUNDARY_IMP} />
        <p>
          The adapter looks an error handler up by the <code>name</code> of the failure, then falls back
          on <code>errorHandlers.default</code>. With these two registered, a cause without a
          <code> name</code> answers <code>{"{ error: 'Bad request', reason: 'A cause needs a name.' }"}</code>
          and the kernel never runs; any other failure answers with the default handler.
        </p>

        <Callout kind='future' title='This is how the ecosystem grows'>
          The core never grows to accommodate a new platform; an adapter does, at the edge, without a
          change to the kernel. The next runtime the industry invents is a package someone writes, not
          a release you wait for.
        </Callout>

        <SeeAlso links={[
          { title: 'Adapters (concept)', path: '/docs/foundations/adapters' },
          { title: 'Create a package or plugin', path: '/docs/extending/package' },
          { title: 'The pipeline', path: '/docs/primitives/pipeline' }
        ]} />
        <Pager {...siblings(PATH)} />
      </>
    )
  }
}

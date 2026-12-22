import { StoneFactory } from '../../src/StoneFactory'
import { Adapter } from '../../src/adapter/Adapter'
import { MetadataSymbol } from '../../src/decorators/Metadata'
import { BLUEPRINT_KEY } from '../../src/decorators/constants'
import { defaultKernelResolver } from '../../src/resolvers'
import { stoneBlueprint } from '../../src/options/StoneBlueprint'
import { IncomingEvent, IncomingEventOptions } from '../../src/events/IncomingEvent'
import { OutgoingResponse } from '../../src/events/OutgoingResponse'
import { mergeBlueprints } from '../../src/utils'
import { defineStoneApp } from '../../src/blueprint/BlueprintUtils'
import { defineAdapterMiddleware } from '../../src/blueprint/AdapterUtils'
import { AdapterEventBuilder } from '../../src/adapter/AdapterEventBuilder'
import { BlueprintContext, IBlueprint, ClassType, AdapterContext } from '../../src/declarations'

/**
 * Booting an application must leave the blueprint constants of its modules exactly as they were.
 *
 * A module (an adapter, the router, the core itself) exports a blueprint constant, and an imperative
 * application receives it by value: `defineStoneApp(options, [adapterBlueprint, routerBlueprint])`.
 * That constant is shared by every application of the process. Booting writes into the blueprint
 * (selecting the current adapter, adding adapter middleware, flipping a `default` flag), so if the
 * blueprint's objects are the constant's own objects, the first boot rewrites the constant and every
 * later boot, of this application or of another one, starts from the rewritten value.
 *
 * Every test here boots with the real `StoneFactory`, the real blueprint build, the real kernel and a
 * real adapter (the probe below, shaped like the in-memory test adapter): nothing is mocked.
 */

const PROBE_PLATFORM = 'probe'

interface ProbeRawEvent { name: string }
interface ProbeRawResponse { trail: string[], content: unknown, adapterWasMadeDefault: boolean }
type ProbeContext = AdapterContext<ProbeRawEvent, ProbeRawResponse, { trail: string[] }, IncomingEvent, IncomingEventOptions, OutgoingResponse>

/**
 * A real adapter: it builds the event, runs the adapter middleware of the blueprint, then the kernel,
 * and answers with what the middleware did (`trail`) and what the application returned (`content`).
 */
class ProbeAdapter extends Adapter<
ProbeRawEvent,
ProbeRawResponse,
{ trail: string[] },
IncomingEvent,
IncomingEventOptions,
OutgoingResponse,
ProbeContext
> {
  static create (blueprint: IBlueprint): ProbeAdapter {
    return new this(blueprint)
  }

  async run<ExecutionResultType = unknown>(): Promise<ExecutionResultType> {
    return (async (rawEvent: ProbeRawEvent) => await this.dispatch(rawEvent)) as ExecutionResultType
  }

  private async dispatch (rawEvent: ProbeRawEvent): Promise<ProbeRawResponse> {
    const context: ProbeContext = {
      rawEvent,
      executionContext: { trail: [] },
      incomingEventBuilder: AdapterEventBuilder.create<IncomingEventOptions, IncomingEvent>({
        resolver: () => IncomingEvent.create({ source: { platform: PROBE_PLATFORM, rawEvent, rawContext: {} } })
      }),
      rawResponseBuilder: AdapterEventBuilder.create<Record<string, unknown>, any>({ resolver: () => ({ respond: () => undefined }) }) as any
    }

    return await this.sendEventThroughDestination(context, this.resolveEventHandler())
  }

  protected async buildRawResponse (context: ProbeContext): Promise<ProbeRawResponse> {
    return {
      trail: context.executionContext.trail,
      content: context.outgoingResponse?.content,
      adapterWasMadeDefault: this.blueprint.get<boolean>('stone.adapter.default', false)
    }
  }
}

/** What a module's adapter middleware looks like: it leaves a mark and passes the event on. */
const marker = (label: string) => async (context: ProbeContext, next: (context: ProbeContext) => Promise<unknown>): Promise<unknown> => {
  context.executionContext.trail.push(label)
  return await next(context)
}

/**
 * A blueprint middleware shipped by an adapter module, flipping a flag on the adapters in place.
 * The Node HTTP adapter does exactly this to make itself the default one.
 */
const MakeProbeDefaultMiddleware = async (
  context: BlueprintContext<IBlueprint, ClassType>,
  next: (context: BlueprintContext<IBlueprint, ClassType>) => Promise<IBlueprint>
): Promise<IBlueprint> => {
  context.blueprint.get<Array<{ platform: string, default: boolean }>>('stone.adapters', []).forEach((adapter) => {
    if (adapter.platform === PROBE_PLATFORM) { adapter.default = true }
  })

  return await next(context)
}

/** The blueprint constant of an adapter module, shaped like the real ones. */
const makeProbeAdapterBlueprint = (): any => ({
  stone: {
    blueprint: { middleware: [{ module: MakeProbeDefaultMiddleware, priority: 0 }] },
    adapters: [{
      current: false,
      default: false,
      variant: 'server',
      platform: PROBE_PLATFORM,
      middleware: [
        { module: marker('module:first') },
        { module: marker('module:second') }
      ],
      resolver: (blueprint: IBlueprint) => ProbeAdapter.create(blueprint),
      eventHandlerResolver: defaultKernelResolver,
      errorHandlers: {}
    }]
  }
})

/** A second blueprint constant, as the router or any other module would export. */
const makeFeatureBlueprint = (): any => ({
  stone: {
    providers: [],
    kernel: { middleware: [] },
    router: { definitions: [{ path: '/', method: 'GET' }] }
  }
})

/** Copy plain objects and arrays, keep everything else (functions, classes) by reference. */
function snapshotOf<T> (value: T): T {
  if (Array.isArray(value)) { return value.map(snapshotOf) as T }
  if (value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, snapshotOf(item)])) as T
  }
  return value
}

const handler = (): { served: true } => ({ served: true })

/** An imperative application: the adapter and feature blueprints are handed over by value. */
function makeApplication (label: string, probeAdapterBlueprint: any, featureBlueprint: any): ReturnType<typeof defineStoneApp> {
  return defineStoneApp(
    { name: label, kernel: { eventHandler: { module: handler } } } as any,
    [probeAdapterBlueprint, featureBlueprint, defineAdapterMiddleware(marker(`app:${label}`) as any, { platform: PROBE_PLATFORM })]
  )
}

async function boot (modules: unknown[]): Promise<ProbeRawResponse> {
  const send = await StoneFactory.create({ modules }).run<(event: ProbeRawEvent) => Promise<ProbeRawResponse>>()
  return await send({ name: 'event' })
}

describe('booting an application', () => {
  let probeAdapterBlueprint: any
  let featureBlueprint: any
  let constants: Record<string, unknown>
  let originals: Record<string, unknown>

  // Rebuilt for each test: a test that fails because a constant was rewritten must not hand the
  // rewritten constant to the next one.
  beforeEach(() => {
    probeAdapterBlueprint = makeProbeAdapterBlueprint()
    featureBlueprint = makeFeatureBlueprint()
    constants = { stoneBlueprint, probeAdapterBlueprint, featureBlueprint }
    originals = snapshotOf(constants)
  })

  const application = (label: string): ReturnType<typeof defineStoneApp> => makeApplication(label, probeAdapterBlueprint, featureBlueprint)

  it('leaves the blueprint constants of its modules as they were, boot after boot', async () => {
    const same = application('same')
    const applicationBefore = snapshotOf(same)

    for (let boots = 1; boots <= 3; boots++) {
      await boot([same])

      expect(constants, `module constants after boot ${boots}`).toStrictEqual(originals)
      expect(same, `the application's own blueprint after boot ${boots}`).toStrictEqual(applicationBefore)
    }
  })

  it('leaves them as they were when the module blueprints are handed over as they are', async () => {
    // No `defineStoneApp` in between: the factory receives the constants themselves, the first one
    // of which is the store the whole blueprint is built into. The core's own is one of them.
    const adapterMiddleware = defineAdapterMiddleware(marker('app:raw') as any, { platform: PROBE_PLATFORM })
    const eventHandler = { stone: { kernel: { eventHandler: { module: handler } } } }

    await boot([stoneBlueprint, probeAdapterBlueprint, featureBlueprint, eventHandler, adapterMiddleware])
    await boot([stoneBlueprint, probeAdapterBlueprint, featureBlueprint, eventHandler, adapterMiddleware])

    expect(constants).toStrictEqual(originals)
  })

  it('leaves the blueprint a decorated class carries as it was', async () => {
    // What `@StoneApp(options, [probeAdapterBlueprint])` stores on the class: the defaults, the
    // blueprints it was given, then its own options.
    const DecoratedApp = class {
      public static [MetadataSymbol] = {
        [BLUEPRINT_KEY]: mergeBlueprints(
          stoneBlueprint,
          probeAdapterBlueprint,
          { stone: { name: 'Decorated', kernel: { eventHandler: { module: handler } } } }
        )
      }
    }
    const before = snapshotOf((DecoratedApp as any)[MetadataSymbol][BLUEPRINT_KEY])

    await boot([DecoratedApp])
    await boot([DecoratedApp])

    expect((DecoratedApp as any)[MetadataSymbol][BLUEPRINT_KEY]).toStrictEqual(before)
    expect(constants).toStrictEqual(originals)
  })

  it('answers the second time exactly as it answered the first', async () => {
    const twice = application('twice')

    const first = await boot([twice])
    const second = await boot([twice])
    const third = await boot([twice])

    expect(first.content).toStrictEqual({ served: true })
    expect(first.trail).toStrictEqual(['module:first', 'module:second', 'app:twice'])
    expect(second).toStrictEqual(first)
    expect(third).toStrictEqual(first)
  })

  it('does not let one application see the adapter middleware of another one', async () => {
    const first = await boot([application('first')])
    const second = await boot([application('second')])
    const third = await boot([application('third')])

    expect(first.trail).toStrictEqual(['module:first', 'module:second', 'app:first'])
    expect(second.trail).toStrictEqual(['module:first', 'module:second', 'app:second'])
    expect(third.trail).toStrictEqual(['module:first', 'module:second', 'app:third'])
  })

  it('still lets the application see what the blueprint middleware wrote', async () => {
    // Not mutating the constant must not mean the write is lost: the running application is the one
    // that is configured.
    const response = await boot([application('configured')])

    expect(response.adapterWasMadeDefault).toBe(true)
    expect(probeAdapterBlueprint.stone.adapters[0].default).toBe(false)
  })
})

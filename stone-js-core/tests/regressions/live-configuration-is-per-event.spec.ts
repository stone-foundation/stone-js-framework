import { describe, it, expect } from 'vitest'
import { StoneApp } from '../../src/decorators/StoneApp'
import { StoneFactory } from '../../src/StoneFactory'
import { IncomingEvent } from '../../src/events/IncomingEvent'
import { defaultKernelResolver } from '../../src/resolvers'
import { Configuration } from '../../src/decorators/Configuration'
import { defineConfig, defineStoneApp } from '../../src/blueprint/BlueprintUtils'
import { IBlueprint, IContainer, IncomingEvent as IncomingEventType } from '../../src/declarations'

/**
 * A live configuration is applied for each incoming event, and what it writes belongs to that event.
 *
 * The framework keeps nothing between two events. A live configuration used to run on the
 * Blueprint of the process, so a key set while answering the first event was still there for the
 * second, and a list it appended to grew by one entry per event for as long as the process lived.
 * It now works on the copy of the Blueprint its event got: the container hands that copy to every
 * provider and handler, and the Blueprint of the process is left exactly as it was built.
 *
 * Everything here runs the real `StoneFactory` (real decorators, real blueprint builder, real
 * configurations) and drives the kernel the way an adapter does for each event: a fresh kernel and
 * container from the platform's own resolver, then `onInit`, `onHandlingEvent`, `handle`,
 * `onEventHandled`, `onTerminate`. Each test declares its own classes.
 */

class RawEvent extends IncomingEvent {
  static create (): RawEvent {
    return new RawEvent({ source: { platform: 'test', rawEvent: '', rawContext: '' } })
  }
}

/** The smallest adapter that is still one: `run()` hands back the blueprint the run was built from. */
const adapter = {
  stone: {
    adapters: [{ platform: 'blueprint', default: true, resolver: (blueprint: unknown) => ({ run: async () => blueprint }) }]
  }
}

/** What a platform adapter does for one event, against the Blueprint of the process. */
async function oneEvent (blueprint: IBlueprint): Promise<{ container: IContainer, seen: unknown }> {
  const kernel = defaultKernelResolver<IncomingEventType, any>(blueprint)
  const container: IContainer = (kernel as any).container
  await kernel.onInit()
  await kernel.onHandlingEvent()
  const seen = (await kernel.handle(RawEvent.create())).content
  await kernel.onEventHandled()
  await kernel.onTerminate()
  return { container, seen }
}

/** The Blueprint the container of an event holds, which is the one the providers and handlers read. */
const blueprintOf = (container: IContainer): IBlueprint => container.make<IBlueprint>('blueprint')

describe('a live configuration works on the Blueprint of its own event', () => {
  describe('declarative (decorated class)', () => {
    function declareApplication (): { modules: unknown[] } {
      let events = 0

      @Configuration({ live: true })
      class PerTenant {
        configure (blueprint: IBlueprint): void {
          events++
          blueprint.add('app.origins', ['https://a.example'])
          blueprint.setIf('app.firstSeenAtEvent', events)
          blueprint.set('app.nested.flag', `set at event ${events}`)
        }
      }

      @StoneApp({ name: 'Live' })
      class Application {
        handle (): unknown { return 'handled' }
      }

      return { modules: [Application, PerTenant, adapter] }
    }

    it('does not grow a list from one event to the next', async () => {
      const { modules } = declareApplication()
      const blueprint = await StoneFactory.create({ modules }).run<IBlueprint>()

      const first = await oneEvent(blueprint)
      const second = await oneEvent(blueprint)
      const third = await oneEvent(blueprint)

      expect(blueprintOf(first.container).get('app.origins')).toEqual(['https://a.example'])
      expect(blueprintOf(second.container).get('app.origins')).toEqual(['https://a.example'])
      expect(blueprintOf(third.container).get('app.origins')).toEqual(['https://a.example'])
    })

    it('does not carry a key set while answering one event over to the next', async () => {
      const { modules } = declareApplication()
      const blueprint = await StoneFactory.create({ modules }).run<IBlueprint>()

      const first = await oneEvent(blueprint)
      const second = await oneEvent(blueprint)

      // `setIf` only writes when the key is absent: a key left behind by the first event would win.
      expect(blueprintOf(first.container).get('app.firstSeenAtEvent')).toBe(1)
      expect(blueprintOf(second.container).get('app.firstSeenAtEvent')).toBe(2)
      expect(blueprintOf(second.container).get('app.nested.flag')).toBe('set at event 2')
    })

    it('leaves the Blueprint of the process exactly as it was built', async () => {
      const { modules } = declareApplication()
      const blueprint = await StoneFactory.create({ modules }).run<IBlueprint>()
      const built = blueprint.all()

      await oneEvent(blueprint)
      await oneEvent(blueprint)

      expect(blueprint.all()).toStrictEqual(built)
      expect(blueprint.has('app.origins')).toBe(false)
      expect(blueprint.has('app.firstSeenAtEvent')).toBe(false)
    })
  })

  describe('imperative (defineConfig)', () => {
    it('gives each event its own copy, the same way', async () => {
      let events = 0
      const live = defineConfig((blueprint: IBlueprint) => {
        events++
        blueprint.add('app.origins', ['https://b.example'])
        blueprint.set('app.event', events)
      }, { live: true })

      const modules = [defineStoneApp(() => 'handled', { name: 'LiveImperative' }), live, adapter]
      const blueprint = await StoneFactory.create({ modules }).run<IBlueprint>()

      const first = await oneEvent(blueprint)
      const second = await oneEvent(blueprint)

      expect(blueprintOf(first.container).get('app.origins')).toEqual(['https://b.example'])
      expect(blueprintOf(second.container).get('app.origins')).toEqual(['https://b.example'])
      expect(blueprintOf(second.container).get('app.event')).toBe(2)
      expect(blueprint.has('app.origins')).toBe(false)
      expect(blueprint.has('app.event')).toBe(false)
    })
  })

  describe('two events in flight together', () => {
    it('keep their own value for the same key, whichever configuration finishes last', async () => {
      const tenants = ['alpha', 'beta']
      let next = 0
      const live = defineConfig(async (blueprint: IBlueprint) => {
        const tenant = tenants[next++]
        // The first event waits longest, so the second one has already written when it resumes.
        await new Promise<void>((resolve) => setTimeout(resolve, tenant === 'alpha' ? 20 : 1))
        blueprint.set('app.tenant', tenant)
      }, { live: true })

      const blueprint = await StoneFactory.create({ modules: [defineStoneApp(() => 'handled', { name: 'Tenants' }), live, adapter] }).run<IBlueprint>()

      const [a, b] = await Promise.all([oneEvent(blueprint), oneEvent(blueprint)])

      expect(blueprintOf(a.container).get('app.tenant')).toBe('alpha')
      expect(blueprintOf(b.container).get('app.tenant')).toBe('beta')
      expect(blueprint.has('app.tenant')).toBe(false)
    })
  })

  describe('an application without a live configuration', () => {
    it('keeps working on the Blueprint of the process itself, with nothing copied', async () => {
      const blueprint = await StoneFactory.create({ modules: [defineStoneApp(() => 'handled', { name: 'NoLive' }), adapter] }).run<IBlueprint>()

      const { container } = await oneEvent(blueprint)

      expect(blueprintOf(container)).toBe(blueprint)
    })
  })

  describe('a provider that registers during the event', () => {
    it('reads what the live configuration wrote', async () => {
      const live = defineConfig((blueprint: IBlueprint) => { blueprint.set('app.greeting', 'hello tenant') }, { live: true })
      const provider = {
        isFactory: true,
        module: (container: IContainer) => ({
          register: () => { container.instance('greeting', blueprintOf(container).get('app.greeting')) }
        })
      }
      const modules = [
        defineStoneApp(() => 'handled', { name: 'ProviderReadsLive' }, [{ stone: { providers: [provider] } }]),
        live,
        adapter
      ]
      const blueprint = await StoneFactory.create({ modules }).run<IBlueprint>()

      const { container } = await oneEvent(blueprint)

      expect(container.make('greeting')).toBe('hello tenant')
    })
  })
})

import { StoneFactory, defineStoneApp } from '@stone-js/core'
import { BrowserRequestAliasHook } from '@stone-js/browser-core'
import { httpCoreBlueprint, jsonHttpResponse } from '@stone-js/http-core'
import { TestClient } from '../src/TestClient'
import { makeIncomingHttpEvent } from '../src/http'
import { makeIncomingBrowserEvent } from '../src/browser'
import { testAdapterBlueprint } from '../src/options/TestAdapterBlueprint'

/**
 * `request` is a name for the incoming event, and a name only some contexts have.
 *
 * The kernel binds every event as `event`, whatever it is: a command, a queue message and a scheduled
 * tick are not requests, and a kernel that bound them under that word would speak HTTP in a context
 * that is not. The word is bound where it is true, by a hook the HTTP blueprint and the browser and
 * native adapters register, so an application that reads `container.make('request')` keeps working in
 * both and the kernel does not know it.
 *
 * Real applications booted the way a process boots them, real events, the full kernel. Nothing here
 * is mocked.
 */

/** What the handler saw: is each name bound, and is it the very event the kernel was given. */
class Probe {
  private readonly container: any

  constructor ({ container }: any) {
    this.container = container
  }

  handle (event: unknown): unknown {
    return jsonHttpResponse({
      event: { bound: this.container.bound('event'), isTheEvent: this.container.bound('event') && this.container.make('event') === event },
      request: { bound: this.container.bound('request'), isTheEvent: this.container.bound('request') && this.container.make('request') === event }
    })
  }
}

const boot = async (...modules: unknown[]): Promise<TestClient> =>
  await StoneFactory.create({ modules: [...modules, testAdapterBlueprint] }).run<TestClient>()

const probe = async (app: TestClient, event: unknown): Promise<any> => {
  const response: any = await app.send(event as never)
  return typeof response.content === 'string' ? JSON.parse(response.content) : response.content
}

describe('the `request` name of the incoming event', () => {
  it('is bound in an HTTP application, and is the event itself, not a copy', async () => {
    const app = await boot(defineStoneApp(Probe, { name: 'HttpProbe', isClass: true }, [httpCoreBlueprint]))

    expect(await probe(app, makeIncomingHttpEvent({ url: '/' }))).toEqual({
      event: { bound: true, isTheEvent: true },
      request: { bound: true, isTheEvent: true }
    })
  })

  it('is bound before any hook the application adds, so one can read it', async () => {
    // The kernel used to bind it first of all, so an `onEvent` hook of the application could read it.
    // Moving it to a hook must not turn that into an order the application has to know about.
    let seen: unknown
    let incoming: unknown
    const readsRequest = (container: any): void => { seen = container.make('request') }
    const app = await boot(defineStoneApp(Probe, { name: 'HttpHook', isClass: true }, [
      httpCoreBlueprint,
      { stone: { lifecycleHooks: { onEvent: [readsRequest] } } } as any
    ]))

    incoming = makeIncomingHttpEvent({ url: '/tasks' })
    await app.send(incoming as never)

    expect(seen).toBe(incoming)
  })

  it('is bound to the event of each request, not of the first one', async () => {
    const app = await boot(defineStoneApp(Probe, { name: 'HttpTwice', isClass: true }, [httpCoreBlueprint]))

    expect((await probe(app, makeIncomingHttpEvent({ url: '/one' }))).request.isTheEvent).toBe(true)
    expect((await probe(app, makeIncomingHttpEvent({ url: '/two' }))).request.isTheEvent).toBe(true)
  })

  it('is bound in a browser or native application through the hook those adapters register', async () => {
    const app = await boot(defineStoneApp(Probe, { name: 'BrowserProbe', isClass: true }, [
      { stone: { lifecycleHooks: { onEvent: [BrowserRequestAliasHook] } } } as any
    ]))

    expect(await probe(app, makeIncomingBrowserEvent({ url: '/tasks' }))).toEqual({
      event: { bound: true, isTheEvent: true },
      request: { bound: true, isTheEvent: true }
    })
  })

  it('is not bound by the kernel in a context that registers neither', async () => {
    // The point of the move: the kernel knows `event` and nothing else. A context that is not
    // HTTP and not a browser (a command, a queue worker) has no `request` and is not told it has.
    const app = await boot(defineStoneApp(Probe, { name: 'NeitherProbe', isClass: true }))

    const seen: any = await probe(app, makeIncomingBrowserEvent({ url: '/' }))

    expect(seen.event).toEqual({ bound: true, isTheEvent: true })
    expect(seen.request.bound).toBe(false)
  })
})

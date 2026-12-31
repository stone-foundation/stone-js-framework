import { jsonHttpResponse } from '@stone-js/http-core'
import { IBlueprint, defineConfig, stoneBlueprint } from '@stone-js/core'
import { createTestApp } from '../../src/createTestApp'
import { makeIncomingHttpEvent } from '../../src/http'

/** Answers with what the Blueprint of its own event holds, which is where a live configuration wrote. */
class ReadsTheBlueprint {
  private readonly blueprint: IBlueprint

  constructor ({ blueprint }: { blueprint: IBlueprint }) { this.blueprint = blueprint }

  handle (): unknown {
    return jsonHttpResponse({
      origins: this.blueprint.get('app.origins', []),
      firstSeenAtEvent: this.blueprint.get('app.firstSeenAtEvent', null)
    }, 200)
  }
}

/** Reads after the other request has had time to write: a shared Blueprint would hold its value by then. */
class ReadsTheBlueprintLate extends ReadsTheBlueprint {
  async handle (): Promise<unknown> {
    await new Promise<void>((resolve) => setTimeout(resolve, 40))
    return super.handle()
  }
}

describe('a live configuration, through the real adapter and kernel', () => {
  it('answers every request from a Blueprint of its own, so nothing builds up from one request to the next', async () => {
    // A live configuration runs for each incoming event. It wrote on the Blueprint of the process, so
    // the second request saw the leftovers of the first: a list that grew by one entry per request and
    // a key that, once set, was never set again. The framework keeps nothing between two events.
    let requests = 0
    const live = defineConfig((blueprint: IBlueprint) => {
      requests++
      blueprint.add('app.origins', ['https://a.example'])
      blueprint.setIf('app.firstSeenAtEvent', requests)
    }, { live: true })

    const app = await createTestApp({
      envFile: false,
      modules: [
        stoneBlueprint,
        live,
        { stone: { kernel: { eventHandler: { module: ReadsTheBlueprint, isClass: true } } } }
      ]
    })

    const first = await app.send(makeIncomingHttpEvent({ url: '/' }))
    const second = await app.send(makeIncomingHttpEvent({ url: '/' }))
    const third = await app.send(makeIncomingHttpEvent({ url: '/' }))

    expect(first.json()).toEqual({ origins: ['https://a.example'], firstSeenAtEvent: 1 })
    expect(second.json()).toEqual({ origins: ['https://a.example'], firstSeenAtEvent: 2 })
    expect(third.json()).toEqual({ origins: ['https://a.example'], firstSeenAtEvent: 3 })
  })

  it('answers two requests in flight together, each from its own copy', async () => {
    const tenants = ['alpha', 'beta']
    let next = 0
    const live = defineConfig(async (blueprint: IBlueprint) => {
      const tenant = tenants[next++]
      // The first request waits longest: the second one has already written when it resumes.
      await new Promise<void>((resolve) => setTimeout(resolve, tenant === 'alpha' ? 20 : 1))
      blueprint.set('app.origins', [tenant])
    }, { live: true })

    const app = await createTestApp({
      envFile: false,
      modules: [
        stoneBlueprint,
        live,
        { stone: { kernel: { eventHandler: { module: ReadsTheBlueprintLate, isClass: true } } } }
      ]
    })

    const [alpha, beta] = await Promise.all([
      app.send(makeIncomingHttpEvent({ url: '/' })),
      app.send(makeIncomingHttpEvent({ url: '/' }))
    ])

    expect(alpha.json()).toMatchObject({ origins: ['alpha'] })
    expect(beta.json()).toMatchObject({ origins: ['beta'] })
  })
})

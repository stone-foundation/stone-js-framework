import { jsonHttpResponse } from '@stone-js/http-core'
import { defineConfig, stoneBlueprint } from '@stone-js/core'
// `@stone-js/env` is not a dependency of this package: the module is read from its sibling source so
// the test can say what an application's configuration says (`getString('KEY')`), without a new
// devDependency and without touching the lockfile.
import { getString } from '../../../stone-js-env/src/Env'
import { createTestApp } from '../../src/createTestApp'
import { makeIncomingHttpEvent } from '../../src/http'

/** Reports the value the application's own configuration read. */
class ConfiguredValueHandler {
  private readonly blueprint: { get: (key: string) => unknown }

  constructor ({ blueprint }: { blueprint: { get: (key: string) => unknown } }) { this.blueprint = blueprint }

  handle (): unknown { return jsonHttpResponse({ seen: this.blueprint.get('probe.value') }, 200) }
}

describe('createTestApp, two applications in one process', () => {
  it('lets the second one read the environment as it is when it boots', async () => {
    // A configuration reads the environment through `@stone-js/env`, which caches every read for
    // the whole process. `createTestApp` builds a fresh blueprint and re-runs the configuration on
    // each call, but the value it reads comes from the first call's cache: reading `process.env`
    // directly sees the change, `getString` does not.
    const readsTheEnvironment = defineConfig((blueprint) => {
      blueprint.set('probe.value', getString('E2_ENV_PER_APP', 'unset'))
    })
    const seen: unknown[] = []

    for (const value of ['first', 'second']) {
      process.env.E2_ENV_PER_APP = value
      const app = await createTestApp({
        envFile: false,
        modules: [
          stoneBlueprint,
          readsTheEnvironment,
          { stone: { kernel: { eventHandler: { module: ConfiguredValueHandler, isClass: true } } } }
        ]
      })
      seen.push((await app.send(makeIncomingHttpEvent({ url: '/' }))).json<{ seen: unknown }>().seen)
    }

    delete process.env.E2_ENV_PER_APP
    expect(seen).toEqual(['first', 'second'])
  })
})

import { jsonHttpResponse } from '@stone-js/http-core'
import { defineService, stoneBlueprint } from '@stone-js/core'
import { createTestApp } from '../../src/createTestApp'
import { makeIncomingHttpEvent } from '../../src/http'

/** The real service, registered under an alias: what `@Service({ alias: 'directory' })` produces. */
class RealDirectory {
  who (): string { return 'real' }
}

/** Asks for the service by its alias, the way a constructor `({ directory })` does. */
class DirectoryHandler {
  private readonly directory: { who: () => string }

  constructor ({ directory }: { directory: { who: () => string } }) { this.directory = directory }

  handle (): unknown { return jsonHttpResponse({ who: this.directory.who() }, 200) }
}

describe('createTestApp bindings, for a service registered under an alias', () => {
  it('hands the code under test the fake, not the class the alias points to', async () => {
    // The docs of `bindings` and of `testBindingsProvider` both say the substitution wins. The
    // container resolves an alias to its class before it looks anything up, so a fake bound under
    // the alias itself is never found and the real service answers, silently.
    const app = await createTestApp({
      envFile: false,
      bindings: { directory: { who: () => 'fake' } },
      modules: [
        stoneBlueprint,
        defineService(RealDirectory, { alias: 'directory', isClass: true }),
        { stone: { kernel: { eventHandler: { module: DirectoryHandler, isClass: true } } } }
      ]
    })

    const response = await app.send(makeIncomingHttpEvent({ url: '/' }))

    expect(response.json()).toEqual({ who: 'fake' })
  })
})

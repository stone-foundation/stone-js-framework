import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { defineStoneApp } from '@stone-js/core'
import { defineRoutes, routerBlueprint } from '@stone-js/router'
import { errorStatusCode, httpCoreBlueprint } from '@stone-js/http-core'
import { authzBlueprint } from '../../src/options/AuthzBlueprint'
import { defineAbility, AbilityForbiddenError } from '../../src/casl'

/** What a handler does with the CASL ability it was given: refuse when the ability says no. */
const deletePost = (): void => {
  const ability = defineAbility((can) => { can('read', 'Post') })
  AbilityForbiddenError.from(ability).throwUnlessCan('delete', 'Post')
}

describe('the AbilityForbiddenError this package re-exports from CASL is a 403', () => {
  it('is answered with 403 by the HTTP error handler, as a JSON client and as a browser', async () => {
    const Application = defineStoneApp({ name: 'CaslForbidden' }, [httpCoreBlueprint, routerBlueprint, authzBlueprint])
    const Routes = defineRoutes([{ path: '/posts/1', method: 'DELETE', handler: deletePost }])
    const app = await createTestApp({ modules: [Application, Routes], envFile: false })

    for (const accept of ['application/json', 'text/html']) {
      const response = await app.send(makeIncomingHttpEvent({ method: 'DELETE', url: '/posts/1', headers: { accept } }))

      expect(response.statusCode, accept).toBe(403)
    }
  })

  it('is read as a 403 by every adapter that reads the status off the error', () => {
    // CASL's class declares no `statusCode`, and the adapters of the serverless platforms and the
    // server-rendered error pages read the status off the error: it was a 500 for them, while the
    // Node error handler, which tells the classes apart by name, answered 403.
    let thrown: unknown
    try { deletePost() } catch (error) { thrown = error }

    expect(thrown).toBeInstanceOf(AbilityForbiddenError)
    // The HTTP error handlers tell the classes apart by `name`, which the export name does not change.
    expect((thrown as Error).name).toBe('ForbiddenError')
    expect(errorStatusCode(thrown)).toBe(403)
  })
})

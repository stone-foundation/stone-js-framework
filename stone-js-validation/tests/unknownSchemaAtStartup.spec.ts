import { defineStoneApp } from '@stone-js/core'
import { validationBlueprint } from '../src/options/ValidationBlueprint'
// The real application, booted in memory, reached by path: this package declares no dependency on
// `testing`, `router` or `http-core`, and declaring one is a lockfile change.
import { defineRoutes } from '../../stone-js-router/src/blueprint/KernelUtils'
import { routerBlueprint } from '../../stone-js-router/src/options/RouterBlueprint'
import { createTestApp } from '../../stone-js-testing/src/createTestApp'
import { httpCoreBlueprint } from '../../stone-js-http-core/src/options/HttpConfig'

describe('a route that names a validation schema nobody registered', () => {
  it('stops the application at startup, naming the route and the schema, not on the first request that reaches it', async () => {
    // The name is resolved by the string it is, when the route runs. The application booted, passed
    // its checks and answered a 500 to the first caller of that route, in production, with nothing
    // that connects the failure to the declaration. A name that does not resolve is knowable before
    // any request, from the blueprint alone.
    const Application = defineStoneApp({ name: 'UnknownSchema' }, [httpCoreBlueprint, routerBlueprint, validationBlueprint])
    const Routes = defineRoutes([
      [() => ({ ok: true }), { path: '/orders', method: 'POST', name: 'orders.create', validation: 'NoSuchSchema' }]
    ] as any)

    await expect(createTestApp({ modules: [Application, Routes] as any, envFile: false }))
      .rejects.toThrow(/(?=.*NoSuchSchema)(?=.*orders)/s)
  })
})

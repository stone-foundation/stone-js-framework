import { z } from 'zod'
import { defineStoneApp } from '@stone-js/core'
import { defineResource } from '../src/defineResource'
import { resourcesBlueprint } from '../src/options/ResourcesBlueprint'
// The real application, booted in memory, reached by path: this package declares no dependency on
// `testing`, `router` or `http-core`, and declaring one is a lockfile change.
import { defineRoutes } from '../../stone-js-router/src/blueprint/KernelUtils'
import { routerBlueprint } from '../../stone-js-router/src/options/RouterBlueprint'
import { createTestApp } from '../../stone-js-testing/src/createTestApp'
import { httpCoreBlueprint } from '../../stone-js-http-core/src/options/HttpConfig'

describe('a route that names a resource nobody registered', () => {
  it('stops the application at startup, naming the route, the resource and the ones that exist', async () => {
    // The name is resolved by the string it is, when the route runs. The application booted, passed
    // its checks and answered a 500 to the first caller of that route, in production, with nothing
    // that connects the failure to the declaration. A name that does not resolve is knowable before
    // any request, from the blueprint alone.
    const user = defineResource<{ id: number }>({ schema: z.object({ id: z.number() }) })
    const Application = defineStoneApp({ name: 'UnknownResource' }, [httpCoreBlueprint, routerBlueprint, resourcesBlueprint])
    const Registry = { stone: { resources: { registry: { user } } } }
    const Routes = defineRoutes([
      [() => ({ id: 1 }), { path: '/users/:id', method: 'GET', name: 'users.show', resource: 'NoSuchResource' }]
    ] as any)

    await expect(createTestApp({ modules: [Application, Registry, Routes] as any, envFile: false }))
      .rejects.toThrow(/(?=.*GET \/users\/:id)(?=.*NoSuchResource)(?=.*user)/s)
  })
})

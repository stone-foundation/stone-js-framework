import { defineStoneApp } from '@stone-js/core'
import { defineRoutes } from '../src/blueprint/KernelUtils'
import { routerBlueprint } from '../src/options/RouterBlueprint'
// The real application, booted in memory, reached by path: this package declares no dependency on
// `testing` or `http-core`, and declaring one is a lockfile change.
import { createTestApp } from '../../stone-js-testing/src/createTestApp'
import { httpCoreBlueprint } from '../../stone-js-http-core/src/options/HttpConfig'

describe('two routes declared for the same method and path', () => {
  it('stop the application from starting, naming the route, instead of failing every request', async () => {
    // The router is built lazily, on the first request, and a duplicate is found while it is built.
    // The application booted without a word, then answered a 500 to every route it had, the ones
    // that were declared once included, with the cause (`Duplicate route detected for "GET./a"`)
    // wrapped in a container error that nothing printed at startup.
    const Application = defineStoneApp({ name: 'DuplicateRoute' }, [httpCoreBlueprint, routerBlueprint])
    const Routes = defineRoutes([
      [() => ({ n: 1 }), { path: '/a', method: 'GET', name: 'a.first' }],
      [() => ({ n: 2 }), { path: '/a', method: 'GET', name: 'a.second' }],
      [() => ({ ok: true }), { path: '/healthy', method: 'GET', name: 'healthy' }]
    ] as any)

    await expect(createTestApp({ modules: [Application, Routes] as any, envFile: false }))
      .rejects.toThrow(/Duplicate route.*GET.*\/a/)
  })
})

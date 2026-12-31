import { createTestApp } from '@stone-js/testing'
import { httpCoreBlueprint, UnauthorizedError } from '@stone-js/http-core'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { defineRoutes, routerBlueprint } from '@stone-js/router'
import { openApiBlueprint } from '../src/options/OpenApiBlueprint'
import { defineConfig, defineStoneApp, IBlueprint } from '@stone-js/core'

/**
 * `stone.openapi.route`: where the contract is served, and who may read it.
 *
 * Nothing is stubbed: the kernel, the router and this module's own routes run, and each route is
 * asked the way a client asks, by sending the request.
 */

const Application = defineStoneApp({ name: 'ContractRoutes' }, [httpCoreBlueprint, routerBlueprint, openApiBlueprint])

const Routes = defineRoutes([
  [() => 'pong', { path: '/ping', method: 'GET', name: 'ping' }]
])

/** A guard of the kind any route takes: no `authorization` header, no answer. */
const requireToken = async (event: any, next: (event: any) => Promise<any>): Promise<any> => {
  if (event.getHeader('authorization') === undefined) { throw new UnauthorizedError('A token is required.') }
  return await next(event)
}

/**
 * The status a request was answered with. A handler that returns a value has not answered with a
 * response of its own: the adapter makes it a `200`. Whatever refused the request did.
 */
const status = (response: any): number => response.statusCode ?? 200

const boot = async (configure: (blueprint: IBlueprint) => void = () => {}): Promise<(url: string, headers?: Record<string, string>) => Promise<any>> => {
  const Configuration = defineConfig((blueprint: IBlueprint) => {
    blueprint.set('stone.openapi.info', { title: 'Contract', version: '1.0.0' })
    configure(blueprint)
  })
  const app = await createTestApp({ modules: [Application, Routes, Configuration], envFile: false })

  return async (url, headers) => await app.send(makeIncomingHttpEvent({ method: 'GET', url: `http://localhost:8080${url}`, headers }))
}

describe('stone.openapi.route', () => {
  it('serves the document and the explorer at /openapi.json and /docs, to anyone, when nothing is configured', async () => {
    const get = await boot()

    expect(status(await get('/openapi.json'))).toBe(200)
    expect(status(await get('/docs'))).toBe(200)
  })

  it('moves the document when it is a string, and the explorer loads it from there', async () => {
    const get = await boot((blueprint) => blueprint.set('stone.openapi.route', '/api/contract.json'))

    expect(status(await get('/api/contract.json'))).toBe(200)
    expect(status(await get('/openapi.json'))).toBe(404)
    expect((await get('/docs')).content).toContain('"/api/contract.json"')
  })

  it('moves each route on its own when it is an object, and leaves the other where it was', async () => {
    const get = await boot((blueprint) => blueprint.set('stone.openapi.route', { docs: '/reference' }))

    expect(status(await get('/reference'))).toBe(200)
    expect(status(await get('/docs'))).toBe(404)
    expect(status(await get('/openapi.json'))).toBe(200)
  })

  it('serves the document alone with docs: false', async () => {
    const get = await boot((blueprint) => blueprint.set('stone.openapi.route', { docs: false }))

    expect(status(await get('/openapi.json'))).toBe(200)
    expect(status(await get('/docs'))).toBe(404)
  })

  it('serves the explorer of a document hosted elsewhere with json: false', async () => {
    const get = await boot((blueprint) => {
      blueprint.set('stone.openapi.route', { json: false })
      blueprint.set('stone.openapi.swaggerUi', { specUrl: 'https://cdn.example.test/api.json' })
    })

    expect(status(await get('/openapi.json'))).toBe(404)
    expect((await get('/docs')).content).toContain('https://cdn.example.test/api.json')
  })

  it('refuses to start when the explorer is left with no document to show', async () => {
    // A page that loads nothing is worse than no page: the application says what to do instead.
    const failure = await boot((blueprint) => blueprint.set('stone.openapi.route', { json: false })).catch((error: Error) => error)

    expect(failure).toBeInstanceOf(Error)
    expect((failure as Error).message).toContain('stone.openapi.route.json')
    expect((failure as Error).message).toContain('stone.openapi.swaggerUi.specUrl')
  })

  describe('protecting the contract', () => {
    it('puts a guard in front of the route it is given to, as it does on any route, and leaves the other public', async () => {
      const get = await boot((blueprint) => blueprint.set('stone.openapi.route', { json: { middleware: [requireToken] } }))

      expect(status(await get('/openapi.json'))).toBe(401)
      expect(status(await get('/openapi.json', { authorization: 'Bearer t' }))).toBe(200)
      expect(status(await get('/docs'))).toBe(200)
    })

    it('keeps the path while it protects the route, and takes both routes at once', async () => {
      const guarded = { middleware: [requireToken] }
      const get = await boot((blueprint) => blueprint.set('stone.openapi.route', { json: { path: '/private/api.json', ...guarded }, docs: { path: '/private/docs', ...guarded } }))

      expect(status(await get('/private/api.json'))).toBe(401)
      expect(status(await get('/private/docs'))).toBe(401)
      expect(status(await get('/private/api.json', { authorization: 'Bearer t' }))).toBe(200)
      expect(status(await get('/private/docs', { authorization: 'Bearer t' }))).toBe(200)
    })

    it('refuses to start with `auth: true` when nothing enforces it, instead of serving the route to anybody', async () => {
      const failure = await boot((blueprint) => blueprint.set('stone.openapi.route', { json: { auth: true } })).catch((error: Error) => error)

      expect(failure).toBeInstanceOf(Error)
      expect((failure as Error).message).toContain('GET /openapi.json')
      expect((failure as Error).message).toContain('@stone-js/auth')
    })

    it('does not let the options replace what makes it the contract route', async () => {
      const get = await boot((blueprint) => blueprint.set('stone.openapi.route', {
        json: { method: 'POST', name: 'something.else', contract: true, handler: () => 'hijacked' }
      }))

      const answer = await get('/openapi.json')

      expect(status(answer)).toBe(200)
      expect(answer.json().openapi).toMatch(/^3\./)
    })
  })
})

import { createTestApp, makeIncomingEvent } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { httpCoreBlueprint, jsonHttpResponse, type OutgoingHttpResponse } from '@stone-js/http-core'
import { Auth } from '../../src/decorators/Auth'
import { authBlueprint } from '../../src/options/AuthBlueprint'
import { Authenticator } from '../../src/Authenticator'
import { defineRoutes, routerBlueprint } from '@stone-js/router'
import { defineConfig, defineStoneApp, StoneApp, type IBlueprint } from '@stone-js/core'

const SECRET = 'a-shared-secret-long-enough-for-hs256-signing-0123456789'

/** An application that is not served over HTTP: a command, a queued job, a scheduled task. */
@Auth({ secret: SECRET })
@StoneApp({ name: 'job-runner' })
class JobRunner {
  handle (): string {
    return 'handled'
  }
}

describe('an event that is not an HTTP request is not authenticated, and does not fail', () => {
  it('reaches its handler: there is no Authorization header to read, so there is nothing to verify', async () => {
    // It threw `TypeError: event.getHeader is not a function`, surfaced as "The error handler for
    // TypeError is not provided", for every command or job of an application that enabled the module.
    const app = await createTestApp({ modules: [JobRunner], envFile: false })

    const response = await app.send(makeIncomingEvent())

    expect(response.content).toBe('handled')
  })
})

describe('a 401 says how to authenticate', () => {
  const boot = async (): Promise<Awaited<ReturnType<typeof createTestApp>>> => {
    const Application = defineStoneApp({ name: 'Challenge' }, [httpCoreBlueprint, routerBlueprint, authBlueprint])
    const Configuration = defineConfig((blueprint: IBlueprint) => { blueprint.set('stone.auth.secret', SECRET) })
    const Routes = defineRoutes([{ path: '/me', method: 'GET', handler: () => jsonHttpResponse({ me: true }, 200), auth: true }])

    return await createTestApp({ modules: [Application, Routes, Configuration], envFile: false })
  }

  it('names the Bearer scheme when the caller sent nothing', async () => {
    const app = await boot()

    const response = await app.send<OutgoingHttpResponse>(makeIncomingHttpEvent({ method: 'GET', url: '/me' }))

    expect(response.statusCode).toBe(401)
    expect(response.getHeader('WWW-Authenticate')).toBe('Bearer')
  })

  it('names it when the caller sent a token that is not valid', async () => {
    const app = await boot()

    const response = await app.send<OutgoingHttpResponse>(makeIncomingHttpEvent({ method: 'GET', url: '/me', headers: { Authorization: 'Bearer not.a.jwt' } }))

    expect(response.statusCode).toBe(401)
    expect(response.getHeader('WWW-Authenticate')).toBe('Bearer')
  })

  it('does not add it to an answer that is not a 401', async () => {
    const app = await boot()
    const token = await Authenticator.create({ secret: SECRET }).sign({ sub: 'u1' })

    const response = await app.send<OutgoingHttpResponse>(makeIncomingHttpEvent({ method: 'GET', url: '/me', headers: { Authorization: `Bearer ${token}` } }))

    expect(response.statusCode ?? 200).toBe(200)
    expect(response.getHeader('WWW-Authenticate')).toBeUndefined()
  })
})

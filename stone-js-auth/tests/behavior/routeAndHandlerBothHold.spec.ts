import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { httpCoreBlueprint } from '@stone-js/http-core'
import { Protect } from '../../src/decorators/Protect'
import { authBlueprint } from '../../src/options/AuthBlueprint'
import { Authenticator } from '../../src/Authenticator'
import { Controller, defineEventHandler, defineRoutes, Get, routerBlueprint } from '@stone-js/router'
import { defineConfig, defineStoneApp, type IBlueprint } from '@stone-js/core'

const SECRET = 'a-shared-secret-long-enough-for-hs256-signing-0123456789'

const bearer = async (claims: Record<string, unknown>): Promise<Record<string, string>> => ({
  Authorization: `Bearer ${await Authenticator.create({ secret: SECRET }).sign(claims)}`
})

const Application = defineStoneApp({ name: 'RouteAndHandlerBothHold' }, [httpCoreBlueprint, routerBlueprint, authBlueprint])
const Configuration = defineConfig((blueprint: IBlueprint) => { blueprint.set('stone.auth.secret', SECRET) })

/** The method decorators are typed with the legacy signature; they are applied here the way the language does. */
type MethodDecoration = (target: Function, context: ClassMethodDecoratorContext) => void
const protect = (...args: Parameters<typeof Protect>): MethodDecoration => Protect(...args) as unknown as MethodDecoration

/** A handler that says what it requires, and is put on a route that says what it requires too. */
class Handlers {
  @protect('write')
  write (): string { return 'reached' }

  @protect()
  signedIn (): string { return 'reached' }

  @protect(['write', 'audit'])
  writeAndAudit (): string { return 'reached' }

  // Declares nothing: only the route speaks.
  plain (): string { return 'reached' }
}

/** The route holds a requirement (`admin`), the handler holds another (`@Protect('write')`). */
const imperative = defineRoutes([
  { path: '/i/write', method: 'GET', auth: 'admin', handler: defineEventHandler(Handlers, { isClass: true, action: 'write' }) },
  { path: '/i/signed-in', method: 'GET', auth: 'admin', handler: defineEventHandler(Handlers, { isClass: true, action: 'signedIn' }) },
  { path: '/i/both', method: 'GET', auth: 'admin', handler: defineEventHandler(Handlers, { isClass: true, action: 'writeAndAudit' }) },
  { path: '/i/route-only', method: 'GET', auth: 'admin', handler: defineEventHandler(Handlers, { isClass: true, action: 'plain' }) },
  { path: '/i/route-true', method: 'GET', auth: true, handler: defineEventHandler(Handlers, { isClass: true, action: 'write' }) }
])

/** The same two declarations, written as decorators on a controller. */
@Controller('/d', { auth: 'admin' })
class AdminController {
  // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
  @Get('/write') @protect('write')
  write (): string { return 'reached' }

  // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
  @Get('/signed-in') @protect()
  signedIn (): string { return 'reached' }

  // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
  @Get('/both') @protect(['write', 'audit'])
  both (): string { return 'reached' }

  // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
  @Get('/route-only')
  routeOnly (): string { return 'reached' }
}

type Paradigm = [name: string, modules: unknown[], prefix: string]

const paradigms: Paradigm[] = [
  ['defineRoutes (route `auth`, handler `@Protect`)', [Application, imperative, Configuration], '/i'],
  ['a controller (group `auth`, method `@Protect`)', [Application, AdminController, Configuration], '/d']
]

describe.each(paradigms)('what a route requires and what its handler requires both hold, declared with %s', (_name, modules, prefix) => {
  const status = async (url: string, claims?: Record<string, unknown>): Promise<number> => {
    const app = await createTestApp({ modules: modules as any[], envFile: false })
    const headers = claims === undefined ? {} : await bearer(claims)
    const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url, headers }))

    return response.statusCode ?? 200
  }

  it('refuses a caller who holds the route scope but not the handler scope', async () => {
    // The route asks `admin`, the handler asks `write`: `admin` alone used to be all that was read.
    expect(await status(`${prefix}/write`, { sub: 'u1', scope: 'admin' })).toBe(403)
  })

  it('refuses a caller who holds the handler scope but not the route scope', async () => {
    expect(await status(`${prefix}/write`, { sub: 'u1', scope: 'write' })).toBe(403)
  })

  it('admits a caller who holds both', async () => {
    expect(await status(`${prefix}/write`, { sub: 'u1', scope: 'admin write' })).toBe(200)
  })

  it('still answers 401 to an anonymous caller', async () => {
    expect(await status(`${prefix}/write`)).toBe(401)
  })

  it('adds every scope of a handler that names several to the route scope', async () => {
    expect(await status(`${prefix}/both`, { sub: 'u1', scope: 'admin write' })).toBe(403)
    expect(await status(`${prefix}/both`, { sub: 'u1', scope: 'admin write audit' })).toBe(200)
  })

  it('lets a handler that only asks to be signed in leave the route scope as it is', async () => {
    // `@Protect()` says "signed in", which the route's `admin` already implies and tightens.
    expect(await status(`${prefix}/signed-in`, { sub: 'u1', scope: 'read' })).toBe(403)
    expect(await status(`${prefix}/signed-in`, { sub: 'u1', scope: 'admin' })).toBe(200)
  })

  it('keeps holding a handler that declares nothing to the route scope', async () => {
    expect(await status(`${prefix}/route-only`, { sub: 'u1', scope: 'read' })).toBe(403)
    expect(await status(`${prefix}/route-only`, { sub: 'u1', scope: 'admin' })).toBe(200)
  })
})

describe('a route that only asks to be signed in does not loosen what its handler asks', () => {
  it('still refuses a caller without the handler scope', async () => {
    const app = await createTestApp({ modules: [Application, imperative, Configuration], envFile: false })
    const headers = await bearer({ sub: 'u1', scope: 'read' })

    const refused = await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/i/route-true', headers }))
    const admitted = await app.send(makeIncomingHttpEvent({
      method: 'GET', url: '/i/route-true', headers: await bearer({ sub: 'u1', scope: 'write' })
    }))

    expect(refused.statusCode).toBe(403)
    expect(admitted.statusCode ?? 200).toBe(200)
  })
})

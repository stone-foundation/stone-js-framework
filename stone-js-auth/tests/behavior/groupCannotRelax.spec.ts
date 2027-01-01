import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { httpCoreBlueprint } from '@stone-js/http-core'
import { authBlueprint } from '../../src/options/AuthBlueprint'
import { Authenticator } from '../../src/Authenticator'
import { Controller, defineRoutes, Get, routerBlueprint } from '@stone-js/router'
import { defineConfig, defineStoneApp, type IBlueprint } from '@stone-js/core'

const SECRET = 'a-shared-secret-long-enough-for-hs256-signing-0123456789'

const bearer = async (claims: Record<string, unknown>): Promise<Record<string, string>> => ({
  Authorization: `Bearer ${await Authenticator.create({ secret: SECRET }).sign(claims)}`
})

const Application = defineStoneApp({ name: 'GroupCannotRelax' }, [httpCoreBlueprint, routerBlueprint, authBlueprint])
const Configuration = defineConfig((blueprint: IBlueprint) => { blueprint.set('stone.auth.secret', SECRET) })

const handler = (): string => 'reached'

/** The group states a requirement; each route inside it says something about auth of its own. */
const imperative = defineRoutes([
  {
    path: '/admin',
    auth: 'admin',
    children: [
      { path: '/open', method: 'GET', handler, auth: true },
      { path: '/plain', method: 'GET', handler },
      { path: '/write', method: 'GET', handler, auth: 'write' },
      { path: '/both', method: 'GET', handler, auth: ['write', 'audit'] }
    ]
  },
  { path: '/signed-in', auth: true, children: [{ path: '/audit', method: 'GET', handler, auth: 'audit' }] }
])

/** The same declarations, written as decorators on a controller. */
@Controller('/staff', { auth: 'admin' })
class StaffController {
  // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
  @Get('/open', { auth: true })
  open (): string { return 'reached' }

  // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
  @Get('/plain')
  plain (): string { return 'reached' }

  // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
  @Get('/write', { auth: 'write' })
  write (): string { return 'reached' }
}

type Paradigm = [name: string, modules: unknown[], prefix: string]

const paradigms: Paradigm[] = [
  ['defineRoutes', [Application, imperative, Configuration], '/admin'],
  ['decorators on a controller', [Application, StaffController, Configuration], '/staff']
]

describe.each(paradigms)('a group requirement, declared with %s, cannot be relaxed by a route inside it', (_name, modules, prefix) => {
  const status = async (url: string, claims?: Record<string, unknown>): Promise<number> => {
    const app = await createTestApp({ modules: modules as any[], envFile: false })
    const headers = claims === undefined ? {} : await bearer(claims)
    const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url, headers }))

    return response.statusCode ?? 200
  }

  it('refuses a caller without the group scope on a route that only asks to be signed in', async () => {
    // The route says `auth: true`. It cannot turn "admin" into "any signed-in caller".
    expect(await status(`${prefix}/open`, { sub: 'u1', scope: 'read' })).toBe(403)
  })

  it('admits a caller who holds the group scope on that route', async () => {
    expect(await status(`${prefix}/open`, { sub: 'u1', scope: 'admin' })).toBe(200)
  })

  it('still refuses an anonymous caller with 401', async () => {
    expect(await status(`${prefix}/open`)).toBe(401)
  })

  it('keeps holding a route that says nothing to the group requirement', async () => {
    expect(await status(`${prefix}/plain`, { sub: 'u1', scope: 'read' })).toBe(403)
    expect(await status(`${prefix}/plain`, { sub: 'u1', scope: 'admin' })).toBe(200)
  })

  it('adds the route scopes to the group scopes instead of replacing them', async () => {
    expect(await status(`${prefix}/write`, { sub: 'u1', scope: 'write' })).toBe(403)
    expect(await status(`${prefix}/write`, { sub: 'u1', scope: 'admin' })).toBe(403)
    expect(await status(`${prefix}/write`, { sub: 'u1', scope: 'admin write' })).toBe(200)
  })
})

describe('the same rule, with a list of scopes and with a group that only asks to be signed in', () => {
  const status = async (url: string, claims?: Record<string, unknown>): Promise<number> => {
    const app = await createTestApp({ modules: [Application, imperative, Configuration], envFile: false })
    const headers = claims === undefined ? {} : await bearer(claims)

    return (await app.send(makeIncomingHttpEvent({ method: 'GET', url, headers }))).statusCode ?? 200
  }

  it('requires every scope of the group and of the route', async () => {
    expect(await status('/admin/both', { sub: 'u1', scope: 'write audit' })).toBe(403)
    expect(await status('/admin/both', { sub: 'u1', scope: 'admin write audit' })).toBe(200)
  })

  it('a group that asks to be signed in adds the route scope on top', async () => {
    expect(await status('/signed-in/audit', { sub: 'u1', scope: 'read' })).toBe(403)
    expect(await status('/signed-in/audit', { sub: 'u1', scope: 'audit' })).toBe(200)
    expect(await status('/signed-in/audit')).toBe(401)
  })
})

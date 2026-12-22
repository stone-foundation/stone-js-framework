import { Authz } from '../src/decorators/Authz'
import { authzBlueprint } from '../src/options/AuthzBlueprint'
import { defineAbility } from '../src/casl'
import { Auth, Authenticator, authBlueprint } from '@stone-js/auth'
import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { httpCoreBlueprint } from '@stone-js/http-core'
import { defineConfig, defineStoneApp, IBlueprint, StoneApp } from '@stone-js/core'
import { defineRoutes, Delete, EventHandler, Routing, routerBlueprint } from '@stone-js/router'

/**
 * The two kernel middleware these modules add are enabled in whatever order the application writes
 * them: `@Auth` above or below `@Authz`, `authBlueprint` before or after `authzBlueprint`. The ability
 * is built from the caller, so building it before the caller is known gives every request, an
 * administrator's included, the ability of an anonymous one: a `403` for everybody.
 *
 * Every application here is a real one (the kernel, the router, the two modules), and every request is
 * answered by the real middleware, so what is asserted is what a caller sees.
 */

const SECRET = 'a-shared-secret-long-enough-for-hs256-signing-0123456789'

const resolveAbility = (user: any): any => defineAbility((can) => {
  if (user?.role === 'admin') { can('manage', 'all') }
})

const Configuration = defineConfig((blueprint: IBlueprint) => {
  blueprint.set('stone.auth.secret', SECRET)
  blueprint.set('stone.authz.resolveAbility', resolveAbility)
})

const Routes = defineRoutes([
  [() => 'deleted', { path: '/tasks/:id', method: 'DELETE', auth: true, authz: { action: 'delete', subject: 'Task' } }]
])

@EventHandler('/notes')
class NotesController {
  // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
  @Delete('/:id', { auth: true, authz: { action: 'delete', subject: 'Task' } })
  remove (): string { return 'deleted' }
}

@Routing()
@Authz({ resolveAbility })
@Auth({ secret: SECRET })
@StoneApp({ name: 'authz-written-above-auth' })
class AuthzWrittenAboveAuth {}

@Routing()
@Auth({ secret: SECRET })
@Authz({ resolveAbility })
@StoneApp({ name: 'auth-written-above-authz' })
class AuthWrittenAboveAuthz {}

const applications: Array<[string, unknown[], string]> = [
  ['@Authz written above @Auth', [AuthzWrittenAboveAuth, NotesController], '/notes'],
  ['@Auth written above @Authz', [AuthWrittenAboveAuthz, NotesController], '/notes'],
  [
    'authBlueprint listed before authzBlueprint',
    [defineStoneApp({ name: 'auth-first' }, [routerBlueprint, authBlueprint, authzBlueprint]), Configuration, Routes],
    '/tasks'
  ],
  [
    'authzBlueprint listed before authBlueprint',
    [defineStoneApp({ name: 'authz-first' }, [routerBlueprint, authzBlueprint, authBlueprint]), Configuration, Routes],
    '/tasks'
  ]
]

const tokenFor = async (claims: Record<string, unknown>): Promise<Record<string, string>> => ({
  Authorization: `Bearer ${await Authenticator.create({ secret: SECRET }).sign(claims)}`
})

describe.each(applications)('%s', (_label, modules, prefix) => {
  const send = async (headers?: Record<string, string>): Promise<any> => {
    const app = await createTestApp({ envFile: false, modules: [httpCoreBlueprint, ...modules] as any })
    return await app.send(makeIncomingHttpEvent({ method: 'DELETE', url: `${prefix}/1`, headers }))
  }

  it('serves an administrator, whose ability is built from who the token says they are', async () => {
    const response = await send(await tokenFor({ sub: 'root', role: 'admin' }))

    expect(response.content).toBe('deleted')
  })

  it('still refuses a caller who may not, with a 403', async () => {
    const response = await send(await tokenFor({ sub: 'ada', role: 'reader' }))

    expect(response.statusCode).toBe(403)
  })

  it('still refuses an anonymous caller, with a 401', async () => {
    const response = await send()

    expect(response.statusCode).toBe(401)
  })
})

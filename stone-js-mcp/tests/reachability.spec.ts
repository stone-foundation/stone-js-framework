import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { mcpBlueprint } from '../src/options/McpBlueprint'
import { Authenticator, authBlueprint } from '@stone-js/auth'
import { authzBlueprint, defineAbility } from '@stone-js/authz'
import { defineConfig, defineStoneApp, IBlueprint } from '@stone-js/core'
import { httpCoreBlueprint } from '@stone-js/http-core'
import { defineRoutes, routerBlueprint } from '@stone-js/router'

const SECRET = 'a-shared-secret-long-enough-for-hs256-signing-0123456789'

type Send = (method: string, url: string, body?: Record<string, unknown>, headers?: Record<string, string>) => Promise<any>

/** What a handler answers, so a call that was served is told apart from one that was refused. */
const served = (name: string) => () => ({ served: name })

/**
 * A real application: the kernel, the router, `@stone-js/auth`, `@stone-js/authz` and the MCP module.
 *
 * Every tool is guarded the way an application guards a route, by what the route declares:
 *
 * - `read-public` declares nothing.
 * - `read-secret` requires a signed-in caller.
 * - `read-admin` requires the `admin` scope.
 * - `read-notes` is behind a policy that refuses a suspended account, and takes no argument.
 * - `read-note` is behind the same policy, but takes an `id`: what a policy reads may be that argument.
 * - `read-reports` requires an ability, which only a reporter holds.
 */
const bootApplication = async (config: Record<string, unknown> = {}): Promise<Send> => {
  const Application = defineStoneApp({ name: 'McpReachability' }, [
    httpCoreBlueprint, routerBlueprint, authBlueprint, authzBlueprint, mcpBlueprint
  ])

  const Routes = defineRoutes([
    [served('public'),
      { path: '/public', method: 'GET', name: 'public', mcp: { name: 'read-public', description: 'Open to anybody.' } }],
    [served('secret'),
      { path: '/secret', method: 'GET', name: 'secret', auth: true, mcp: { name: 'read-secret', description: 'Needs a signed-in caller.' } }],
    [served('admin'),
      { path: '/admin', method: 'GET', name: 'admin', auth: 'admin', mcp: { name: 'read-admin', description: 'Needs the admin scope.' } }],
    [served('notes'),
      { path: '/notes', method: 'GET', name: 'notes', authz: 'not-suspended', mcp: { name: 'read-notes', description: 'Closed to a suspended account.' } }],
    [served('note'),
      { path: '/notes/:id', method: 'GET', name: 'note', authz: 'not-suspended', mcp: { name: 'read-note', description: 'One note, by id.' } }],
    [served('reports'),
      { path: '/reports', method: 'GET', name: 'reports', authz: { action: 'read', subject: 'Report' }, mcp: { name: 'read-reports', description: 'Needs the reports ability.' } }]
  ])

  const Configuration = defineConfig((blueprint: IBlueprint) => {
    blueprint.set('stone.auth.secret', SECRET)
    // A policy that refuses by identity, the ordinary way to suspend an account without touching its token.
    blueprint.add('stone.authz.policies', {
      'not-suspended': { authorize: (event: any) => event.getMetadataValue('auth')?.sub !== 'suspended-user' }
    })
    blueprint.set('stone.authz.resolveAbility', (user: any) => defineAbility((can) => {
      if (user?.role === 'reporter') { can('read', 'Report') }
    }))
    if (Object.keys(config).length > 0) { blueprint.set('stone.mcp', config) }
  })

  const app = await createTestApp({ modules: [Application, Routes, Configuration], envFile: false })

  return async (method, url, body, headers = {}) => await app.send(makeIncomingHttpEvent({ method, url, body, headers }))
}

/** The callers an application meets, each with the bearer that makes them who they are. */
const callers = async (): Promise<Record<'anonymous' | 'member' | 'suspended' | 'reporter' | 'admin', Record<string, string>>> => {
  const authenticator = Authenticator.create({ secret: SECRET })
  const bearer = async (claims: Record<string, unknown>): Promise<Record<string, string>> => (
    { Authorization: `Bearer ${await authenticator.sign(claims)}` }
  )

  return {
    anonymous: {},
    member: await bearer({ sub: 'member-1' }),
    suspended: await bearer({ sub: 'suspended-user' }),
    reporter: await bearer({ sub: 'reporter-1', role: 'reporter' }),
    admin: await bearer({ sub: 'admin-1', scope: 'admin' })
  }
}

const listed = async (send: Send, headers: Record<string, string>): Promise<string[]> => {
  const response = await send('POST', '/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/list' }, headers)

  return (response.json().result.tools as Array<{ name: string }>).map((tool) => tool.name)
}

const called = async (send: Send, name: string, headers: Record<string, string>): Promise<{ isError: boolean, text: string }> => {
  const response = await send('POST', '/mcp', {
    jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: name === 'read-note' ? { id: '7' } : {} }
  }, headers)
  const { result } = response.json()

  return { isError: result.isError === true, text: String(result.content[0].text) }
}

describe('tools/list shows the tools the caller can reach', () => {
  it('lists an anonymous caller only what needs no signed-in caller', async () => {
    const send = await bootApplication()
    const { anonymous } = await callers()

    const names = await listed(send, anonymous)

    // The tool that needs a signed-in caller, the scope and the ability are not on the list.
    expect.soft(names, 'an anonymous caller was shown a tool behind `auth`').not.toContain('read-secret')
    expect.soft(names, 'an anonymous caller was shown a tool behind a scope').not.toContain('read-admin')
    expect.soft(names, 'an anonymous caller was shown a tool behind an ability').not.toContain('read-reports')

    // What it can reach is still there, and what the call itself would decide is left to the call.
    expect(names).toContain('read-public')
    expect(names).toContain('read-notes')
    expect(names).toContain('read-note')
  })

  it('lists a signed-in caller what its credentials reach, and nothing it lacks', async () => {
    const send = await bootApplication()
    const { member, reporter, admin } = await callers()

    expect(await listed(send, member)).toEqual(['read-public', 'read-secret', 'read-notes', 'read-note'])
    expect(await listed(send, reporter)).toEqual(['read-public', 'read-secret', 'read-notes', 'read-note', 'read-reports'])
    expect(await listed(send, admin)).toEqual(['read-public', 'read-secret', 'read-admin', 'read-notes', 'read-note'])
  })

  it('leaves out a tool whose policy refuses the caller, unless the policy may read the arguments', async () => {
    const send = await bootApplication()
    const { suspended } = await callers()

    const names = await listed(send, suspended)

    // `read-notes` takes no argument, so its policy decides on what it already has: the caller.
    expect.soft(names, 'a suspended account was shown a tool its policy refuses').not.toContain('read-notes')
    // `read-note` takes an `id`, which its policy may read, so only the call can decide.
    expect(names).toContain('read-note')
    expect(names).toContain('read-secret')
  })

  it('still refuses the call to a tool that is not listed, as before', async () => {
    const send = await bootApplication()
    const { anonymous, member, suspended } = await callers()

    const secret = await called(send, 'read-secret', anonymous)
    expect(secret.isError, `read-secret answered "${secret.text}" to an anonymous caller`).toBe(true)
    expect(secret.text).toContain('Authentication required')

    const notes = await called(send, 'read-notes', suspended)
    expect(notes.isError, `read-notes answered "${notes.text}" to a suspended account`).toBe(true)

    // The same calls, made by a caller who may, are served: nothing here got stricter than the route.
    expect((await called(send, 'read-secret', member)).text).toContain('"served":"secret"')
    expect((await called(send, 'read-notes', member)).text).toContain('"served":"notes"')

    // A tool left on the list because its policy may read the arguments is refused by the call,
    // which is where that policy is decided.
    const note = await called(send, 'read-note', suspended)
    expect(note.isError, `read-note answered "${note.text}" to a suspended account`).toBe(true)
    expect(note.text).toContain("The policy 'not-suspended' denied this request")
  })
})

describe('the application has the last word on what is listed', () => {
  it('removes a tool the filter refuses, and hands the filter the caller who asked', async () => {
    const seen: Array<{ tool: string, caller: unknown }> = []
    const send = await bootApplication({
      filter: (tool: { name: string }, _route: unknown, event: any) => {
        seen.push({ tool: tool.name, caller: event?.getMetadataValue?.('auth')?.sub })
        return !(tool.name === 'read-public' && event?.getMetadataValue?.('auth')?.sub !== 'member-1')
      }
    })
    const { anonymous, member } = await callers()

    expect.soft(await listed(send, anonymous), 'the filter was not asked who the caller is').not.toContain('read-public')
    expect(await listed(send, member)).toContain('read-public')
    expect(seen.some(({ caller }) => caller === 'member-1')).toBe(true)
  })

  it('can only remove: a filter that keeps everything does not bring back what the caller cannot reach', async () => {
    const send = await bootApplication({ filter: () => true })
    const { anonymous } = await callers()

    expect(await listed(send, anonymous)).not.toContain('read-secret')
  })

  it('may answer later: a filter that returns a promise is awaited', async () => {
    const send = await bootApplication({ filter: async (tool: { name: string }) => tool.name !== 'read-public' })
    const { member } = await callers()

    expect(await listed(send, member)).not.toContain('read-public')
  })
})

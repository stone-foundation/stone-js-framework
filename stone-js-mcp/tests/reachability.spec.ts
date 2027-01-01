import ts from 'typescript'
import { readFileSync } from 'node:fs'
import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { mcpBlueprint } from '../src/options/McpBlueprint'
import { Tool } from '../src/decorators/Tool'
import { Authenticator, Protect, authBlueprint } from '@stone-js/auth'
import { Can, authzBlueprint, defineAbility } from '@stone-js/authz'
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
const bootApplication = async (
  config: Record<string, unknown> = {},
  more: { routes?: any[], policies?: Record<string, unknown>, modules?: any[], enforcedElsewhere?: string[] } = {}
): Promise<Send> => {
  const Application = defineStoneApp({ name: 'McpReachability' }, [
    httpCoreBlueprint, routerBlueprint, ...(more.modules ?? [authBlueprint, authzBlueprint]), mcpBlueprint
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
      { path: '/reports', method: 'GET', name: 'reports', authz: { action: 'read', subject: 'Report' }, mcp: { name: 'read-reports', description: 'Needs the reports ability.' } }],
    ...(more.routes ?? [])
  ])

  const Configuration = defineConfig((blueprint: IBlueprint) => {
    blueprint.set('stone.auth.secret', SECRET)
    // A policy that refuses by identity, the ordinary way to suspend an account without touching its token.
    blueprint.add('stone.authz.policies', {
      'not-suspended': { authorize: (event: any) => event.getMetadataValue('auth')?.sub !== 'suspended-user' },
      ...more.policies
    })
    blueprint.set('stone.authz.resolveAbility', (user: any) => defineAbility((can) => {
      if (user?.role === 'reporter') { can('read', 'Report') }
    }))
    // What a gateway in front of the application enforces, said so the router does not refuse the route.
    if (more.enforcedElsewhere !== undefined) { blueprint.add('stone.router.enforcedOptions', more.enforcedElsewhere) }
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

describe('a guard is asked wherever the route declared it', () => {
  /** A controller that declares its guards on the handler, with `@Protect` and `@Can`, rather than on the route. */
  class Controller {
    // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
    @Tool({ name: 'handler-secret', description: 'Declared on the handler: needs a signed-in caller.' })
    // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
    @Protect()
    secret (): object { return { served: 'handler-secret' } }

    // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
    @Tool({ name: 'handler-notes', description: 'Declared on the handler: closed to a suspended account.' })
    // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
    @Can('not-suspended')
    notes (): object { return { served: 'handler-notes' } }
  }

  const handlerRoutes = [
    [Controller, { isClass: true, action: 'secret', path: '/handler-secret', method: 'GET', name: 'handler-secret' }],
    [Controller, { isClass: true, action: 'notes', path: '/handler-notes', method: 'GET', name: 'handler-notes' }]
  ]

  it('reads `@Protect` and `@Can` on the handler as it reads the route options', async () => {
    const send = await bootApplication({}, { routes: handlerRoutes })
    const { anonymous, member, suspended } = await callers()

    expect.soft(await listed(send, anonymous), 'an anonymous caller was shown a tool behind `@Protect`').not.toContain('handler-secret')
    expect.soft(await listed(send, suspended), 'a suspended account was shown a tool behind `@Can`').not.toContain('handler-notes')

    expect(await listed(send, member)).toEqual(expect.arrayContaining(['handler-secret', 'handler-notes']))
    expect(await listed(send, anonymous)).toContain('handler-notes')
  })

  it('does not hide what the route does not enforce', async () => {
    // `auth: true` on a route means something only where `@stone-js/auth` is enabled. Without it the
    // route serves anybody, so a list that hid the tool would hide a tool the call would serve.
    // The router stops an application that declares what nothing enforces, unless it says that something
    // outside the application does (a gateway): that is the application this test boots.
    const send = await bootApplication({}, { modules: [], enforcedElsewhere: ['auth', 'authz'] })
    const { anonymous } = await callers()

    expect(await listed(send, anonymous)).toContain('read-secret')
    expect((await called(send, 'read-secret', anonymous)).text).toContain('"served":"secret"')
  })

  it('keeps a tool listed when its guard fails rather than answers, and lets the call say that it failed', async () => {
    // A policy that throws says nothing about the caller. Hiding the tool on it would make a store
    // outage look like a revoked permission, and no agent would ever see the tool come back.
    const send = await bootApplication({}, {
      routes: [[served('flaky'), { path: '/flaky', method: 'GET', name: 'flaky', authz: 'flaky', mcp: { name: 'read-flaky', description: 'Behind a policy that is down.' } }]],
      policies: { flaky: { authorize: () => { throw new Error('policy store is down') } } }
    })
    const { member } = await callers()

    expect(await listed(send, member)).toContain('read-flaky')

    // The call fails and says so, and nothing more: what the outage said is for the log, not for a caller.
    const call = await called(send, 'read-flaky', member)
    expect(call.isError).toBe(true)
    expect(call.text).toBe('The tool failed.')
  })

  it('leaves everything listed when the router cannot say which guards stand in front of a tool', async () => {
    const { McpToolRegistry } = await import('../src/McpToolRegistry')

    const route = { getOption: (key: string) => ({ path: '/secret', method: 'GET', name: 'secret', auth: true, mcp: 'read-secret' } as Record<string, unknown>)[key] }
    const registry = new McpToolRegistry({
      blueprint: { get: (_key: string, fallback?: unknown) => fallback } as any,
      container: {
        has: (key: unknown) => key === 'router',
        make: () => ({ getRoutes: () => ({ getRoutes: () => [route] }), dispatch: async () => undefined })
      } as any
    })

    const tools = await registry.tools()

    expect(await registry.reachableBy(tools, () => { throw new Error('nothing to ask, so nothing is built') })).toEqual(tools)
  })
})

describe('when the guards\' packages are not installed', () => {
  it('lists every declared tool, because nothing a route declares can be asked', async () => {
    vi.resetModules()
    vi.doMock('@stone-js/auth', () => { throw new Error('not installed') })
    vi.doMock('@stone-js/authz', () => { throw new Error('not installed') })

    const { McpToolRegistry } = await import('../src/McpToolRegistry')

    const route = { getOption: (key: string) => ({ path: '/secret', method: 'GET', name: 'secret', auth: true, mcp: 'read-secret' } as Record<string, unknown>)[key] }
    const registry = new McpToolRegistry({
      blueprint: { get: (_key: string, fallback?: unknown) => fallback } as any,
      container: {
        has: (key: unknown) => key === 'router',
        make: () => ({ getRoutes: () => ({ getRoutes: () => [route] }), dispatch: async () => undefined, gatherRouteMiddleware: () => [] })
      } as any
    })

    const tools = await registry.tools()

    expect(await registry.reachableBy(tools, () => { throw new Error('nothing to ask, so nothing is built') })).toEqual(tools)

    vi.doUnmock('@stone-js/auth')
    vi.doUnmock('@stone-js/authz')
    vi.resetModules()
  })
})

describe('what the README shows', () => {
  /** The README's own `filter` example, transpiled and run as the configuration it presents. */
  const readmeConfiguration = (): Record<string, unknown> => {
    const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8')
    const example = [...readme.matchAll(/```ts\n([\s\S]*?)```/g)].map(([, code]) => code).find((code) => code.includes('filter:'))

    expect(example, 'the README has no `filter` example').toBeDefined()

    const javascript = ts.transpileModule(example as string, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText
    const written: Record<string, unknown> = {}

    // eslint-disable-next-line @typescript-eslint/no-implied-eval
    new Function('blueprint', javascript)({ set: (key: string, value: unknown) => { written[key] = value } })

    return written['stone.mcp'] as Record<string, unknown>
  }

  it('narrows the list to staff for the tools it names, as written', async () => {
    const staff = { Authorization: `Bearer ${await Authenticator.create({ secret: SECRET }).sign({ sub: 'staff-1', role: 'staff' })}` }
    const send = await bootApplication(readmeConfiguration(), {
      routes: [[served('export'), { path: '/export', method: 'GET', name: 'export', mcp: { name: 'admin-export', description: 'Export everything.' } }]]
    })
    const { member } = await callers()

    expect(await listed(send, member)).not.toContain('admin-export')
    expect(await listed(send, staff)).toContain('admin-export')
  })
})

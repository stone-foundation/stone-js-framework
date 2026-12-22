import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { mcpBlueprint } from '../src/options/McpBlueprint'
import { Authenticator, authBlueprint } from '@stone-js/auth'
import { authzBlueprint } from '@stone-js/authz'
import { defineConfig, defineStoneApp, IBlueprint } from '@stone-js/core'
import { httpCoreBlueprint } from '@stone-js/http-core'
import { defineRoutes, routerBlueprint } from '@stone-js/router'

const SECRET = 'a-shared-secret-long-enough-for-hs256-signing-0123456789'

/** What a handler can learn about who is calling, read the way a handler reads it. */
const principalOf = (event: any): Record<string, unknown> => ({
  user: event.getUser() ?? null,
  claims: event.getMetadataValue('auth') ?? null
})

/** A real application: the kernel, the router, `@stone-js/auth`, `@stone-js/authz` and the MCP module. */
const bootApplication = async (): Promise<{ send: (method: string, url: string, body?: Record<string, unknown>, headers?: Record<string, string>) => Promise<any> }> => {
  const Application = defineStoneApp({ name: 'McpAuthentication' }, [
    httpCoreBlueprint, routerBlueprint, authBlueprint, authzBlueprint, mcpBlueprint
  ])

  const Routes = defineRoutes([
    [(event: any) => ({ ...principalOf(event), secret: 42 }),
      { path: '/secret', method: 'GET', name: 'secret', auth: true, mcp: { name: 'read-secret', description: 'Needs a signed-in caller.' } }],
    [(event: any) => ({ ...principalOf(event), reached: true }),
      { path: '/notes', method: 'GET', name: 'notes', authz: 'not-suspended', mcp: { name: 'read-notes', description: 'Closed to a suspended account.' } }]
  ])

  const Configuration = defineConfig((blueprint: IBlueprint) => {
    blueprint.set('stone.auth.secret', SECRET)
    // A policy that refuses by identity, the ordinary way to suspend an account without touching its token.
    blueprint.add('stone.authz.policies', {
      'not-suspended': { authorize: (event: any) => event.getMetadataValue('auth')?.sub !== 'suspended-user' }
    })
  })

  const app = await createTestApp({ modules: [Application, Routes, Configuration], envFile: false })

  return {
    send: async (method, url, body, headers = {}) => await app.send(makeIncomingHttpEvent({ method, url, body, headers }))
  }
}

describe('a tool call is made by the principal who made the request', () => {
  it('keeps the caller identity, so a route that requires it answers and a policy that refuses it still refuses', async () => {
    const authenticator = Authenticator.create({ secret: SECRET })
    const member = { Authorization: `Bearer ${await authenticator.sign({ sub: 'member-1' })}` }
    const suspended = { Authorization: `Bearer ${await authenticator.sign({ sub: 'suspended-user' })}` }

    const app = await bootApplication()

    const callTool = async (name: string, headers: Record<string, string>): Promise<{ isError: boolean, text: string }> => {
      const response = await app.send('POST', '/mcp', {
        jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: {} }
      }, headers)

      const { result } = response.json()

      return { isError: result.isError === true, text: String(result.content[0].text) }
    }

    // The baseline, over HTTP, with the very same tokens: the member is let in, the suspended account is refused.
    expect((await app.send('GET', '/secret', undefined, member)).json()).toMatchObject({ secret: 42, claims: { sub: 'member-1' } })
    expect((await app.send('GET', '/notes', undefined, suspended)).statusCode).toBe(403)

    // The same callers, through the agent endpoint. The bearer reaches the route, so the route
    // authenticates it, and nothing that denied the suspended account over HTTP forgets who it is.
    const secret = await callTool('read-secret', member)
    expect.soft(secret.isError, `read-secret answered "${secret.text}" to a caller who sent a valid token`).toBe(false)
    expect.soft(secret.text, 'read-secret did not see the caller who made the request').toContain('"sub":"member-1"')

    const notes = await callTool('read-notes', suspended)
    expect.soft(notes.isError, `read-notes was served to a suspended account: ${notes.text}`).toBe(true)
  })
})

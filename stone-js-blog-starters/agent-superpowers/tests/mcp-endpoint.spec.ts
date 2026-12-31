import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { createTestApp, TestClient } from '@stone-js/testing'

/**
 * The other direction: the app as tools for an agent that USES it (`@stone-js/mcp`).
 *
 * The endpoint speaks JSON-RPC over HTTP, so a test is a POST to `/mcp` through the real kernel. A
 * tool call is dispatched to its route as a request, which is why the same store, the same domain
 * rules and the same ids answer here and on `/tasks`.
 */
describe('The /mcp endpoint', () => {
  const rpc = async (app: TestClient, method: string, params?: Record<string, unknown>): Promise<{ status: number | undefined, body: any }> => {
    const response = await app.send(makeIncomingHttpEvent({
      method: 'POST',
      url: '/mcp',
      body: { jsonrpc: '2.0', id: 1, method, ...(params !== undefined ? { params } : {}) }
    }))

    return { status: response.statusCode, body: response.json<any>() }
  }

  const text = (result: { content: Array<{ text: string }> }): any => JSON.parse(result.content[0].text)

  it('lists the two routes that said `mcp`, and only those', async () => {
    const app = await createTestApp()

    const { status, body } = await rpc(app, 'tools/list')

    expect(status).toBe(200)
    expect(body.result.tools.map((tool: { name: string }) => tool.name).sort()).toEqual(['create-task', 'list-tasks'])
  })

  it('describes create-task with the title it needs', async () => {
    const app = await createTestApp()

    const { body } = await rpc(app, 'tools/list')
    const tool = body.result.tools.find((candidate: { name: string }) => candidate.name === 'create-task')

    expect(tool.description).toBe('Add a task. The title is 1 to 120 characters.')
    expect(tool.inputSchema).toMatchObject({ type: 'object', required: ['title'], properties: { title: { type: 'string' } } })
  })

  it('creates a task through the tool and sees it on the REST route', async () => {
    const app = await createTestApp()

    const created = await rpc(app, 'tools/call', { name: 'create-task', arguments: { title: 'Asked by an agent' } })
    const viaHttp = await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/tasks' }))
    const viaTool = await rpc(app, 'tools/call', { name: 'list-tasks', arguments: {} })

    expect(created.body.result.isError).toBeUndefined()
    expect(text(created.body.result)).toMatchObject({ title: 'Asked by an agent' })
    expect(viaHttp.json()).toContainEqual(text(created.body.result))
    expect(text(viaTool.body.result)).toContainEqual(text(created.body.result))
  })

  it('answers a refused title as a failed tool result the agent can read', async () => {
    const app = await createTestApp()

    const { status, body } = await rpc(app, 'tools/call', { name: 'create-task', arguments: { title: '' } })

    expect(status).toBe(200)
    expect(body.result.isError).toBe(true)
    expect(body.result.content[0].text).toBe('A task needs a title of 1 to 120 characters.')
  })

  it('answers a tool that does not exist with a protocol error', async () => {
    const app = await createTestApp()

    const { body } = await rpc(app, 'tools/call', { name: 'delete-everything', arguments: {} })

    expect(body.error.message).toContain('Unknown tool')
  })
})

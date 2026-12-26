import { z } from 'zod'
import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { mcpBlueprint } from '../src/options/McpBlueprint'
import { httpCoreBlueprint } from '@stone-js/http-core'
import { defineStoneApp } from '@stone-js/core'
import { defineRoutes, routerBlueprint } from '@stone-js/router'
import { validationBlueprint } from '../../stone-js-validation/src/options/ValidationBlueprint'

/** What a report asks of its caller: a currency, and optionally a period. */
const ReportQuery = z.object({ currency: z.string(), period: z.string().optional() })

/** A schema class, the declarative shape: `rules()` answers a map from a source to its schema. */
class ReportSchema {
  rules (): Record<string, unknown> { return { query: ReportQuery } }
}

const toolsOf = async (validation: unknown): Promise<any[]> => {
  // The module that reads `validation` is enabled, as in an application that declares it on a route.
  const Application = defineStoneApp({ name: 'McpInputSchema' }, [httpCoreBlueprint, routerBlueprint, mcpBlueprint, validationBlueprint])
  const Routes = defineRoutes([
    [() => ({ ok: true }), {
      path: '/orgs/:orgCode/report',
      method: 'GET',
      name: 'report',
      validation,
      mcp: { name: 'report', description: 'A report for an organisation.' }
    }]
  ])
  const app = await createTestApp({ modules: [Application, Routes], envFile: false })
  const response: any = await app.send(makeIncomingHttpEvent({
    method: 'POST',
    url: '/mcp',
    body: { jsonrpc: '2.0', id: 1, method: 'tools/list' },
    headers: { accept: 'application/json' }
  }))

  return response.json().result.tools
}

describe('the arguments a tool announces, for a route that validates its query', () => {
  it.each([
    ['a schema per source', { query: ReportQuery }],
    ['a schema class whose rules() answers a map of sources', ReportSchema]
  ])('lists the query fields next to the path parameters, for %s', async (_label, validation) => {
    // An agent only knows what `tools/list` says. A report that needs a currency was announced with
    // its path parameter alone, so the agent called it without one and was told "The given data
    // failed validation." with no field name.
    const [tool] = await toolsOf(validation)

    expect(Object.keys(tool.inputSchema.properties).sort()).toEqual(['currency', 'orgCode', 'period'])
    expect(tool.inputSchema.required.sort()).toEqual(['currency', 'orgCode'])
  })
})

/** What a call to a report carries in its body, next to the organisation in the path. */
const ReportBody = z.object({ title: z.string(), draft: z.boolean().optional() })

/** What the path parameter is validated as, which says more about it than the path does. */
const OrgParams = z.object({ orgCode: z.string().min(3) })

/** A real application: the router, the MCP endpoint and the validation of what a route declares. */
const appWith = async (method: 'GET' | 'POST', validation: unknown): Promise<any> => {
  const Application = defineStoneApp({ name: 'McpArguments' }, [httpCoreBlueprint, routerBlueprint, mcpBlueprint, validationBlueprint])
  const Routes = defineRoutes([
    [(event: any) => ({ query: event.getMetadataValue('validatedQuery'), body: event.getMetadataValue('validatedBody') }), {
      path: '/orgs/:orgCode/report',
      method,
      name: 'report',
      validation,
      mcp: { name: 'report', description: 'A report for an organisation.' }
    }]
  ])

  return await createTestApp({ modules: [Application, Routes], envFile: false })
}

const rpc = async (app: any, message: Record<string, unknown>): Promise<any> => {
  const response: any = await app.send(makeIncomingHttpEvent({
    method: 'POST',
    url: '/mcp',
    body: { jsonrpc: '2.0', id: 1, ...message },
    headers: { accept: 'application/json' }
  }))

  return response.json().result
}

describe('the arguments a tool announces are the ones its route reads', () => {
  it('announces the fields of a body validated through a map of sources, next to the path parameters', async () => {
    // `{ body: Schema }` and a bare `Schema` say the same thing. Only the bare one was understood: the
    // map form announced the path parameter and no body field, so an agent could not create anything.
    const app = await appWith('POST', { body: ReportBody })

    const [tool] = (await rpc(app, { method: 'tools/list' })).tools

    expect(Object.keys(tool.inputSchema.properties).sort()).toEqual(['draft', 'orgCode', 'title'])
    expect(tool.inputSchema.required.sort()).toEqual(['orgCode', 'title'])
  })

  it('announces the path parameters of a route whose validation is a bare schema, which is its body', async () => {
    // A bare schema was announced as the body alone, so the agent was never told which organisation
    // the call is about, and the route then failed to match.
    const app = await appWith('POST', ReportBody)

    const [tool] = (await rpc(app, { method: 'tools/list' })).tools

    expect(Object.keys(tool.inputSchema.properties).sort()).toEqual(['draft', 'orgCode', 'title'])
    expect(tool.inputSchema.required.sort()).toEqual(['orgCode', 'title'])
  })

  it('leaves out a query the call cannot fill: the arguments of a method with a body travel in the body', async () => {
    // Announcing `currency` here would promise an argument the route reads from the query string,
    // where this call never puts it. The body fields are what the route can receive.
    const app = await appWith('POST', { query: ReportQuery, body: ReportBody })

    const [tool] = (await rpc(app, { method: 'tools/list' })).tools

    expect(Object.keys(tool.inputSchema.properties).sort()).toEqual(['draft', 'orgCode', 'title'])
  })

  it('takes the description of a path parameter from the schema that validates it', async () => {
    const app = await appWith('GET', { params: OrgParams, query: ReportQuery })

    const [tool] = (await rpc(app, { method: 'tools/list' })).tools

    expect(tool.inputSchema.properties.orgCode).toMatchObject({ type: 'string', minLength: 3 })
    expect(Object.keys(tool.inputSchema.properties).sort()).toEqual(['currency', 'orgCode', 'period'])
  })

  it('announces nothing a schema cannot describe, and keeps the path parameters', async () => {
    const app = await appWith('GET', { query: z.string() })

    const [tool] = (await rpc(app, { method: 'tools/list' })).tools

    expect(Object.keys(tool.inputSchema.properties)).toEqual(['orgCode'])
  })

  it('reaches the route with exactly the arguments it announced', async () => {
    // The announcement and the call are one contract: what an agent is told to send is what the
    // route validates and hands to its handler.
    const app = await appWith('GET', { query: ReportQuery })

    const result = await rpc(app, {
      method: 'tools/call',
      params: { name: 'report', arguments: { orgCode: 'acme', currency: 'EUR', period: '2026-Q4' } }
    })

    expect(result.isError).not.toBe(true)
    expect(JSON.parse(result.content[0].text)).toEqual({ query: { currency: 'EUR', period: '2026-Q4' } })
  })

  it('refuses a call that leaves out an argument it announced as required', async () => {
    const app = await appWith('GET', { query: ReportQuery })

    const result = await rpc(app, { method: 'tools/call', params: { name: 'report', arguments: { orgCode: 'acme' } } })

    expect(result.isError).toBe(true)
  })

  it('sends the body fields of a POST in its body', async () => {
    const app = await appWith('POST', ReportBody)

    const result = await rpc(app, {
      method: 'tools/call',
      params: { name: 'report', arguments: { orgCode: 'acme', title: 'Q4', draft: true } }
    })

    expect(result.isError).not.toBe(true)
    expect(JSON.parse(result.content[0].text)).toEqual({ body: { title: 'Q4', draft: true } })
  })
})

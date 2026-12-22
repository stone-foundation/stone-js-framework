import { z } from 'zod'
import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { mcpBlueprint } from '../src/options/McpBlueprint'
import { httpCoreBlueprint } from '@stone-js/http-core'
import { defineStoneApp } from '@stone-js/core'
import { defineRoutes, routerBlueprint } from '@stone-js/router'

/** What a report asks of its caller: a currency, and optionally a period. */
const ReportQuery = z.object({ currency: z.string(), period: z.string().optional() })

/** A schema class, the declarative shape: `rules()` answers a map from a source to its schema. */
class ReportSchema {
  rules (): Record<string, unknown> { return { query: ReportQuery } }
}

const toolsOf = async (validation: unknown): Promise<any[]> => {
  const Application = defineStoneApp({ name: 'McpInputSchema' }, [httpCoreBlueprint, routerBlueprint, mcpBlueprint])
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

import { JSX, ReactNode } from 'react'

/** The date the statuses below were checked. Change it with the rows. */
export const STATUS_DATE = '23 December 2026'

/** One line of the status table: what it is, what it does for the loop, where it stands. */
export interface StatusRow { name: string, does: ReactNode, status: string }

const SHIPPED = 'Shipped on main'
const NEW = 'New, in review'
const PLANNED = 'Planned'

/**
 * Every tool and skill of the loop, with its status as of STATUS_DATE. Keep it in step with the code:
 * a row says Shipped only when it is on main and published, in review when a pull request is open,
 * and Planned only when nothing of it exists.
 */
export const STATUS_ROWS: StatusRow[] = [
  { name: '@stone-js/validation', does: <>The schema as the shared source: the <code>validation</code> route option, and the <code>validator</code> service for forms and screens.</>, status: SHIPPED },
  { name: '@stone-js/resources', does: <>What leaves the API, as a schema, when a route names a resource. The contract documents it as the response.</>, status: SHIPPED },
  { name: '@stone-js/openapi', does: <>The contract, derived from routes, schemas and resources. Served at <code>/openapi.json</code> and <code>/docs</code>, written to a file by <code>stone openapi export</code>.</>, status: SHIPPED },
  { name: '@stone-js/testing', does: <><code>createTestApp</code> boots the real app in memory, <code>app.send</code> pushes real events through the kernel, event factories build them.</>, status: SHIPPED },
  { name: 'stone test', does: <>Runs the suite with Vitest, configured from <code>stone.config.mjs</code>, with the decorator semantics the framework runs on.</>, status: SHIPPED },
  { name: '@stone-js/auth, authz', does: <>Who may do what is declared on the route, next to what it accepts.</>, status: SHIPPED },
  { name: '@stone-js/mcp-dev', does: <><code>stone mcp</code> serves the agent that builds: framework knowledge, a snapshot map of your app, your own tools.</>, status: SHIPPED },
  { name: 'Skills stone-js, stone-js-routing, stone-js-adapters', does: <>Agent Skills with the framework’s conventions, shipped as files inside <code>@stone-js/mcp-dev</code>.</>, status: SHIPPED },
  { name: '@stone-js/mcp', does: <>A route becomes a tool for the agent that uses your app, through the same guards as the HTTP route.</>, status: SHIPPED },
  { name: 'Core, error, auth, testing and build skills', does: <>The extended skills pack, with examples replayed against the framework.</>, status: 'In review (#365)' },
  { name: 'Platform and interface skills', does: <>Skills for where the app runs and how it is reached.</>, status: 'In review (#389)' },
  { name: 'A failed validation answers 422', does: <>A <code>ValidationError</code> carries the 422 status itself, so the status no longer depends on an error handler. An application handler still wins.</>, status: 'In review (#355)' },
  { name: 'A client cannot forge validated input', does: <>A client can no longer put a value in the place of what a route validated.</>, status: 'In review (#371)' },
  { name: 'The spec-driven starter', does: <>The loop as a project: <code>specs/</code>, a template, acceptance tests, the checks, rules for the agent.</>, status: NEW },
  { name: 'Skills stone-js-spec-writing, stone-js-spec-driven, stone-js-review', does: <>For whoever writes the spec, whoever implements it and whoever verifies the result.</>, status: NEW },
  { name: 'npm run spec:check', does: <>A script in the starter: every criterion has a test that cites it, and every test cites a criterion.</>, status: NEW },
  { name: 'stone openapi check', does: <>Fails when the routes no longer match a contract you provide.</>, status: PLANNED },
  { name: 'Contract conformance tests', does: <>Requests derived from the contract, responses checked against its schemas.</>, status: PLANNED },
  { name: 'spec:check as a command', does: <>The traceability check as a CLI command instead of a script you copy.</>, status: PLANNED },
  { name: 'Skills delivered with the installed version', does: <>Installed by <code>stone mcp --init</code> and served over MCP, so they never go stale against the framework. The starter's <code>agent:setup</code> script already copies them from the installed package; this moves that into the tool.</>, status: PLANNED },
  { name: 'Scaffold from a contract', does: <>Schemas, handler stubs and failing tests generated from an OpenAPI file.</>, status: PLANNED }
]

/** The status of every tool and skill of the spec-driven loop. One source for the article and the docs page. */
export function StatusTable (): JSX.Element {
  return (
    <div className='table-wrap'>
      <table className='status-table'>
        <thead>
          <tr><th>Tool or skill</th><th>What it does for the loop</th><th>Status</th></tr>
        </thead>
        <tbody>
          {STATUS_ROWS.map((row) => (
            <tr key={row.name}>
              <td>{row.name}</td>
              <td>{row.does}</td>
              <td><strong>{row.status}</strong></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

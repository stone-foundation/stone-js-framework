import { JSX } from 'react'
import { Code, CodeTabs } from '../../components/Code'
import { siblings } from '../../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, H3, Callout, Principle, Aphorism, SeeAlso, Pager } from '../../components/content'

const PATH = '/docs/frontier/agent-native'

const TOOL_DECL = `
import { z } from 'zod'
import { Mcp } from '@stone-js/mcp'
import { StoneApp, ErrorHandler } from '@stone-js/core'
import { NodeHttp } from '@stone-js/node-http-adapter'
import { EventHandler, Post, Routing } from '@stone-js/router'
import { Validation, ValidationError } from '@stone-js/validation'
import { IncomingHttpEvent, JsonHttpResponse } from '@stone-js/http-core'

const NewTask = z.object({ title: z.string().min(1).max(120), done: z.boolean().optional() })
type NewTaskInput = z.infer<typeof NewTask>

@Mcp()         // adds the /mcp endpoint; no route is a tool until it says so
@Validation()  // enables the validation route option
@Routing()
@NodeHttp()
@StoneApp({ name: 'tasks' })
export class Application {}

@EventHandler('/tasks')
export class Tasks {
  // One name for three readers: the route, its OpenAPI operationId and its MCP tool.
  @Post('/', {
    name: 'task.create',
    validation: NewTask,
    mcp: { name: 'task.create', description: 'Create a task. The title is required.' }
  })
  @JsonHttpResponse(201)
  create (event: IncomingHttpEvent) {
    // What NewTask accepted, set by the validation module, never read from the request data.
    const { title, done = false } = event.getMetadataValue<NewTaskInput>('validatedBody') as NewTaskInput
    return { id: crypto.randomUUID(), title, done }   // keep it in the store your app chose
  }
}

@ErrorHandler({ error: ['ValidationError'] })
export class Refused {
  handle (error: ValidationError) {
    return { statusCode: 422, content: { message: error.message, errors: error.toIssuesRecord() } }
  }
}
`

const TOOL_IMP = `
import { z } from 'zod'
import { mcpBlueprint } from '@stone-js/mcp'
import { defineStoneApp, defineErrorHandler } from '@stone-js/core'
import { nodeHttpAdapterBlueprint } from '@stone-js/node-http-adapter'
import { routerBlueprint, defineRoutes } from '@stone-js/router'
import { validationBlueprint, ValidationError } from '@stone-js/validation'
import { IncomingHttpEvent } from '@stone-js/http-core'

const NewTask = z.object({ title: z.string().min(1).max(120), done: z.boolean().optional() })
type NewTaskInput = z.infer<typeof NewTask>

export const App = defineStoneApp(
  { name: 'tasks' },
  [nodeHttpAdapterBlueprint, routerBlueprint, validationBlueprint, mcpBlueprint]
)

const createTask = (event: IncomingHttpEvent) => {
  // What NewTask accepted, set by the validation module, never read from the request data.
  const { title, done = false } = event.getMetadataValue<NewTaskInput>('validatedBody') as NewTaskInput
  return { id: crypto.randomUUID(), title, done }   // keep it in the store your app chose
}

// One name for three readers: the route, its OpenAPI operationId and its MCP tool.
export const routes = defineRoutes([
  [createTask, {
    path: '/tasks',
    method: 'POST',
    name: 'task.create',
    validation: NewTask,
    mcp: { name: 'task.create', description: 'Create a task. The title is required.' },
    response: { type: 'json', status: 201 }
  }]
])

export const refused = defineErrorHandler(
  (error: ValidationError) => ({ statusCode: 422, content: { message: error.message, errors: error.toIssuesRecord() } }),
  { error: ['ValidationError'] }
)
`

/**
 * Frontier: agent-native patterns.
 */
@Page(PATH, { layout: 'docs' })
export class AgentNative implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'Agent-native patterns',
      description: 'Design a domain that reasoning systems can use well: tools with intent, contracts they can read, and a framework that teaches itself to coding agents.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Frontier' title='Agent-native patterns' />
        <Lead>
          Exposing your app to agents is one module, <code>@stone-js/mcp</code>. Designing an app
          agents use <em>well</em> is a craft. This is where the framework's bet on agents as a
          first-class runtime turns into concrete practice.
        </Lead>

        <H2>Tools are intentions with names</H2>
        <Principle
          principle={
            <p>
              A reasoning system chooses a tool by its name and description, not by reading your
              code. So the unit of design is the intention: a verb, a clear contract, a predictable
              result. Handlers that already read as intentions make excellent tools.
            </p>
          }
          incarnation={
            <p>
              <code>@stone-js/mcp</code> has shipped, and a tool is a route that said so. Enable it
              with <code>@Mcp()</code>, add <code>mcp</code> to a route, and that route is a tool an
              agent calls at <code>/mcp</code>: no second registration, no second description. The
              work is naming and scoping: <code>task.create</code> beats <code>doStuff</code>, and a
              tight schema tells the model exactly what to pass.
            </p>
          }
        />
        <Code file='terminal' lang='bash'>{`npm i @stone-js/mcp @stone-js/validation @stone-js/openapi zod`}</Code>
        <CodeTabs file='app/Tasks.ts' decl={TOOL_DECL} imp={TOOL_IMP} />
        <p>
          What an agent reads when it lists the tools of this app is the route, said once. The
          arguments come from the schema when <code>@stone-js/openapi</code> is installed. Without it
          the tool still works and is still validated, but its argument list is empty.
        </p>
        <Code file='tools/list' lang='json'>{`{
  "name": "task.create",
  "description": "Create a task. The title is required.",
  "inputSchema": {
    "type": "object",
    "properties": {
      "title": { "type": "string", "minLength": 1, "maxLength": 120 },
      "done": { "type": "boolean" }
    },
    "required": ["title"]
  }
}`}</Code>
        <p>
          A tool call is a real request to the route, so what guards the route guards the tool. A
          call with an empty title is refused by <code>NewTask</code> before <code>create</code> runs,
          and the agent receives a result flagged <code>isError</code> that it can read, explain and
          retry. A route middleware, an authentication check for instance, runs the same way, with the
          headers the agent sent.
        </p>
        <Callout kind='note' title='What this does not do'>
          A route is never a tool by accident: nothing is exposed until it carries <code>mcp</code>.
          The endpoint is one <code>POST</code> route, with no stream and no session, so it runs
          wherever the app runs. On 0.8.20 a <code>ValidationError</code> answers <code>500</code>{' '}
          over plain HTTP unless an error handler maps it, as <code>Refused</code> does above, until
          pull request #355 is released.
        </Callout>

        <H2>Give agents a contract to read</H2>
        <p>
          An agent that can read your contract guesses less and fails less. You already produce one:
          enable <code>@stone-js/openapi</code> and the document it derives from your routes and
          schemas is served at <code>/openapi.json</code>. The route name above is its{' '}
          <code>operationId</code>, so the contract and the tool list name the same intention the same
          way.
        </p>

        <H3>Teach the coding agent, too</H3>
        <p>
          There are two agents in the room. The runtime agent calls your app; the coding agent
          builds with the framework. The second one needs to understand Stone.js itself.
        </p>
        <ul>
          <li><strong>@stone-js/mcp-dev</strong>: <code>stone mcp</code> serves the framework and your app to a coding assistant, so it queries the framework&apos;s concepts and modules and a live view of your app instead of scanning packages.</li>
          <li><strong>llms.txt</strong>: a machine-readable map of these docs, served at the site root, so any model can load the whole mental model at once.</li>
        </ul>
        <Code file='terminal' lang='bash'>{`curl https://stonejs.dev/llms.txt   # the docs, as a map a model can read`}</Code>

        <Aphorism>The model masters the context. You master the domain. Together, you ship.</Aphorism>

        <Callout kind='future' title='Where the framework is aimed'>
          Every other context was already here when Stone.js modelled it. Agents were not; the
          model anticipated them. Building an app whose domain is legible to machines is no longer
          exotic, it is the natural end of writing the what and deferring the where.
        </Callout>

        <SeeAlso links={[
          { title: 'MCP server', path: '/docs/extensions/mcp-server' },
          { title: 'MCP dev server', path: '/docs/extensions/mcp' },
          { title: 'OpenAPI', path: '/docs/extensions/openapi' },
          { title: 'Validation', path: '/docs/extensions/validation' }
        ]} />
        <Pager {...siblings(PATH)} />
      </>
    )
  }
}

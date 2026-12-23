import { JSX } from 'react'
import { Code } from '../../docs/components/Code'
import { Diagram } from '../components/Diagram'
import { ArticleLayout, articleHead } from '../ArticleLayout'
import { HeadContext, IPage, Page, ReactIncomingEvent, StoneLink } from '@stone-js/use-react'

const SLUG = 'agent-superpowers'

/**
 * Blog: Give your coding agent Stone.js superpowers (@stone-js/mcp-dev, and @stone-js/mcp for the other direction).
 */
@Page(`/blog/${SLUG}`, { layout: 'site' })
export class AgentSuperpowers implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return articleHead(SLUG)
  }

  render (): JSX.Element {
    return (
      <ArticleLayout slug={SLUG}>
        <p className='doc-lead'>
          A coding agent that has never seen your project tends to write the Stone.js it half
          remembers: a decorator that does not exist, an option from an older release, a route it
          cannot see. One command, <code>stone mcp</code>, lets it look the framework up and read what
          your app declares instead. A second module does the opposite job, and this article keeps
          the two apart.
        </p>

        <h2>Two agents, two modules</h2>
        <ul>
          <li><strong><code>@stone-js/mcp-dev</code> serves the agent that builds your app.</strong> A dev dependency: nothing goes in <code>app/</code>, and a production build carries none of it.</li>
          <li><strong><code>@stone-js/mcp</code> serves the agent that uses your app.</strong> An application module: <code>@Mcp()</code> adds one endpoint, and a route becomes a tool when it says so.</li>
        </ul>

        <Diagram
          layout='hub'
          height={370}
          caption='@stone-js/mcp-dev: one `stone mcp` process gives your coding agent the framework’s knowledge, a read-only snapshot of this app, and the tools you declare.'
          nodes={[
            { label: 'stone mcp', sub: 'MCP server (stdio)', kind: 'core' },
            { label: 'Framework knowledge', sub: 'stone_search · stone_concept', kind: 'client' },
            { label: 'This app', sub: 'stone_app · stone_routes', kind: 'client' },
            { label: 'Your tools', sub: 'stone.config.mjs', kind: 'client' }
          ]}
        />

        <h2>Set it up</h2>
        <p>
          Install it as a dev dependency. The CLI finds the plugin and adds the <code>stone mcp</code>
          {' '}command; you write no code. <code>--init</code> adds a <code>stone</code> entry
          (<code>npx stone mcp</code>) to <code>.mcp.json</code>, creating the file or merging into it
          without touching your other servers.
        </p>
        <Code file='terminal' lang='bash'>{`npm i -D @stone-js/mcp-dev
npx stone mcp --init`}</Code>
        <p>
          You never start the server yourself. It speaks MCP over stdio: your agent reads
          {' '}<code>.mcp.json</code>, spawns the process and talks to it through its standard input and
          output. Restart your agent session after the first <code>--init</code>. Claude Code reads
          that file; for another agent, put the same entry in its own MCP configuration.
        </p>

        <h2>What your agent can ask</h2>
        <p>
          The built-in tools are read-only. Six answer about the framework (<code>stone_search</code>,
          {' '}<code>stone_concept</code>, <code>stone_brief</code>, …). Nine describe your app
          (<code>stone_app</code>, <code>stone_routes</code>, <code>stone_config</code>, …), with
          secret-looking config keys redacted. The full list is in the docs.
        </p>
        <Code file='agent session (abridged)' lang='text'>{`agent -> stone_search { "query": "adapter" }
stone <- [ { "kind": "concept", "title": "Adapter (Integration)", "text": "One package per platform. …" }, … ]
agent -> stone_app
stone <- { "name": "agent-superpowers", "platform": "node_http", "counts": { … }, … }`}</Code>
        <p>
          <code>stone_search</code> is a plain text match: a keyword such as <code>adapter</code>
          {' '}finds things, a whole question finds nothing.
        </p>

        <h2>Run stone dev once, so it sees your app</h2>
        <p>
          The view of your app is a snapshot: the configuration it resolved the last time it started
          under <code>stone dev</code>. On a <code>dev</code>, <code>serve</code> or{' '}
          <code>preview</code> build, the plugin adds a start hook that writes it to{' '}
          <code>.stone/app-context.json</code>, and <code>stone mcp</code> reads that file once, when it
          starts. Nothing is live: after you change the app, start it again and restart the MCP server
          from your agent. No port, no extra route, and nothing in a production build.
        </p>
        <p>
          Before the first start the server can only describe the CLI’s own boot, which has none of
          your routes, and <code>stone_describes</code> says so (<code>{'"source": "console-boot"'}</code>).
          After it, it answers <code>{'"source": "running-app"'}</code> and <code>stone_routes</code> lists
          your routes.
        </p>

        <h2>Add your own tools and skills</h2>
        <p>
          Project tools go in the file that already configures your build. They run inside the
          {' '}<code>stone mcp</code> process, not inside your app.
        </p>
        <Code file='stone.config.mjs' lang='js'>{`import { defineBuilderConfig } from '@stone-js/cli'

export default defineBuilderConfig({
  mcpDev: {
    tools: [
      {
        name: 'project_notes',
        description: 'Conventions of this project, for the coding agent.',
        handler: () => ({ stack: 'Stone.js on Node HTTP', tests: 'vitest, behavioral' })
      }
    ]
  }
})`}</Code>
        <p>
          On 0.8.20, declare them without arguments: a tool with an <code>inputSchema</code> stops{' '}
          <code>stone mcp</code> from starting.
        </p>
        <p>
          The package also ships <a href='https://agentskills.io'>Agent Skills</a> (conventions,
          routing, adapters): the tools say what your app declares, the skills say how to build in
          Stone.js. For Claude Code:
        </p>
        <Code file='terminal' lang='bash'>{`mkdir -p .claude/skills
cp -R node_modules/@stone-js/mcp-dev/skills/stone-js* .claude/skills/`}</Code>

        <h2>The other agent: your app as tools</h2>
        <p>
          To let an agent <em>use</em> your app, install <code>@stone-js/mcp</code> (plus
          {' '}<code>@stone-js/openapi</code>, optional, to derive tool arguments from your validation
          schemas). Each guard option on a route is read by its own module, so enable the ones you
          use. The example below carries all of them. The <code>agent-superpowers</code> starter keeps
          the plain version: the same two routes as tools, with no guard and a hand-written{' '}
          <code>inputSchema</code>, and says so before you expose its <code>/mcp</code>.
        </p>
        <Code file='app/Application.ts'>{`import { StoneApp } from '@stone-js/core'
import { Mcp } from '@stone-js/mcp'
import { Auth } from '@stone-js/auth'
import { Routing } from '@stone-js/router'
import { Validation } from '@stone-js/validation'
import { RateLimit } from '@stone-js/rate-limit'
import { NodeHttp } from '@stone-js/node-http-adapter'

@Mcp({ instructions: 'Manage tasks. List them before you add one.' })
@RateLimit()
@Validation()
@Auth()   // plus a signing key, as usual: stone.auth.secret or a JWKS URI
@Routing()
@NodeHttp({ default: true })
@StoneApp({ name: 'tasks' })
export class Application {}`}</Code>
        <Code file='app/TaskController.ts'>{`import { z } from 'zod'
import { EventHandler, Get, Post } from '@stone-js/router'
import { IncomingHttpEvent } from '@stone-js/http-core'
import { TaskService } from './TaskService'   // yours, backed by your store

const NewTask = z.object({ title: z.string().min(1).max(120) })
type NewTask = z.infer<typeof NewTask>

@EventHandler('/tasks')
export class TaskController {
  private readonly taskService: TaskService

  constructor ({ taskService }: { taskService: TaskService }) {
    this.taskService = taskService
  }

  @Get('/', { auth: true, mcp: { name: 'list-tasks', description: 'List every task.' } })
  list () {
    return this.taskService.all()
  }

  @Post('/', {
    auth: true,
    validation: NewTask,
    rateLimit: { max: 20, window: 60, by: 'user' },
    mcp: { name: 'create-task', description: 'Add a task. The title is 1 to 120 characters.' }
  })
  create (event: IncomingHttpEvent) {
    const { title } = event.getBody<NewTask>({ title: '' })
    return this.taskService.add(title)
  }
}`}</Code>
        <p>
          Those are still the HTTP routes they were, and now two tools too. A tool call is dispatched
          to its route as a real request carrying the caller’s headers, so the bearer an agent holds
          is the bearer the route authenticates. Here:
        </p>
        <ul>
          <li>No token: the tool answers <code>Authentication required.</code> where the route answers <code>401</code> over HTTP.</li>
          <li>A title the schema rejects: <code>The given data failed validation.</code> With <code>@stone-js/openapi</code> installed, the argument list itself is derived from that schema (without it, a tool announces no arguments).</li>
          <li>The 21st <code>create-task</code> in a minute from one user: <code>Too many requests.</code> The budget belongs to the route, so HTTP calls and tool calls spend the same one.</li>
        </ul>
        <p>
          A refusal reaches the agent as a result marked <code>isError</code>, not a protocol error, so
          it can read the message and try something else. There is no permission model of its own: the
          rules that refuse a person refuse the agent.
        </p>

        <h2>What this does not do</h2>
        <ul>
          <li><strong><code>stone mcp</code> reads your app, it never calls it.</strong> It is development tooling and adds nothing to a production build.</li>
          <li><strong>The knowledge is a curated map, not the API reference.</strong> For detail the agent still needs the docs, the skills and your code.</li>
          <li><strong>The view of your app is a snapshot,</strong> read-only, as of its last start under <code>stone dev</code>, and read once when <code>stone mcp</code> starts. Redaction goes by key name: a password inside a URL under an ordinary key is not caught. On 0.8.20, <code>stone_routes</code> lists the two routes of a controller as children of its prefix, with methods that read <code>[max-depth]</code>.</li>
          <li><strong>No route is a tool unless it says <code>mcp</code>,</strong> but <code>tools/list</code> shows every caller the whole catalogue; the guards act at call time. To keep the list private, protect the endpoint: <code>{'@Mcp({ route: { auth: true } })'}</code> answers an anonymous caller with <code>401</code>.</li>
          <li><strong>A refusal is a message,</strong> not the structured list of failed fields.</li>
        </ul>

        <h2>Why it matters</h2>
        <p>
          The agent that builds your app looks things up instead of recalling them, and the agent
          that uses your app goes through the guards you already wrote. Neither adds anything to your
          domain.
        </p>

        <p>
          Tools, options and skills are in
          <StoneLink to='/docs/extensions/mcp'> the MCP dev server docs</StoneLink>; tool derivation and
          the endpoint options are in
          <StoneLink to='/docs/extensions/mcp-server'> the MCP server docs</StoneLink>. The guards are
          covered in
          <StoneLink to='/docs/extensions/auth'> Auth</StoneLink>,
          <StoneLink to='/docs/extensions/validation'> Validation</StoneLink> and
          <StoneLink to='/docs/extensions/rate-limit'> Rate limit</StoneLink>.
        </p>
      </ArticleLayout>
    )
  }
}

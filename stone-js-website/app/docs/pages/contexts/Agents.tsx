import { JSX } from 'react'
import { Code } from '../../components/Code'
import { siblings } from '../../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, Callout, Principle, Aphorism, SeeAlso, Pager } from '../../components/content'

const PATH = '/docs/contexts/agents'


/**
 * Contexts: agents (MCP).
 */
@Page(PATH, { layout: 'docs' })
export class Agents implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'Agents',
      description: 'Agents are a context like any other. Serve your coding agent the framework and your app with `stone mcp`, and expose your routes as tools an agent can call with `@stone-js/mcp`.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Contexts' title='Agents' />
        <Lead>
          Agents are the newest place software runs, and the reason the Continuum was worth
          building now. When a model can call your application, the caller is no longer a person or
          a service. It is a reasoning system. Stone.js treats it like any other context: a cause,
          an intention, a resolution.
        </Lead>

        <H2>An agent is a cause like any other</H2>
        <Principle
          principle={
            <p>
              A tool call from an agent is structurally identical to an HTTP request: a named
              intention with arguments, expecting a result. If your architecture already separates
              domain from context, exposing it to agents is a new adapter, not a new codebase.
            </p>
          }
          incarnation={
            <p>
              There are two agents here: the one that <em>calls</em> your app at run time, and the
              coding agent that <em>builds</em> it with you. Both are contexts, and both ship:
              {' '}<code>@stone-js/mcp-dev</code> serves the builder the framework and your app, and
              {' '}<code>@stone-js/mcp</code> turns the routes you mark into tools the running app
              offers.
            </p>
          }
        />

        <H2>Serve the agent that builds with you</H2>
        <p>
          Nothing enters your application. <code>@stone-js/mcp-dev</code> is a development dependency
          whose CLI plugin registers one command, <code>stone mcp</code>. Run it once with{' '}
          <code>--init</code> and your coding agent starts the server itself, over stdio, to reach the
          framework's knowledge and a live, read-only view of <em>this</em> app: its routes, commands,
          providers and config.
        </p>
        <Code file='terminal' lang='bash'>{`npm i -D @stone-js/mcp-dev
npx stone mcp --init          # writes .mcp.json; your agent spawns the server itself`}</Code>
        <Callout kind='note' title='Development tooling stays out of the application'>
          There is no decorator and no blueprint to add, deliberately: an application should not carry a
          module that only exists while you build it. The plugin is discovered from your
          devDependencies, so the command appears without a line of configuration and ships with
          nothing.
        </Callout>
        <Code file='agent session' lang='text'>{`agent → tools/list
stone ← stone_routes · stone_app · stone_search · stone_brief
agent → stone_routes
stone ← GET /tasks (Tasks.list) · POST /tasks (Tasks.create)
agent → stone_search { query: "how do adapters collapse at runtime" }`}</Code>

        <Aphorism>The agent reads your app the way the framework does: one blueprint, one source of truth.</Aphorism>

        <p>
          The full tool list, the <code>--init</code> flow that writes <code>.mcp.json</code>, and
          the bundled Agent Skills are in the <strong>MCP dev server</strong> docs. A machine-readable
          <code> llms.txt</code> map of the docs is served at the site root, so any model can load the
          whole mental model at once.
        </p>

        <H2>Let an agent call your app</H2>
        <p>
          <code>@stone-js/mcp</code> is a module you enable with <code>@Mcp()</code>. It adds one{' '}
          <code>POST /mcp</code> endpoint and turns each route that carries an <code>mcp</code> option
          into a tool: the same handlers your REST API serves, resolved by the same kernel. A tool call
          is a real request to the route, so what guards the route, its validation and its
          middleware, guards the tool, and a refusal comes back as a result the agent can read. It
          needs no stream and no session, so it runs wherever the app runs. The{' '}
          <strong>Agent-native patterns</strong> page carries a complete example that runs.
        </p>
        <Callout kind='future' title='Your running domain as tools'>
          Because Stone.js already modelled every runtime as a context, agents fall into place as one
          more dimension, not a retrofit: a tool is a route that said so, with nothing registered
          twice and nothing described twice.
        </Callout>

        <Callout kind='note' title='The division of labour'>
          The LLM masters the context. You master the domain. Together, you ship. That is the same
          sentence as the whole framework, now with a model on the other side of the context.
        </Callout>

        <SeeAlso links={[
          { title: 'MCP server', path: '/docs/extensions/mcp-server' },
          { title: 'MCP dev server', path: '/docs/extensions/mcp' },
          { title: 'Agent-native patterns', path: '/docs/frontier/agent-native' }
        ]} />
        <Pager {...siblings(PATH)} />
      </>
    )
  }
}

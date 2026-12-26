import { JSX } from 'react'
import { Code, CodeTabs } from '../../components/Code'
import { siblings } from '../../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, H3, Callout, Principle, Aphorism, PropsTable, SeeAlso, Pager } from '../../components/content'

const PATH = '/docs/extensions/testing'

const PRUNE_DECL = `
import { StoneApp } from '@stone-js/core'
import { NodeConsole } from '@stone-js/node-cli-adapter'
import { createTestApp, makeIncomingEvent } from '@stone-js/testing'
import { PruneCommand } from '../app/commands/Prune'

@NodeConsole()
@StoneApp({ name: 'tasks-cli' })
class ConsoleApp {}

// A fake for the service the command calls, recording what it is asked
const pruned: number[] = []
const bindings = { tasks: { prune: (days: number) => { pruned.push(days); return 3 } } }

// A slice of the application: the console context and the command, with a fake for the service
const app = await createTestApp({ modules: [ConsoleApp, PruneCommand], bindings })

await app.send(makeIncomingEvent({ _task: 'tasks:prune', days: 14 }))
expect(pruned).toEqual([14])
`

const PRUNE_IMP = `
import { defineStoneApp } from '@stone-js/core'
import { nodeConsoleAdapterBlueprint } from '@stone-js/node-cli-adapter'
import { createTestApp, makeIncomingEvent } from '@stone-js/testing'
import { pruneCommand } from '../app/commands/Prune'

const ConsoleApp = defineStoneApp({ name: 'tasks-cli' }, [nodeConsoleAdapterBlueprint])

// A fake for the service the command calls, recording what it is asked
const pruned: number[] = []
const bindings = { tasks: { prune: (days: number) => { pruned.push(days); return 3 } } }

// A slice of the application: the console context and the command, with a fake for the service
const app = await createTestApp({ modules: [ConsoleApp, pruneCommand], bindings })

await app.send(makeIncomingEvent({ _task: 'tasks:prune', days: 14 }))
expect(pruned).toEqual([14])
`

const BUS_DECL = `
import { StoneApp } from '@stone-js/core'
import { BusHandler, BusListener, OnBusEvent } from '@stone-js/event-bus'
import { createTestApp, makeIncomingEvent } from '@stone-js/testing'

@BusListener()
@StoneApp({ name: 'consumer' })
class Consumer {}

@BusHandler()
class Orders {
  @OnBusEvent('order.shipped')
  onShipped (payload: { id: number }) { return { shipped: payload.id } }
}

const app = await createTestApp({ modules: [Consumer, Orders] })

const res = await app.send(makeIncomingEvent({ 'detail-type': 'order.shipped', detail: { id: 7 } }))
expect(res.json()).toEqual({ shipped: 7 })
`

const BUS_IMP = `
import { defineConfig, defineStoneApp } from '@stone-js/core'
import { defineKeyRoute, keyRoutingBlueprint } from '@stone-js/router'
import { createTestApp, makeIncomingEvent } from '@stone-js/testing'

const Consumer = defineStoneApp({ name: 'consumer' }, [keyRoutingBlueprint])

const onShipped = (payload: { id: number }) => ({ shipped: payload.id })

const ConsumerConfig = defineConfig((blueprint) => {
  blueprint.set('stone.keyRouting.definitions', [defineKeyRoute('order.shipped', onShipped)])
})

const app = await createTestApp({ modules: [Consumer, ConsumerConfig] })

const res = await app.send(makeIncomingEvent({ 'detail-type': 'order.shipped', detail: { id: 7 } }))
expect(res.json()).toEqual({ shipped: 7 })
`

/**
 * Extensions: testing.
 */
@Page(PATH, { layout: 'docs' })
export class Testing implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'Testing',
      description: 'Boot the real application in memory and dispatch real events through the kernel. Test behaviour, not mocks.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Extensions' title='Testing' />
        <Lead>
          A test is only worth its resemblance to production. <code>@stone-js/testing</code> boots the
          actual application in memory and sends it real intentions through the same kernel production
          uses, so you assert on behaviour a caller would see, not on the shape of your mocks.
        </Lead>

        <H2>Install</H2>
        <Code file='terminal' lang='bash'>{`npm i -D @stone-js/testing`}</Code>
        <p>
          The package itself knows about no platform: the main entry imports neither an HTTP package
          nor a browser one. The event factories sit behind subpaths, so a native application, a CLI
          one or a worker installs nothing it does not use.
        </p>
        <PropsTable nameHeader='Entry' rows={[
          { name: '@stone-js/testing', type: 'always', desc: 'createTestApp, the client, container substitutions, and makeIncomingEvent for a platform-agnostic cause.' },
          { name: '@stone-js/testing/http', type: 'needs @stone-js/http-core', desc: 'makeIncomingHttpEvent, for an application served over HTTP.' },
          { name: '@stone-js/testing/browser', type: 'needs @stone-js/browser-core', desc: 'makeIncomingBrowserEvent, for a browser or a React Native application.' }
        ]} />

        <H2>Behaviour over mocks</H2>
        <Principle
          principle={
            <p>
              Tests built from mocks verify that your code calls your mocks. They pass while the system
              is broken and break while it is fine. A test that drives the real boundary verifies what
              actually happens.
            </p>
          }
          incarnation={
            <p>
              <code>createTestApp</code> boots your real app on an in-memory adapter and returns a
              client. <code>app.send(makeIncomingHttpEvent(...))</code> dispatches an event through the
              full kernel, and you assert on the returned response. No HTTP, no network, full fidelity.
            </p>
          }
        />
        <Code file='tests/tasks.test.ts'>{`import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'

it('creates a task', async () => {
  // No module list: your app is discovered from app/**, the same files the CLI builds.
  const app = await createTestApp()

  const response = await app.send(makeIncomingHttpEvent({
    method: 'POST',
    url: '/tasks',
    body: { title: 'Ship the docs' }
  }))

  expect(response.statusCode).toBe(201)
  expect(response.json()).toMatchObject({ title: 'Ship the docs' })
})`}</Code>
        <Callout kind='note' title='A list you maintain is a list that drifts'>
          Listing modules by hand is still possible, and useful when a test deliberately runs a slice
          of the application. It is not the default because a forgotten handler answers 404 in a way
          that reads as a routing bug, and a forgotten <code>@Configuration</code> makes a whole suite
          validate behaviour production does not have.
        </Callout>

        <H3>Frontend apps answer with a page</H3>
        <p>
          A rendered page is an HTML string, so it is asserted like any other response. There is no
          assertion library here on purpose: query that HTML with whatever you already use
          ({'happy-dom'}, {'jsdom'}, Testing Library).
        </p>
        <Code file='tests/home.test.ts'>{`const response = await app.send(makeIncomingHttpEvent({ url: '/' }))

expect(response.html()).toContain('<h1>Tasks</h1>')`}</Code>

        <H3>Substituting a dependency</H3>
        <p>
          A fake repository, a fixed clock, a provider made to fail: <code>bindings</code> substitutes
          container registrations after your own, in the container the kernel builds for each event, so
          the code under test resolves the fake exactly as it resolves the real one.
        </p>
        <Code file='tests/expiry.test.ts'>{`const app = await createTestApp({
  bindings: { clock: { now: () => '2026-01-01T00:00:00.000Z' } }
})`}</Code>

        <H3>One config file, tests included</H3>
        <p>
          <code>stone test</code> runs your suite with Vitest, configured from
          {' '}<code>stone.config.mjs</code> like the build is. It does two things a bare runner cannot:
          it loads <code>.env.test</code> <em>before</em> the runner starts, so a value read at module
          load sees it, and it hands the test process the same file set the build uses, so a suite
          cannot boot a different application than the one that ships.
        </p>
        <Code file='stone.config.mjs' lang='js'>{`export default defineBuilderConfig({
  test: {
    envFile: '.env.test',                  // loaded before anything imports
    include: ['./tests/**/*.spec.ts'],
    vitest: { environment: 'happy-dom' }   // raw Vitest config, merged over the defaults
  }
})`}</Code>
        <H3>Keeping your own runner config</H3>
        <p>
          A monorepo with one shared Vitest config, or a project that runs unit tests straight from
          Vitest, does not go through <code>stone test</code> and needs two things from it.
        </p>
        <p>
          The first is the decorators. Stone.js decorators are TC39 2023-11 while your
          {' '}<code>tsconfig.json</code> says <code>experimentalDecorators: true</code> for the type
          checker; esbuild reads the same file, honours the flag, and emits the <em>legacy</em> form,
          so the first decorated class a test imports fails to boot. The second is the discovery.
          {' '}<code>createTestApp()</code> imports the files of <code>app/</code> while the test runs,
          and Vitest leaves the packages of <code>node_modules</code> to Node, whose own{' '}
          <code>import()</code> cannot read a decorated <code>.ts</code> file. Without{' '}
          <code>server.deps.inline</code> the first <code>createTestApp()</code> fails with{' '}
          <code>SyntaxError: Invalid or unexpected token</code>, or with{' '}
          <code>Unknown file extension &quot;.ts&quot;</code> on Node 20.
        </p>
        <Code file='vitest.config.ts'>{`import { defineConfig } from 'vitest/config'
import { decoratorSemantics } from '@stone-js/testing/vitest'

export default defineConfig({
  esbuild: decoratorSemantics,
  test: {
    globals: true,
    include: ['tests/**/*.spec.ts'],
    server: { deps: { inline: ['@stone-js/'] } }   // lets createTestApp() load your app/ files
  }
})`}</Code>
        <Callout kind='note' title='The same values stone test writes'>
          <code>decoratorSemantics</code> is exactly what the generated config carries, published so a
          project imports it instead of copying two flags that must stay right. Its entry point pulls
          nothing else in, which matters for a file loaded before everything else. Everything besides
          those two options keeps coming from your own <code>tsconfig.json</code>, so JSX, target and
          paths behave as they do everywhere. The <code>server.deps.inline</code> line is the other
          value the generated config carries. A <code>server</code> key of your own under{' '}
          <code>vitest</code> in <code>stone.config.mjs</code> replaces it whole, so keep{' '}
          <code>deps: {'{ inline: [\'@stone-js/\'] }'}</code> in it.
        </Callout>
        <Callout kind='important' title='Vite 6 or 7, not 8'>
          The <code>esbuild</code> option is read by Vite 6 and 7. Vite 8 compiles with oxc instead and
          ignores it, so the run fails with{' '}
          <code>SetupError: Class decorators must be used with the 2023-11 decorators proposal</code>{' '}
          whatever <code>decoratorSemantics</code> says, and <code>stone test</code> writes the same
          option, so it fails the same way. A plain install of Vitest can resolve Vite 8: pin{' '}
          <code>vite</code> to 6 or 7 in your <code>devDependencies</code>.
        </Callout>
        <p>
          It buys the decorators and the discovery, and nothing more: <code>.env.test</code> loaded
          before the runner starts and the build&apos;s own file set are what <code>stone test</code>
          {' '}adds on top, so an integration suite is still better off going through it.
        </p>

        <Aphorism>Boot the real app. Send a real intention. Assert on the real response.</Aphorism>

        <H3>The harness API</H3>
        <PropsTable nameHeader='API' rows={[
          { name: 'createTestApp(options?)', type: '(opts) => Promise<TestClient>', desc: 'Boot the app in memory, discovering modules from app/** unless options.modules names them.' },
          { name: 'options.appDir / pattern', type: 'string', desc: 'Where to discover from, for a non-standard layout.' },
          { name: 'options.envFile', type: 'string | false', desc: 'Env file to load before booting. Defaults to .env.test; a missing file is not an error.' },
          { name: 'options.bindings', type: 'Record<string, unknown>', desc: 'Container substitutions by alias, bound after the app\'s own registrations.' },
          { name: 'app.send(event)', type: '(event) => Promise<Response>', desc: 'Dispatch an event through the full kernel.' },
          { name: 'options.blueprint', type: 'Partial<StoneBlueprint>', desc: 'Configuration to force, merged after the app\'s own modules so it wins. The counterpart of bindings: one replaces a service, the other replaces a value.' },
          { name: 'options.platform', type: 'string', desc: 'The context to run as, when an app stacks several. A browser or native renderer registers itself against it.' },
          { name: 'makeIncomingHttpEvent(opts)', type: '(opts) => event', desc: 'From /http. Build a real HTTP event: { method, url, body, headers, ip }. The query string of the url is the query of the event.' },
          { name: 'makeIncomingBrowserEvent(opts)', type: '(opts) => event', desc: 'From /browser. Build the event a browser or native app receives: { url, metadata }. Keeps your own scheme, so myapp://tasks/42 reaches the route a phone reaches.' },
          { name: 'response.statusCode', type: 'number', desc: 'The response status.' },
          { name: 'response.json()', type: '<T>() => T', desc: 'The body as data: parsed when the payload is a JSON string.' },
          { name: 'response.html() / text()', type: '() => string', desc: 'The body as text: a rendered page, or what the handler of a command returned. What a command prints through commandOutput is not part of the response.' },
          { name: 'makeIncomingEvent(metadata)', type: '(metadata) => event', desc: 'Build a generic event whose metadata is what you pass: the raw cause an adapter keeps, such as a command (_task and its arguments) or a message from a bus (detail-type, detail).' }
        ]} />

        <H2>Every context, one harness</H2>
        <p>
          Because the harness dispatches intentions through the kernel, the same test covers the
          behaviour whether the app will finally run on Node, on the edge, or as agent tools. You test
          the domain once; the contexts do not change what it does.
        </p>
        <p>
          HTTP is not the only cause. <code>makeIncomingHttpEvent</code> builds an HTTP intention;
          <code> makeIncomingEvent</code> builds a generic one, whose argument becomes the metadata of
          the event: what an adapter keeps of the raw cause. The same <code>app.send()</code> then
          exercises a CLI command or a message from a bus, no server and no argv parsing required. An
          agent tool call is an HTTP request to the MCP endpoint, so it is sent as one:
          {' '}<code>makeIncomingHttpEvent</code> with a <code>POST</code> to <code>/mcp</code>.
        </p>
        <p>
          Build the event the adapter would. The CLI adapter keeps the name of the command under
          {' '}<code>_task</code>, and the other keys are its arguments. A command is matched on
          {' '}<code>_task</code>, so an event that carries only a <code>name</code> reaches no command.
        </p>
        <p>
          The response of a command is what its <code>handle</code> returned: <code>text()</code> is
          {' '}<code>undefined</code> for a command that only prints, because what goes through
          {' '}<code>commandOutput</code> is written to the console, not returned. Assert on what the
          command does instead: the example below swaps the service it calls for a fake that records
          its arguments, and checks that the <code>days</code> of the event reached it.
        </p>
        <p>
          An application that <em>renders</em> needs its own: a browser and a phone receive an
          <code> IncomingBrowserEvent</code>, and the React renderer keys its hydration snapshot on
          that event's identity. Name the platform, send the event that platform delivers, and a
          native application is tested exactly like a web one.
        </p>
        <Code file='tests/TaskScreen.spec.ts'>{`import { createTestApp } from '@stone-js/testing'
import { makeIncomingBrowserEvent } from '@stone-js/testing/browser'
import { REACT_NATIVE_PLATFORM } from '@stone-js/react-native-adapter'

const app = await createTestApp({ platform: REACT_NATIVE_PLATFORM })
const response = await app.send(makeIncomingBrowserEvent({ url: 'myapp://tasks/42' }))

expect(response.statusCode).toBe(200)`}</Code>
        <CodeTabs file='tests/prune.test.ts' decl={PRUNE_DECL} imp={PRUNE_IMP} />
        <p>
          A message from a bus is routed by a key that its adapter reads from the raw event. The
          listener of the Event Bus page keys on <code>detail-type</code>, the property EventBridge
          puts the event name in, and hands its handler the <code>detail</code> as the payload:
        </p>
        <CodeTabs file='tests/orders.test.ts' decl={BUS_DECL} imp={BUS_IMP} />

        <Callout kind='note' title='The rule, not the aspiration'>
          Across the framework, every fixed bug earns a behavioural test, and each module carries its
          own suite at full coverage. The harness you use is the harness the framework uses on itself.
        </Callout>

        <SeeAlso links={[
          { title: 'Event Bus', path: '/docs/extensions/event-bus' },
          { title: 'Event handlers', path: '/docs/essentials/event-handlers' },
          { title: 'Error handling', path: '/docs/essentials/errors' },
          { title: 'Routing', path: '/docs/routing' }
        ]} />
        <Pager {...siblings(PATH)} />
      </>
    )
  }
}

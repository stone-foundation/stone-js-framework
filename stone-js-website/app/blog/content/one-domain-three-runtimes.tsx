import { JSX } from 'react'
import { Code } from '../../docs/components/Code'
import { Diagram } from '../components/Diagram'
import { ArticleLayout, articleHead } from '../ArticleLayout'
import { HeadContext, IPage, Page, ReactIncomingEvent, StoneLink } from '@stone-js/use-react'

const SLUG = 'one-domain-three-runtimes'

/**
 * Blog: One domain, three runtimes (the same domain on Node, AWS Lambda and the edge).
 */
@Page(`/blog/${SLUG}`, { layout: 'site' })
export class OneDomainThreeRuntimes implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return articleHead(SLUG)
  }

  render (): JSX.Element {
    return (
      <ArticleLayout slug={SLUG}>
        <p className='doc-lead'>
          Moving a service to another platform is a deploy only when its code never learned which
          platform it was written for. Here is one task API running as a Node server, as an AWS Lambda
          function and as a Web-standard fetch handler on the edge. The controller and the manifest
          are the same in all three; the edge adds one short entry file.
        </p>

        <h2>Where the platform leaks into the code</h2>
        <p>
          Each platform hands your code its own shapes. Node gives a request listener an
          {' '}<code>IncomingMessage</code> and a <code>ServerResponse</code>. API Gateway gives a Lambda
          handler an event object and expects a <code>{'{ statusCode, body }'}</code> object back. An
          edge runtime gives a Web <code>Request</code> and wants a <code>Response</code>. A handler
          that reads or builds any of those has the platform in its logic, and moving it for cost,
          latency or reach means editing that logic.
        </p>
        <p>
          Stone.js moves that translation into an adapter, one per platform, and keeps the handler on
          the inside.
        </p>

        <h2>The domain names no runtime</h2>
        <p>
          The example is a task controller. It imports the router and the HTTP event type, and nothing
          that belongs to Node, Lambda or fetch. The packages the snippets import, for the three
          runtimes and their tests:
        </p>
        <Code file='terminal' lang='bash'>{`npm i @stone-js/core @stone-js/router @stone-js/http-core
npm i @stone-js/node-http-adapter @stone-js/aws-lambda-http-adapter @stone-js/fetch-adapter @stone-js/edge-adapter
npm i -D @stone-js/cli @stone-js/testing`}</Code>
        <Code file='app/TaskController.ts'>{`import { EventHandler, Get, Post } from '@stone-js/router'
import { IncomingHttpEvent, JsonHttpResponse } from '@stone-js/http-core'

@EventHandler('/tasks')
export class TaskController {
  @Get('/:id')
  show (event: IncomingHttpEvent) {
    return { id: event.getParam<string>('id', ''), done: false }
  }

  @Post('/')
  @JsonHttpResponse(201)
  create (event: IncomingHttpEvent) {
    const { title } = event.getBody<{ title: string }>({ title: '' })
    return { id: title.toLowerCase().split(' ').join('-'), title, done: false }
  }
}`}</Code>
        <p>
          <code>event</code> is the same <code>IncomingHttpEvent</code> whichever adapter produced it,
          and the handler returns plain values. The adapter turns them into the platform's response,
          the <code>201</code> included.
        </p>

        <h2>The manifest lists the runtimes</h2>
        <p>
          Runtimes are adapters, declared on the application class. They stack: declaring three does
          not start three servers. Stone.js selects exactly one, once, when the app boots. That is the
          contextual collapse.
        </p>

        <Diagram
          layout='hub'
          height={360}
          caption='The domain at the centre never names a platform. At boot one adapter is selected, and it translates between its platform and the domain.'
          nodes={[
            { label: 'Your domain', sub: 'written once', kind: 'core' },
            { label: 'Node', sub: 'node-http-adapter', kind: 'context' },
            { label: 'AWS Lambda', sub: 'aws-lambda-http-adapter', kind: 'context' },
            { label: 'Edge', sub: 'fetch-adapter', kind: 'context' }
          ]}
        />

        <Code file='app/Application.ts'>{`import { StoneApp } from '@stone-js/core'
import { Routing } from '@stone-js/router'
import { Fetch } from '@stone-js/fetch-adapter'
import { NodeHttp } from '@stone-js/node-http-adapter'
import { AwsLambdaHttp } from '@stone-js/aws-lambda-http-adapter'

@Routing()
@NodeHttp()        // a Node server
@AwsLambdaHttp()   // an AWS Lambda function (API Gateway, Function URL, ALB)
@Fetch()           // a Web-standard fetch handler, for the edge
@StoneApp({ name: 'tasks' })
export class Application {}`}</Code>
        <p>The choice is made in this order:</p>
        <ol>
          <li>If only one adapter is declared, it runs.</li>
          <li>Otherwise the adapter marked <code>current: true</code>.</li>
          <li>Otherwise the adapter whose alias or platform <code>stone.adapter</code> names. A build entry sets it, and so does <code>createTestApp({'{ platform }'})</code>, below.</li>
          <li>Otherwise the adapter marked <code>default: true</code>.</li>
        </ol>
        <p>
          An adapter is mandatory. When none of the four applies, the app does not boot: it fails
          with an <code>IntegrationError</code> saying that no adapter resolver was provided.
        </p>
        <p>
          You rarely set any of that, because the adapters carry their own defaults. The Node adapter
          becomes the default when no other adapter claims it, and the Lambda adapter claims it when
          {' '}<code>AWS_LAMBDA_FUNCTION_NAME</code> is set, which Lambda does for every function. So the
          manifest above runs as a Node server on your machine and as a Lambda function on Lambda. The
          Fetch adapter claims nothing: the edge entry selects it, as shown below.
        </p>
        <p>
          Leave <code>default</code> off. When two adapters are both marked default, the first in the
          adapter list wins, and that list follows decorator order. With
          {' '}<code>@NodeHttp({'{ default: true }'})</code> written below the Lambda decorator, Node also
          wins on Lambda, and the function tries to open a port instead of answering the event.
        </p>

        <h2>One build for Node and Lambda, one entry for the edge</h2>
        <p>
          <code>npm run build</code> (that is <code>stone build</code>) bundles the app, dependencies
          included, into one file: <code>dist/server.mjs</code>. The file boots the app and exports the
          result as <code>stone</code>. On a machine, the Node adapter is selected and the file starts a
          server. On Lambda, the Lambda adapter is selected and <code>stone</code> is the handler. Same
          file, nothing rebuilt.
        </p>
        <Code file='terminal' lang='bash'>{`npm run build

# Node: the file starts the server (PORT and HOST are honoured)
PORT=3000 node dist/server.mjs

# Lambda: upload the same file, and set the function handler to its export
#   server.stone`}</Code>
        <p>
          The edge is the exception, and only for the entry. Fetch hosts call into your module with a
          Web <code>Request</code>, so the entry exports a fetch handler built from the same modules,
          in the shape the host expects.
        </p>
        <Code file='edge.ts'>{`import { serveCloudflare } from '@stone-js/edge-adapter'
import { Application } from './app/Application'
import { TaskController } from './app/TaskController'

export default serveCloudflare({ modules: [Application, TaskController] })`}</Code>
        <p>
          <code>serveCloudflare</code> forces the Fetch adapter whatever else the manifest stacks, so
          the entry needs no flag. <code>@stone-js/edge-adapter</code> has one helper per host, each
          returning the shape that host expects: <code>serveVercel</code>, <code>serveNetlify</code>,
          {' '}<code>serveBun</code>, <code>serveDeno</code> (which calls <code>Deno.serve</code> itself)
          and <code>serveFetch</code> for any other fetch host. The modules are listed by hand, because
          the helper does not scan <code>app/</code>. Bundle the entry with your host's own tooling,
          with one condition on it.
        </p>
        <p>
          Whatever bundles the entry has to compile Stone.js's decorators as the 2023-11 proposal.
          The CLI's build does, for <code>dist/server.mjs</code>. A host's bundler does only if
          you let it. If it reads a <code>tsconfig.json</code> with <code>experimentalDecorators: true</code>
          {' '}(the starters set it, for the typings), it emits the legacy form, and the entry fails at
          boot with <code>SetupError: Class decorators must be used with the 2023-11 decorators proposal</code>.
          Give the edge build a tsconfig without that flag. esbuild, for one, then lowers the
          2023-11 form for any target below <code>esnext</code>.
        </p>

        <h2>The same test, on every runtime</h2>
        <p>
          <code>@stone-js/testing</code> boots the real app in memory, with no port. Naming a platform
          boots it as that context, with that platform's response contract, so one suite can walk all
          three.
        </p>
        <Code file='tests/runtimes.spec.ts'>{`import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { FETCH_PLATFORM } from '@stone-js/fetch-adapter'
import { NODE_HTTP_PLATFORM } from '@stone-js/node-http-adapter'
import { AWS_LAMBDA_HTTP_PLATFORM } from '@stone-js/aws-lambda-http-adapter'

describe.each([NODE_HTTP_PLATFORM, AWS_LAMBDA_HTTP_PLATFORM, FETCH_PLATFORM])('on %s', (platform) => {
  it('serves a task', async () => {
    const app = await createTestApp({ platform })
    const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/tasks/42' }))

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ id: '42', done: false })
  })
})`}</Code>
        <p>
          Run it with <code>stone test</code>. It shows that your controller behaves the same under each
          platform's configuration. It does not replay the raw event a platform sends: the test hands
          the kernel a ready event, and the translation of the raw one is the adapter's, which a real
          deploy exercises.
        </p>
        <p>
          Name only platforms the manifest declares. Asked for one it does not declare,
          {' '}<code>createTestApp</code> boots the app's own default instead and the test passes on
          the wrong runtime, which is why the manifest above keeps <code>@Fetch()</code> even though the
          edge entry brings that adapter itself.
        </p>

        <h2>Why it matters</h2>
        <ul>
          <li><strong>A platform change is an entry, not a rewrite.</strong> Moving the task API between Node, Lambda and the edge touches no line of the controller.</li>
          <li><strong>One suite covers every runtime.</strong> The assertions are written once and run per platform.</li>
          <li><strong>Platforms arrive as packages.</strong> HTTP adapters also ship for GCP Cloud Functions, Azure Functions, Alibaba Cloud Function Compute and Tencent Cloud SCF, and a platform with none needs a package, not a change to the domain.</li>
        </ul>

        <h2>What this does not do</h2>
        <ul>
          <li><strong>The platforms stay different.</strong> The domain is portable. The limits, timeouts and services around a Lambda function or an edge worker are not, and they remain yours to handle.</li>
          <li><strong>The edge bundle still imports Node built-ins.</strong> The HTTP layer and some of its dependencies use <code>node:crypto</code>, <code>node:fs</code> and <code>node:path</code>, among others, so the host has to provide Node compatibility. Check that against the host you target. The fetch handler follows the Web <code>Request</code> and <code>Response</code> contract those hosts call, so test on the host you ship to.</li>
          <li><strong>Nothing is kept between events.</strong> Each event gets a fresh container, so anything that must outlive a request (a session, a counter, a cache) belongs in a store you choose, one the runtime can reach.</li>
          <li><strong>The browser is another context, with its own build.</strong> <code>@stone-js/browser-adapter</code> is built for the client, separately from the server bundle, so it is outside this tour.</li>
        </ul>

        <p>
          The takeaway: keep the controller free of platform types, list the adapters in the manifest,
          let Stone.js boot one, and give the edge its own short entry. The mechanics are in
          {' '}<StoneLink to='/docs/foundations/adapters'>Adapters</StoneLink> and
          {' '}<StoneLink to='/docs/foundations/superposition'>Superposition and collapse</StoneLink>;
          each deploy is in the <StoneLink to='/docs/adapters/fetch'>Fetch</StoneLink> and
          {' '}<StoneLink to='/docs/adapters/aws-lambda'>AWS Lambda</StoneLink> pages, and the per-platform
          suite in <StoneLink to='/docs/extensions/testing'>Testing</StoneLink>. Start from the
          controller and the manifest above, add the packages for the platforms you target, and
          run the suite on each before you deploy to any.
        </p>
      </ArticleLayout>
    )
  }
}

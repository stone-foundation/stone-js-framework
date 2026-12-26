import { JSX } from 'react'
import { Code } from '../../docs/components/Code'
import { Diagram } from '../components/Diagram'
import { ArticleLayout, articleHead } from '../ArticleLayout'
import { HeadContext, IPage, Page, ReactIncomingEvent, StoneLink } from '@stone-js/use-react'

const SLUG = 'introducing-stone-js'

/**
 * Blog: Introducing Stone.js (the launch article, the Continuum thesis).
 */
@Page(`/blog/${SLUG}`, { layout: 'site' })
export class IntroducingStoneJs implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return articleHead(SLUG)
  }

  render (): JSX.Element {
    return (
      <ArticleLayout slug={SLUG}>
        <p className='doc-lead'>
          You write a feature once. Then it has to answer an HTTP request, a Lambda invocation, an
          edge function, a command in a terminal, a call from an AI agent. Each one arrives in a
          different shape, so the feature gets rewritten, wrapped, or welded to whichever came first.
          Stone.js starts from another idea: an application is not an object, a thing bound to one
          place. It is an <strong>act</strong>.
        </p>

        <h2>The platform leaks into the logic</h2>
        <p>
          Moving a service to another runtime is rarely a deploy. The request object, the handler
          signature, the process model and the way a response leaves are threaded through the code that
          was supposed to be about your product. The runtime you pick on day one becomes the runtime
          you keep, because leaving it means touching the logic.
        </p>

        <h2>An application is an act</h2>
        <p>
          An act has a shape: <code>Application = Domain × Context → Resolution</code>. The
          <strong> domain</strong> is what your software means: its rules and its use cases, the part
          that would still be true on any platform. The <strong>context</strong> is everything the
          domain does not control: the runtime, the protocol, the shape of the input and the way a
          response leaves. The <strong>resolution</strong> is what comes out when the two meet, once
          per event.
        </p>
        <p>
          Stone.js takes a precise position: it <em>is</em> the context. You write the domain once,
          and the framework applies the context to it when the application runs, not the other way
          around.
        </p>

        <Diagram
          layout='hub'
          height={430}
          caption='Write the domain once. At run time one context applies to it, and one resolution is produced for each event.'
          nodes={[
            { label: 'Your domain', sub: 'written once', kind: 'core' },
            { label: 'HTTP', sub: 'node-http-adapter', kind: 'context' },
            { label: 'Serverless', sub: 'aws-lambda-http-adapter', kind: 'context' },
            { label: 'Edge', sub: 'fetch-adapter', kind: 'context' },
            { label: 'CLI', sub: 'node-cli-adapter', kind: 'context' },
            { label: 'Agents', sub: 'mcp', kind: 'context' },
            { label: 'Browser', sub: 'browser-adapter', kind: 'context' }
          ]}
        />

        <h2>Four dimensions, four parts</h2>
        <p>
          The act unfolds in four dimensions, and each has one incarnation in the framework.
        </p>
        <Diagram
          layout='flow'
          height={200}
          caption='Setup runs once, before any event. Then, for each event: an adapter turns a platform cause into an intention, the kernel applies a fresh container and your domain to it, and your code resolves it.'
          nodes={[
            { label: 'Setup', sub: 'Blueprint', kind: 'store' },
            { label: 'Integration', sub: 'Adapters', kind: 'context' },
            { label: 'Initialization', sub: 'Kernel', kind: 'context' },
            { label: 'Functional', sub: 'Your code', kind: 'domain' }
          ]}
        />
        <ul>
          <li><strong>Setup</strong> is the Blueprint: one manifest, a tree of <code>stone.*</code> keys, built once before any event, from decorators or from <code>define*</code> helpers.</li>
          <li><strong>Integration</strong> is the adapters, one package per platform. An adapter captures a raw cause (a request, an invocation, a command), normalises it into an intention, and turns the response back into the platform&apos;s native effect.</li>
          <li><strong>Initialization</strong> is the kernel. For each event it applies a fresh container and your domain to the intention, through middleware, hooks and error handlers.</li>
          <li><strong>Functional</strong> is your code: handlers and services, with no imposed structure.</li>
        </ul>
        <p>
          The kernel is designed to know no platform: whatever is shaped like HTTP, a CLI or a browser
          lives in an adapter. It rests on three small primitives (a pipeline, a service container and
          the Blueprint store), and everything else, the router, validation, the adapters, grafts on
          through the Blueprint.
        </p>

        <h2>One example, written once</h2>
        <p>
          A small domain: pricing an order. The service is the domain, and it names no platform.
        </p>
        <Code file='app/QuoteService.ts'>{`import { Service } from '@stone-js/core'

export interface QuoteLine { sku: string, unitCents: number, quantity: number }
export interface Quote { subtotalCents: number, discountCents: number, totalCents: number }

// The domain: how an order is priced. Ten units or more of a line get 10% off.
@Service({ alias: 'quotes' })
export class QuoteService {
  price (lines: QuoteLine[]): Quote {
    const subtotalCents = lines.reduce((sum, line) => sum + line.unitCents * line.quantity, 0)
    const discountCents = lines
      .filter((line) => line.quantity >= 10)
      .reduce((sum, line) => sum + Math.round(line.unitCents * line.quantity * 0.1), 0)

    return { subtotalCents, discountCents, totalCents: subtotalCents - discountCents }
  }
}`}</Code>
        <p>
          The handler is the thin part. It reads an intention from the event and calls the domain; the
          container hands it the service by its alias.
        </p>
        <Code file='app/QuoteHandler.ts'>{`import { IncomingHttpEvent } from '@stone-js/http-core'
import { EventHandler, Post } from '@stone-js/router'
import { Quote, QuoteLine, QuoteService } from './QuoteService'

@EventHandler('/quotes')
export class QuoteHandler {
  private readonly quotes: QuoteService

  constructor ({ quotes }: { quotes: QuoteService }) {
    this.quotes = quotes
  }

  @Post('/')
  create (event: IncomingHttpEvent): Quote {
    return this.quotes.price(event.get<QuoteLine[]>('lines', []))
  }
}`}</Code>
        <p>
          The manifest is where the context is chosen. Here it is a Node HTTP server:
        </p>
        <Code file='app/Application.ts'>{`import { StoneApp } from '@stone-js/core'
import { Routing } from '@stone-js/router'
import { NodeHttp } from '@stone-js/node-http-adapter'

@Routing()
@NodeHttp({ default: true })
@StoneApp({ name: 'quotes' })
export class Application {}`}</Code>
        <p>
          Scaffold a service starter, replace its <code>app/</code> folder and its sample test with
          these three files, and run it:
        </p>
        <Code file='terminal' lang='bash'>{`npm create @stone-js@latest quotes -- --starter standard-service-declarative
cd quotes
npm run dev

# in another terminal
curl -X POST localhost:8080/quotes -H 'content-type: application/json' \\
  -d '{"lines":[{"sku":"pen","unitCents":150,"quantity":12},{"sku":"pad","unitCents":400,"quantity":1}]}'
# {"subtotalCents":2200,"discountCents":180,"totalCents":2020}`}</Code>
        <p>
          That is a complete HTTP API, and the service knows nothing about it. The route says it
          answers a POST; <code>QuoteService</code> does not know what a POST is. There is no
          <code> req</code>, no <code>res</code>, no <code>listen()</code>. The adapter in the manifest
          is the only line that knows this is a server.
        </p>

        <h2>The context collapses at run time</h2>
        <p>
          Now the same domain on AWS Lambda. Install the adapter and add one line to the manifest. The
          service and the handler do not change.
        </p>
        <Code file='app/Application.ts'>{`import { StoneApp } from '@stone-js/core'
import { Routing } from '@stone-js/router'
import { NodeHttp } from '@stone-js/node-http-adapter'
import { AwsLambdaHttp } from '@stone-js/aws-lambda-http-adapter'

@Routing()
@NodeHttp({ default: true })
@AwsLambdaHttp()
@StoneApp({ name: 'quotes' })
export class Application {}`}</Code>
        <p>
          Both adapters now sit in the manifest, and nothing is chosen yet. When the app starts,
          Stone.js settles on exactly one: the contextual collapse. The adapter marked
          <code> default</code> wins, unless another one recognises its own platform. The Lambda
          adapters do: they make themselves the default when <code>AWS_LAMBDA_FUNCTION_NAME</code> is
          set. So you build once. On your laptop the artifact is a Node server; inside Lambda the same
          file exports a Lambda handler, and the same quote comes back from both. Keep
          <code> @AwsLambdaHttp()</code> below <code>@NodeHttp({'{'} default: true {'}'})</code>, as
          above: when two adapters both claim the run, the one registered first wins, and decorators
          apply from the bottom up.
        </p>
        <p>
          That is what &quot;your app exists in every runtime, until you run it&quot; means when it is
          mechanical rather than marketing. A runtime that does not exist yet arrives as an adapter
          someone writes, not as a release you wait for.
        </p>

        <h3>An agent is a context too</h3>
        <p>
          An AI agent is one more caller. With <code>@stone-js/mcp</code>, a route becomes a tool when
          you say so, and a tool call is dispatched to that route as a real request, so whatever
          guards the route guards the tool. Two lines, and neither is in the service:
        </p>
        <Code file='app/QuoteHandler.ts'>{`@Post('/', { mcp: 'price-quote' })
create (event: IncomingHttpEvent): Quote {
  return this.quotes.price(event.get<QuoteLine[]>('lines', []))
}`}</Code>
        <Code file='app/Application.ts'>{`import { Mcp } from '@stone-js/mcp'
import { StoneApp } from '@stone-js/core'
import { Routing } from '@stone-js/router'
import { NodeHttp } from '@stone-js/node-http-adapter'
import { AwsLambdaHttp } from '@stone-js/aws-lambda-http-adapter'

@Mcp()
@Routing()
@NodeHttp({ default: true })
@AwsLambdaHttp()
@StoneApp({ name: 'quotes' })
export class Application {}`}</Code>
        <p>
          The app now serves a <code>/mcp</code> endpoint where an agent can list the tool and call
          <code> price-quote</code>, and gets the same total back.
        </p>

        <h2>Two ways to write it</h2>
        <p>
          Stone.js is for JavaScript and TypeScript alike: the example above is typed, the one below is
          plain JavaScript. Everything so far is declarative. The imperative style writes the same
          Blueprint with <code>define*</code> helpers and no decorators. The service class only loses
          its decorator; the rest of the application becomes this:
        </p>
        <Code file='app/Application.js' lang='js'>{`import { QuoteService } from './QuoteService'
import { defineStoneApp, defineService } from '@stone-js/core'
import { routerBlueprint, defineRoutes, POST } from '@stone-js/router'
import { nodeHttpAdapterBlueprint } from '@stone-js/node-http-adapter'

export const Application = defineStoneApp({ name: 'quotes' }, [routerBlueprint, nodeHttpAdapterBlueprint])

export const Services = defineService(QuoteService, { alias: 'quotes', isClass: true })

export const Routes = defineRoutes([
  [({ quotes }) => (event) => quotes.price(event.get('lines', [])),
    { isFactory: true, path: '/quotes', method: POST }]
])`}</Code>
        <p>
          Any module can also take three shapes: a class, a factory (a function that receives the
          container and returns the object, as the route handler above does), or a plain function that
          needs nothing injected. The decorators are the standard TC39 ones, with no
          <code> reflect-metadata</code>. Read more in <StoneLink to='/docs/foundations/paradigms'>the two paradigms</StoneLink> and
          <StoneLink to='/docs/foundations/forms'> the three forms</StoneLink>.
        </p>

        <h2>What ships today</h2>
        <p>
          More than fifty packages under <code>@stone-js/*</code>, released together at one version.
          Everything is published and tested, and the full catalogue is on
          the <StoneLink to='/ecosystem'>ecosystem page</StoneLink>.
        </p>
        <ul>
          <li><strong>Adapters</strong>: Node (HTTP, WebSocket, CLI), AWS Lambda (generic, HTTP, API Gateway WebSocket), Google Cloud Functions, Azure Functions, Alibaba Cloud Function Compute, Tencent Cloud SCF, any Web-standard fetch runtime (with helpers for Cloudflare, Deno, Bun, Vercel and Netlify), the browser, and React Native.</li>
          <li><strong>Frontend</strong>: React with SSR, SSG and CSR, on a view layer that is not tied to React, and native screens on the same router.</li>
          <li><strong>Modules</strong>: router, validation, authentication and authorization, API resources, OpenAPI, realtime, events, queue, cache, cloud files, i18n, notifications, rate limit, store, telemetry and MCP, plus a testing package that boots the real app in memory.</li>
          <li><strong>Tooling</strong>: a CLI (<code>stone dev</code>, <code>build</code>, <code>preview</code>, <code>test</code>), the scaffolder behind <code>npm create @stone-js</code>, and a dev-time MCP server that teaches your coding agent the framework and your app.</li>
        </ul>
        <p>
          Noowow, a large product, is built entirely with Stone.js: backend, web frontend and mobile.
        </p>

        <h2>What this does not do</h2>
        <ul>
          <li><strong>It cannot make your code portable for you.</strong> The framework keeps the platform out of the way; it cannot stop a handler from reaching for a raw platform object. Do that, and that handler is tied to that platform by your own choice.</li>
          <li><strong>It keeps nothing between events.</strong> The container is rebuilt for every event, and even a service registered as a singleton starts from nothing on the next one. That is why <code>QuoteService</code> holds no state. Whatever must outlive a request belongs in a database or another store you choose.</li>
          <li><strong>The example trusts its input.</strong> A line whose <code>unitCents</code> is a string produces nonsense. <code>@stone-js/validation</code> enforces a schema at the boundary: see <StoneLink to='/blog/isomorphic-validation'>one schema, validated on the backend and the form</StoneLink>.</li>
          <li><strong>It is pre-1.0.</strong> Stone.js is at 0.8: published and tested, but the API is not frozen. The <a href='https://github.com/stone-foundation/stone-js-framework/blob/main/ROADMAP.md' target='_blank' rel='noopener noreferrer'>public roadmap</a> puts the freeze at 0.9.0, ahead of 1.0, and lists what remains: checking every adapter against real deployments, and full parity between the two writing styles in every module.</li>
        </ul>

        <h2>Where to go next</h2>
        <p>
          Start with <StoneLink to='/docs/start/install'>Install & create</StoneLink> and
          <StoneLink to='/docs/start/first-domain'> Your first domain</StoneLink>. The idea behind all
          of it is in <StoneLink to='/docs/foundations/continuum'>The Continuum</StoneLink> and
          <StoneLink to='/docs/foundations/superposition'> Superposition & collapse</StoneLink>. To see
          one codebase on several runtimes, read
          <StoneLink to='/blog/one-domain-three-runtimes'> One domain, three runtimes</StoneLink>, or
          pick a ready-made project from the <StoneLink to='/starters'>starters</StoneLink>.
        </p>
        <p>
          Write the domain. The context is Stone.js&apos;s job.
        </p>
      </ArticleLayout>
    )
  }
}

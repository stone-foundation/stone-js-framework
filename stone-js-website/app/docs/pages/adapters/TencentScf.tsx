import { JSX } from 'react'
import { Code, CodeTabs } from '../../components/Code'
import { siblings } from '../../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, H3, Callout, PropsTable, SeeAlso, Pager } from '../../components/content'

const PATH = '/docs/adapters/tencent-scf'

const DECL = `
import { StoneApp } from '@stone-js/core'
import { Routing } from '@stone-js/router'
import { TencentScfHttp } from '@stone-js/tencent-scf-http-adapter'

@TencentScfHttp()   // Tencent SCF HTTP (API Gateway) trigger
@Routing()
@StoneApp({ name: 'tasks' })
export class Application {}
`

const IMP = `
import { defineStoneApp } from '@stone-js/core'
import { routerBlueprint } from '@stone-js/router'
import { tencentScfHttpAdapterBlueprint } from '@stone-js/tencent-scf-http-adapter'

export const App = defineStoneApp(
  { name: 'tasks' },
  [routerBlueprint, tencentScfHttpAdapterBlueprint]
)
`

const ENTRY_DECL = `
import { stoneApp } from '@stone-js/core'
import { Application } from './app/Application'

export const main_handler = await stoneApp({ modules: [Application] }).run()
`

const ENTRY_IMP = `
import { stoneApp } from '@stone-js/core'
import { App } from './app/Application'

export const main_handler = await stoneApp({ modules: [App] }).run()
`

const BODY_DECL = `
import { Configuration, IBlueprint } from '@stone-js/core'

@Configuration()
export class AppConfiguration {
  configure (blueprint: IBlueprint): void {
    blueprint.set('stone.http.body.limit', '1mb')
  }
}
`

const BODY_IMP = `
import { defineConfig, IBlueprint } from '@stone-js/core'

export const AppConfiguration = defineConfig((blueprint: IBlueprint) => {
  blueprint.set('stone.http.body.limit', '1mb')
})
`

const GENERIC_DECL = `
import { StoneApp, IncomingEvent, IEventHandler } from '@stone-js/core'
import { TencentScf } from '@stone-js/tencent-scf-adapter'

@TencentScf()
@StoneApp({ name: 'workers' })
export class Application implements IEventHandler<IncomingEvent> {
  async handle (event: IncomingEvent) {
    // The returned object is the result of the invocation
    return { trigger: event.get<string>('TriggerName'), status: 'processed' }
  }
}
`

const GENERIC_IMP = `
import { defineStoneApp, IncomingEvent } from '@stone-js/core'
import { tencentScfAdapterBlueprint } from '@stone-js/tencent-scf-adapter'

const handler = async (event: IncomingEvent) => {
  // The returned object is the result of the invocation
  return { trigger: event.get<string>('TriggerName'), status: 'processed' }
}

export const App = defineStoneApp(handler, { name: 'workers' }, [tencentScfAdapterBlueprint])
`

const RETHROW_DECL = `
import { StoneApp, IncomingEvent, IEventHandler } from '@stone-js/core'
import { TencentScf } from '@stone-js/tencent-scf-adapter'

@TencentScf({ rethrowOnError: false })   // stone.adapter.rethrowOnError
@StoneApp({ name: 'workers' })
export class Application implements IEventHandler<IncomingEvent> {
  async handle (event: IncomingEvent) {
    // Failures are yours to report: nothing rejects the invocation
    return { status: 'processed' }
  }
}
`

const RETHROW_IMP = `
import { defineStoneApp, defineConfig, IncomingEvent, IBlueprint } from '@stone-js/core'
import { TENCENT_SCF_PLATFORM, tencentScfAdapterBlueprint } from '@stone-js/tencent-scf-adapter'

const handler = async (event: IncomingEvent) => {
  // Failures are yours to report: nothing rejects the invocation
  return { status: 'processed' }
}

export const App = defineStoneApp(handler, { name: 'workers' }, [tencentScfAdapterBlueprint])

export const AppConfig = defineConfig({
  afterConfigure (blueprint: IBlueprint) {
    if (blueprint.is('stone.adapter.platform', TENCENT_SCF_PLATFORM)) {
      blueprint.set('stone.adapter.rethrowOnError', false)
    }
  }
})
`

/**
 * Adapters: Tencent Cloud SCF (HTTP).
 */
@Page(PATH, { layout: 'docs' })
export class TencentScf implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'Tencent Cloud SCF adapter',
      description: 'Run your domain on Tencent Cloud Serverless Cloud Function HTTP triggers, unchanged. The adapter maps the API Gateway proxy event to an intention and back. A generic adapter handles the other triggers.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Adapters' title='Tencent Cloud SCF' />
        <Lead>
          Tencent Cloud Serverless Cloud Function fronts HTTP with API Gateway's proxy integration: the
          function is invoked with a proxy event (<code>httpMethod</code>, <code>path</code>,
          <code> headers</code>, <code>queryString</code>, <code>body</code>) and returns
          <code> {'{ statusCode, headers, body, isBase64Encoded }'}</code>.
          <code> @stone-js/tencent-scf-http-adapter</code> maps that to an intention, runs your kernel,
          and returns the response, so your routes run on SCF unchanged.
        </Lead>

        <H2>Install</H2>
        <Code file='terminal' lang='bash'>{`npm i @stone-js/tencent-scf-http-adapter`}</Code>

        <H2>Enable it</H2>
        <p>
          Add the decorator (or the blueprint) to the manifest. Your routes, validation, cookies and
          request/response model are the runtime-agnostic ones from <code>@stone-js/http-core</code>;
          nothing in the domain changes.
        </p>
        <CodeTabs file='app/Application.ts' decl={DECL} imp={IMP} />

        <H3>Register the handler</H3>
        <p>
          <code>run()</code> returns the <code>(event, context)</code> handler SCF invokes. The
          package is an ES module, so the function entry is one too: export the handler under the
          name your function is configured to call.
        </p>
        <CodeTabs file='index.ts' decl={ENTRY_DECL} imp={ENTRY_IMP} />

        <Callout kind='note' title='Enable proxy integration'>
          Turn on API Gateway's proxy integration ("集成响应") and base64 for binary so SCF passes the
          full request event and returns the structured response the adapter builds.
        </Callout>

        <H3>Request bodies</H3>
        <p>
          The adapter reads the body for you, according to the request's <code>Content-Type</code>,
          with nothing to add to your configuration:
        </p>
        <div className='table-wrap'>
          <table>
            <thead><tr><th>The request</th><th><code>event.body</code> in your handler</th></tr></thead>
            <tbody>
              <tr><td><code>application/json</code></td><td>the parsed value (<code>{'{}'}</code> when the body is empty)</td></tr>
              <tr><td><code>application/x-www-form-urlencoded</code></td><td>a <code>URLSearchParams</code></td></tr>
              <tr><td><code>text/*</code></td><td>a string</td></tr>
              <tr><td>binary (<code>application/octet-stream</code>, base64 encoded by the gateway)</td><td>a <code>Buffer</code> with the exact bytes</td></tr>
            </tbody>
          </table>
        </div>
        <p>
          The untouched payload stays on <code>event.metadata.rawBody</code> (a string, or a
          <code> Buffer</code> for a binary body). A body the client sent that
          cannot be read is answered by the adapter, before your handler runs, as the client's mistake
          and not as a server error. The failure is still logged.
        </p>
        <div className='table-wrap'>
          <table>
            <thead><tr><th>The request</th><th>The adapter answers</th></tr></thead>
            <tbody>
              <tr><td>A JSON body that is not valid JSON</td><td><code>400 Bad Request</code></td></tr>
              <tr><td>A body larger than <code>stone.http.body.limit</code> (<code>100kb</code> by default)</td><td><code>413 Payload Too Large</code></td></tr>
            </tbody>
          </table>
        </div>
        <p>
          The error is a <code>TencentScfHttpAdapterError</code>, so an error handler registered for
          it receives these two cases; it carries a <code>statusCode</code>, which is what a custom
          handler should read. To accept larger bodies, raise the limit:
        </p>
        <CodeTabs file='app/AppConfiguration.ts' decl={BODY_DECL} imp={BODY_IMP} />

        <H2>Generic (non-HTTP) triggers</H2>
        <p>
          For triggers that are not HTTP, a COS object change, a CMQ/TDMQ message, a Timer or CKafka
          records, use the generic <code>@stone-js/tencent-scf-adapter</code> with
          <code> @TencentScf()</code>. The function is invoked with <code>(event, context)</code>. When
          the event is an object (the JSON document of a Timer, COS or CMQ trigger), its properties are
          the event's metadata, so <code>event.get('TriggerName')</code> reads them and one handler can
          dispatch on the trigger. When it is not an object (a string), the metadata stays empty and
          the event is on <code>event.source.rawEvent</code>. The invocation context is on
          <code> event.source.rawContext</code>.
        </p>
        <Code file='terminal' lang='bash'>{`npm i @stone-js/tencent-scf-adapter`}</Code>
        <CodeTabs file='app/Application.ts' decl={GENERIC_DECL} imp={GENERIC_IMP} />
        <p>
          The function entry is the same one as above: pass the generic app to
          <code> stoneApp</code> and export <code>main_handler</code>.
        </p>

        <H3>What your handler returns</H3>
        <p>
          When your handler returns an object, its properties are the result of the invocation, which
          is what a function invoked directly gets back. A handler that returns nothing answers with an
          empty response. A value that is not a plain object (a string, a number, an array) is not
          forwarded.
        </p>

        <H3>Failures and retries</H3>
        <p>
          SCF treats an invocation as failed only when the handler rejects, which is what triggers its
          retry and dead-letter policy. When your handler throws, the adapter handles the error as
          usual (hooks, error handlers, logging, <code>onTerminate</code>) and then rejects with the
          original error, so the platform sees the failure instead of acknowledging the event.
        </p>
        <p>
          A failure before the handler runs fails the invocation the same way. The kernel is built for
          each event, so an <code>onInit</code> hook runs on every invocation, not only on a cold
          start: one that throws fails every invocation, the handler does not run, and
          <code> onTerminate</code> still does. A failure while the module starts, an
          <code> onStart</code> hook that throws, rejects <code>run()</code> itself, so the top-level
          <code> await</code> of your entry fails before any invocation.
        </p>
        <p>
          An app that reports its own failures can opt out with
          <code> stone.adapter.rethrowOnError = false</code>. The invocation then resolves with the
          error handler's response (<code>{'{ statusCode: 500 }'}</code> by default) instead of failing,
          and the error is still logged.
        </p>
        <CodeTabs file='app/Application.ts' decl={RETHROW_DECL} imp={RETHROW_IMP} />
        <Callout kind='important' title='Set it in afterConfigure, and mind what it gives up'>
          The adapter in use is copied to <code>stone.adapter</code> after your <code>configure</code>
          step has run, so a plain <code>defineConfig((blueprint) =&gt; blueprint.set(...))</code> that
          sets this key has no effect. Use <code>afterConfigure</code> as above, or the decorator
          option. And with the opt-out on, a handler that throws does not fail the invocation: the
          platform sees a success and does not retry.
        </Callout>

        <H2>Deploy</H2>
        <p>
          Build the function output and deploy with Serverless Framework or the console. The
          per-invocation model matches the Continuum's per-event context exactly.
        </p>
        <Code file='terminal' lang='bash'>{`npm run build
serverless deploy`}</Code>

        <H2>Triggers</H2>
        <PropsTable nameHeader='Package' rows={[
          { name: '@stone-js/tencent-scf-http-adapter', type: '@TencentScfHttp', desc: 'HTTP-triggered functions (API Gateway proxy event). Use with @Routing.' },
          { name: '@stone-js/tencent-scf-adapter', type: '@TencentScf', desc: 'Generic event triggers (COS, CMQ/TDMQ, Timer, CKafka). A failed invocation rejects.' }
        ]} />

        <H3>Adapter options</H3>
        <PropsTable nameHeader='Key' rows={[
          { name: 'stone.adapter.rethrowOnError', type: 'boolean', default: 'true', desc: 'Generic adapter. Reject the invocation when the handler throws, so SCF applies its retry and dead-letter policy. Set it on the adapter configuration: rethrowOnError in the @TencentScf() options, or afterConfigure for the imperative form.' },
          { name: 'stone.http.body.limit', type: 'string', default: "'100kb'", desc: 'HTTP adapter. The largest request body the adapter reads; a bigger one is answered 413.' }
        ]} />

        <Callout kind='future' title='Stack it to keep options open'>
          Add <code>@NodeHttp()</code> or <code>@Fetch()</code> alongside
          <code> @TencentScfHttp()</code> and the same build runs locally on Node, on the edge, and on
          SCF; the runtime that receives the request collapses the choice.
        </Callout>

        <SeeAlso links={[
          { title: 'Edge & Serverless context', path: '/docs/contexts/edge' },
          { title: 'AWS Lambda adapter', path: '/docs/adapters/aws-lambda' },
          { title: 'Alibaba Cloud FC adapter', path: '/docs/adapters/alibaba-fc' },
          { title: 'Superposition & collapse', path: '/docs/foundations/superposition' }
        ]} />
        <Pager {...siblings(PATH)} />
      </>
    )
  }
}

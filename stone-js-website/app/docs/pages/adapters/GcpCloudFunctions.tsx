import { JSX } from 'react'
import { Code, CodeTabs } from '../../components/Code'
import { siblings } from '../../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, H3, Callout, PropsTable, SeeAlso, Pager } from '../../components/content'

const PATH = '/docs/adapters/gcp-cloud-functions'

const DECL = `
import { StoneApp } from '@stone-js/core'
import { Routing } from '@stone-js/router'
import { GcpCloudFunctionsHttp } from '@stone-js/gcp-cloud-functions-http-adapter'

@GcpCloudFunctionsHttp()   // Cloud Functions HTTP trigger
@Routing()
@StoneApp({ name: 'tasks' })
export class Application {}
`

const IMP = `
import { defineStoneApp } from '@stone-js/core'
import { routerBlueprint } from '@stone-js/router'
import { gcpCloudFunctionsHttpAdapterBlueprint } from '@stone-js/gcp-cloud-functions-http-adapter'

export const App = defineStoneApp(
  { name: 'tasks' },
  [routerBlueprint, gcpCloudFunctionsHttpAdapterBlueprint]
)
`

const ENTRY_DECL = `
import * as functions from '@google-cloud/functions-framework'
import { stoneApp } from '@stone-js/core'
import { Application } from './app/Application'

functions.http('stone', await stoneApp({ modules: [Application] }).run())
`

const ENTRY_IMP = `
import * as functions from '@google-cloud/functions-framework'
import { stoneApp } from '@stone-js/core'
import { App } from './app/Application'

functions.http('stone', await stoneApp({ modules: [App] }).run())
`

const GENERIC_DECL = `
import { StoneApp, IncomingEvent, IEventHandler } from '@stone-js/core'
import { GcpCloudFunctions } from '@stone-js/gcp-cloud-functions-adapter'

@GcpCloudFunctions()
@StoneApp({ name: 'workers' })
export class Application implements IEventHandler<IncomingEvent> {
  async handle (event: IncomingEvent) {
    if (event.get<string>('type') === 'google.cloud.pubsub.topic.v1.messagePublished') {
      // Handle the Pub/Sub message
    }
  }
}
`

const GENERIC_IMP = `
import { defineStoneApp, IncomingEvent } from '@stone-js/core'
import { gcpCloudFunctionsAdapterBlueprint } from '@stone-js/gcp-cloud-functions-adapter'

const handler = async (event: IncomingEvent) => {
  if (event.get<string>('type') === 'google.cloud.pubsub.topic.v1.messagePublished') {
    // Handle the Pub/Sub message
  }
}

export const App = defineStoneApp(handler, { name: 'workers' }, [gcpCloudFunctionsAdapterBlueprint])
`

const GENERIC_ENTRY_DECL = `
import * as functions from '@google-cloud/functions-framework'
import { stoneApp } from '@stone-js/core'
import { Application } from './app/Application'

functions.cloudEvent('stone', await stoneApp({ modules: [Application] }).run())
`

const GENERIC_ENTRY_IMP = `
import * as functions from '@google-cloud/functions-framework'
import { stoneApp } from '@stone-js/core'
import { App } from './app/Application'

functions.cloudEvent('stone', await stoneApp({ modules: [App] }).run())
`

const RETHROW_DECL = `
import { StoneApp, IncomingEvent, IEventHandler } from '@stone-js/core'
import { GcpCloudFunctions } from '@stone-js/gcp-cloud-functions-adapter'

@GcpCloudFunctions({ rethrowOnError: false })   // stone.adapter.rethrowOnError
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
import { GCP_CLOUD_FUNCTIONS_PLATFORM, gcpCloudFunctionsAdapterBlueprint } from '@stone-js/gcp-cloud-functions-adapter'

const handler = async (event: IncomingEvent) => {
  // Failures are yours to report: nothing rejects the invocation
  return { status: 'processed' }
}

export const App = defineStoneApp(handler, { name: 'workers' }, [gcpCloudFunctionsAdapterBlueprint])

export const AppConfig = defineConfig({
  afterConfigure (blueprint: IBlueprint) {
    if (blueprint.is('stone.adapter.platform', GCP_CLOUD_FUNCTIONS_PLATFORM)) {
      blueprint.set('stone.adapter.rethrowOnError', false)
    }
  }
})
`

/**
 * Adapters: GCP Cloud Functions (HTTP).
 */
@Page(PATH, { layout: 'docs' })
export class GcpCloudFunctions implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'GCP Cloud Functions adapter',
      description: 'Run your domain on Google Cloud Functions: an HTTP adapter for HTTP triggers, and a generic adapter for CloudEvents (Pub/Sub, Storage, Eventarc) whose failures reach the platform.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Adapters' title='GCP Cloud Functions' />
        <Lead>
          Google Cloud Functions invokes an HTTP function with the Functions Framework's
          plain <code>(req, res)</code> signature. <code>@stone-js/gcp-cloud-functions-http-adapter</code>
          maps that call to an intention, runs your kernel, and writes the response back, so your
          routes run on Cloud Functions unchanged.
        </Lead>

        <H2>Install</H2>
        <Code file='terminal' lang='bash'>{`npm i @stone-js/gcp-cloud-functions-http-adapter`}</Code>

        <H2>Enable it</H2>
        <p>
          Add the decorator (or the blueprint) to the manifest. Your routes, validation, cookies and
          file uploads are the runtime-agnostic ones from <code>@stone-js/http-core</code>; nothing in
          the domain changes.
        </p>
        <CodeTabs file='app/Application.ts' decl={DECL} imp={IMP} />

        <H3>Register the handler</H3>
        <p>
          <code>run()</code> returns the <code>(req, res)</code> handler you register with the
          Functions Framework. Build the app with <code>stoneApp({'{ modules: [...] }'})</code>.
        </p>
        <CodeTabs file='index.ts' decl={ENTRY_DECL} imp={ENTRY_IMP} />

        <H3>Request bodies</H3>
        <p>
          The Functions Framework consumes the request stream before your handler runs and hands it the
          already-parsed <code>body</code> and the untouched <code>rawBody</code>. The adapter reads
          both, so JSON, form and text bodies work with zero configuration: <code>event.body</code> is
          the parsed value (an object for JSON and form bodies, a string for text), or a
          <code> Buffer</code> of the exact bytes for a binary body such as
          <code> application/octet-stream</code>.
        </p>
        <p>
          The payload as the client sent it stays available as text on
          <code> event.metadata.rawBody</code>, for webhook signature checks. That text is the bytes
          decoded as UTF-8, so for a binary body it is not the bytes the client sent: read the exact
          bytes from <code>event.body</code> or from <code>event.source.rawEvent.rawBody</code>.
        </p>

        <Callout kind='note' title='Cloud Run needs no adapter'>
          Cloud Run runs a container with an ordinary long-running HTTP server. Use
          <code> @stone-js/node-http-adapter</code> there as-is, this adapter is specifically for the
          event-driven Cloud Functions runtime (1st and 2nd gen).
        </Callout>

        <H2>Generic (non-HTTP) triggers</H2>
        <p>
          For events that are not HTTP, a Pub/Sub message, a Cloud Storage change, an Eventarc or
          scheduler event, use the generic <code>@stone-js/gcp-cloud-functions-adapter</code> with
          <code> @GcpCloudFunctions()</code>. Every 2nd-gen trigger arrives as a CloudEvent; the adapter
          normalizes it into an intention whose metadata carries the whole CloudEvent (its
          <code> type</code>, <code>source</code>, <code>subject</code>, <code>id</code>,
          <code> time</code> and trigger-specific <code>data</code>), so one handler can dispatch on the
          event type.
        </p>
        <Code file='terminal' lang='bash'>{`npm i @stone-js/gcp-cloud-functions-adapter`}</Code>
        <CodeTabs file='app/Application.ts' decl={GENERIC_DECL} imp={GENERIC_IMP} />

        <H3>Register the CloudEvent handler</H3>
        <p>
          <code>run()</code> returns the CloudEvent handler you register with the Functions Framework,
          then deploy against the trigger, e.g. <code>--trigger-topic</code> for Pub/Sub.
        </p>
        <CodeTabs file='index.ts' decl={GENERIC_ENTRY_DECL} imp={GENERIC_ENTRY_IMP} />
        <p>
          The handler declares one parameter, the event. The Functions Framework reads the number of
          declared parameters to decide how it waits for a function: one that declares a second
          parameter is taken for a callback-style function, and the framework then sends no response
          until that callback is called, which never happens. With one parameter the handler is a
          promise-style function and answers when the event is handled. A 1st-gen background function
          <code> (data, context)</code> works too: the optional second argument reaches your handler as
          <code> event.source.rawContext</code>.
        </p>

        <H3>What your handler returns</H3>
        <p>
          The Functions Framework does not use the return value of an event trigger, so the adapter
          does not forward it: the response stays empty whatever the handler returns. Report the
          outcome of an event through its side effects, or through a failure.
        </p>

        <H3>Failures and retries</H3>
        <p>
          Cloud Functions treats an event-driven invocation as failed only when the handler rejects,
          which is what triggers the platform's retry policy. When your handler throws, the adapter
          handles the error as usual (hooks, error handlers, logging, <code>onTerminate</code>) and then
          rejects with the original error, so the platform sees the failure instead of acknowledging
          the event.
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
          Build the function output and deploy the HTTP trigger. The built
          <code> dist/server.mjs</code> exports the handler as <code>stone</code>, the name the
          <code> --entry-point</code> flag below points at.
        </p>
        <Code file='terminal' lang='bash'>{`npm run build    # produces dist/server.mjs
gcloud functions deploy tasks \\
  --gen2 --runtime=nodejs22 \\
  --trigger-http --entry-point=stone --allow-unauthenticated`}</Code>
        <p>
          The ephemeral per-invocation container matches the Continuum's per-event model exactly: the
          context is created for the request and collapses after it.
        </p>

        <H2>Triggers</H2>
        <PropsTable nameHeader='Package' rows={[
          { name: '@stone-js/gcp-cloud-functions-http-adapter', type: '@GcpCloudFunctionsHttp', desc: 'HTTP-triggered functions (Functions Framework req/res). Use with @Routing.' },
          { name: '@stone-js/gcp-cloud-functions-adapter', type: '@GcpCloudFunctions', desc: 'Generic CloudEvents triggers (Pub/Sub, Cloud Storage, Eventarc, schedulers). A failed invocation rejects.' }
        ]} />

        <H3>Adapter options</H3>
        <PropsTable nameHeader='Key' rows={[
          { name: 'stone.adapter.rethrowOnError', type: 'boolean', default: 'true', desc: 'Generic adapter. Reject the invocation when the handler throws, so Cloud Functions applies its retry policy. Set it on the adapter configuration: rethrowOnError in the @GcpCloudFunctions() options, or afterConfigure for the imperative form.' }
        ]} />

        <Callout kind='future' title='Stack it to keep options open'>
          Add <code>@NodeHttp()</code> or <code>@Fetch()</code> alongside
          <code> @GcpCloudFunctionsHttp()</code> and the same build runs locally on Node, on the edge,
          and on Cloud Functions; the runtime that receives the request collapses the choice.
        </Callout>

        <SeeAlso links={[
          { title: 'Edge & Serverless context', path: '/docs/contexts/edge' },
          { title: 'Node HTTP adapter', path: '/docs/adapters/node-http' },
          { title: 'AWS Lambda adapter', path: '/docs/adapters/aws-lambda' },
          { title: 'Superposition & collapse', path: '/docs/foundations/superposition' }
        ]} />
        <Pager {...siblings(PATH)} />
      </>
    )
  }
}

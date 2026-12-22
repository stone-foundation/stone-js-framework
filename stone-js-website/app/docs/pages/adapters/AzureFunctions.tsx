import { JSX } from 'react'
import { Code, CodeTabs } from '../../components/Code'
import { siblings } from '../../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, H3, Callout, PropsTable, SeeAlso, Pager } from '../../components/content'

const PATH = '/docs/adapters/azure-functions'

const DECL = `
import { StoneApp } from '@stone-js/core'
import { Routing } from '@stone-js/router'
import { AzureFunctionsHttp } from '@stone-js/azure-functions-http-adapter'

@AzureFunctionsHttp()   // Azure Functions v4 HTTP trigger
@Routing()
@StoneApp({ name: 'tasks' })
export class Application {}
`

const IMP = `
import { defineStoneApp } from '@stone-js/core'
import { routerBlueprint } from '@stone-js/router'
import { azureFunctionsHttpAdapterBlueprint } from '@stone-js/azure-functions-http-adapter'

export const App = defineStoneApp(
  { name: 'tasks' },
  [routerBlueprint, azureFunctionsHttpAdapterBlueprint]
)
`

const ENTRY_DECL = `
import { app } from '@azure/functions'
import { stoneApp } from '@stone-js/core'
import { Application } from '../../app/Application'

app.http('stone', {
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  authLevel: 'anonymous',
  route: '{*path}',
  handler: await stoneApp({ modules: [Application] }).run()
})
`

const ENTRY_IMP = `
import { app } from '@azure/functions'
import { stoneApp } from '@stone-js/core'
import { App } from '../../app/Application'

app.http('stone', {
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  authLevel: 'anonymous',
  route: '{*path}',
  handler: await stoneApp({ modules: [App] }).run()
})
`

const GENERIC_DECL = `
import { StoneApp, IncomingEvent, IEventHandler } from '@stone-js/core'
import { AzureFunctions } from '@stone-js/azure-functions-adapter'

@AzureFunctions()
@StoneApp({ name: 'workers' })
export class Application implements IEventHandler<IncomingEvent> {
  async handle (event: IncomingEvent) {
    // The returned object is the response the Functions host receives
    return { order: event.get<string>('order'), status: 'processed' }
  }
}
`

const GENERIC_IMP = `
import { defineStoneApp, IncomingEvent } from '@stone-js/core'
import { azureFunctionsAdapterBlueprint } from '@stone-js/azure-functions-adapter'

const handler = async (event: IncomingEvent) => {
  // The returned object is the response the Functions host receives
  return { order: event.get<string>('order'), status: 'processed' }
}

export const App = defineStoneApp(handler, { name: 'workers' }, [azureFunctionsAdapterBlueprint])
`

const GENERIC_ENTRY_DECL = `
import { app } from '@azure/functions'
import { stoneApp } from '@stone-js/core'
import { Application } from '../../app/Application'

app.storageQueue('stone', {
  queueName: 'jobs',
  connection: 'AzureWebJobsStorage',
  handler: await stoneApp({ modules: [Application] }).run()
})
`

const GENERIC_ENTRY_IMP = `
import { app } from '@azure/functions'
import { stoneApp } from '@stone-js/core'
import { App } from '../../app/Application'

app.storageQueue('stone', {
  queueName: 'jobs',
  connection: 'AzureWebJobsStorage',
  handler: await stoneApp({ modules: [App] }).run()
})
`

const RETHROW_DECL = `
import { StoneApp, IncomingEvent, IEventHandler } from '@stone-js/core'
import { AzureFunctions } from '@stone-js/azure-functions-adapter'

@AzureFunctions({ rethrowOnError: false })   // stone.adapter.rethrowOnError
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
import { AZURE_FUNCTIONS_PLATFORM, azureFunctionsAdapterBlueprint } from '@stone-js/azure-functions-adapter'

const handler = async (event: IncomingEvent) => {
  // Failures are yours to report: nothing rejects the invocation
  return { status: 'processed' }
}

export const App = defineStoneApp(handler, { name: 'workers' }, [azureFunctionsAdapterBlueprint])

export const AppConfig = defineConfig({
  afterConfigure (blueprint: IBlueprint) {
    if (blueprint.is('stone.adapter.platform', AZURE_FUNCTIONS_PLATFORM)) {
      blueprint.set('stone.adapter.rethrowOnError', false)
    }
  }
})
`

/**
 * Adapters: Azure Functions (HTTP).
 */
@Page(PATH, { layout: 'docs' })
export class AzureFunctions implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'Azure Functions adapter',
      description: 'Run your domain on Azure Functions v4 HTTP triggers, unchanged. Azure v4 is Web-standard (HttpRequest → HttpResponseInit), so the adapter maps it straight to an intention and back. A generic adapter handles the other triggers.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Adapters' title='Azure Functions' />
        <Lead>
          Azure Functions v4 invokes an HTTP-triggered function with a Web-standard
          <code> HttpRequest</code> and expects an <code>HttpResponseInit</code> back.
          <code> @stone-js/azure-functions-http-adapter</code> maps that request to an intention, runs
          your kernel, and builds the response object the host writes, so your routes run on Azure
          Functions unchanged.
        </Lead>

        <H2>Install</H2>
        <Code file='terminal' lang='bash'>{`npm i @stone-js/azure-functions-http-adapter`}</Code>

        <H2>Enable it</H2>
        <p>
          Add the decorator (or the blueprint) to the manifest. Because Azure v4 is Web-standard, the
          request normalization is the same one the Fetch adapter uses; only the response differs (an
          <code> HttpResponseInit</code> object rather than a <code>Response</code>).
        </p>
        <CodeTabs file='app/Application.ts' decl={DECL} imp={IMP} />

        <H3>Register the handler</H3>
        <p>
          <code>run()</code> returns the handler you register with <code>@azure/functions</code>. Build
          the app with <code>stoneApp({'{ modules: [...] }'})</code> and use a catch-all route so the
          universal router owns matching.
        </p>
        <CodeTabs file='src/functions/stone.ts' decl={ENTRY_DECL} imp={ENTRY_IMP} />

        <H3>Request bodies</H3>
        <p>
          The adapter reads the request once and exposes the untouched text on
          <code> event.metadata.rawBody</code> (a <code>Uint8Array</code> for a binary body). It parses
          two kinds of body into <code>event.body</code>: JSON (<code>application/json</code> or
          <code> +json</code>: an object or an array as it is, or <code>{'{ value }'}</code> when the
          JSON is a scalar, a number, a string, a boolean or <code>null</code>) and forms
          (<code>application/x-www-form-urlencoded</code>, a plain object of string fields). For
          any other body, text or binary, <code>event.body</code> is <code>{'{}'}</code> and the payload is
          on <code>event.metadata.rawBody</code>.
        </p>
        <Callout kind='important' title='A JSON body that does not parse is not an error here'>
          The Azure adapter does not answer <code>400</code> for a malformed JSON body. The handler
          runs with <code>event.body</code> equal to <code>{'{}'}</code>, the text is on
          <code> event.metadata.rawBody</code>, and the response is whatever your handler returns (a
          <code> 200</code> in the measurement). If your handler needs a valid body, check
          <code> event.metadata.rawBody</code> yourself. The adapter applies no size limit of its own
          either: <code>stone.http.body.limit</code> is not read by this adapter.
        </Callout>

        <H2>Generic (non-HTTP) triggers</H2>
        <p>
          For triggers that are not HTTP, a Queue Storage or Service Bus message, an Event Grid or
          Event Hub event, a Timer or a Blob, use the generic
          <code> @stone-js/azure-functions-adapter</code> with <code>@AzureFunctions()</code>. The host
          invokes your function with a trigger input and an <code>InvocationContext</code>. When the
          input is an object (a JSON queue message, an Event Grid event, a timer), its properties are
          the event's metadata, so <code>event.get('order')</code> reads them and one handler can
          dispatch on the trigger. When it is not an object (a text message, a blob delivered as a
          <code> Buffer</code>), the metadata stays empty and the input is on
          <code> event.source.rawEvent</code>. The invocation context, <code>triggerMetadata</code>
          included, is on <code>event.source.rawContext</code>.
        </p>
        <Code file='terminal' lang='bash'>{`npm i @stone-js/azure-functions-adapter`}</Code>
        <CodeTabs file='app/Application.ts' decl={GENERIC_DECL} imp={GENERIC_IMP} />
        <p>
          Register the returned handler with the matching binding, e.g.
          <code> app.storageQueue(...)</code> or <code>app.serviceBusQueue(...)</code>:
        </p>
        <CodeTabs file='src/functions/stone.ts' decl={GENERIC_ENTRY_DECL} imp={GENERIC_ENTRY_IMP} />

        <H3>What your handler returns</H3>
        <p>
          When your handler returns an object, its properties are the response the Functions host
          receives, which is what an output binding (<code>return: output.storageQueue(...)</code>)
          takes. A handler that returns nothing answers with an empty response. A value that is not a
          plain object (a string, a number, an array) is not forwarded.
        </p>

        <H3>Failures and retries</H3>
        <p>
          Azure treats a trigger invocation as failed only when the handler rejects, which is what
          triggers the trigger's retry and poison-queue policy. When your handler throws, the adapter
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
          host sees a success.
        </Callout>

        <H2>Deploy</H2>
        <p>
          Build the function output and deploy with the Azure Functions Core Tools or your IaC of
          choice. The per-invocation model matches the Continuum's per-event context exactly.
        </p>
        <Code file='terminal' lang='bash'>{`npm run build
func azure functionapp publish <your-app-name>`}</Code>

        <H2>Which adapter</H2>
        <PropsTable nameHeader='Package' rows={[
          { name: '@stone-js/azure-functions-http-adapter', type: '@AzureFunctionsHttp', desc: 'HTTP-triggered functions (v4 HttpRequest → HttpResponseInit). Use with @Routing.' },
          { name: '@stone-js/azure-functions-adapter', type: '@AzureFunctions', desc: 'Generic non-HTTP triggers (Queue Storage, Service Bus, Event Grid, Timer, Blob). A failed invocation rejects.' }
        ]} />

        <H3>Adapter options</H3>
        <PropsTable nameHeader='Key' rows={[
          { name: 'stone.adapter.rethrowOnError', type: 'boolean', default: 'true', desc: 'Generic adapter. Reject the invocation when the handler throws, so Azure applies the trigger retry and poison-queue policy. Set it on the adapter configuration: rethrowOnError in the @AzureFunctions() options, or afterConfigure for the imperative form.' }
        ]} />

        <Callout kind='future' title='Stack it to keep options open'>
          Add <code>@NodeHttp()</code> or <code>@Fetch()</code> alongside
          <code> @AzureFunctionsHttp()</code> and the same build runs locally on Node, on the edge, and
          on Azure Functions; the runtime that receives the request collapses the choice.
        </Callout>

        <SeeAlso links={[
          { title: 'Edge & Serverless context', path: '/docs/contexts/edge' },
          { title: 'Fetch adapter', path: '/docs/adapters/fetch' },
          { title: 'GCP Cloud Functions adapter', path: '/docs/adapters/gcp-cloud-functions' },
          { title: 'Superposition & collapse', path: '/docs/foundations/superposition' }
        ]} />
        <Pager {...siblings(PATH)} />
      </>
    )
  }
}

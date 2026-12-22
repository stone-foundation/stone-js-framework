import { JSX } from 'react'
import { Code, CodeTabs } from '../../components/Code'
import { siblings } from '../../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, H3, Callout, PropsTable, SeeAlso, Pager } from '../../components/content'

const PATH = '/docs/adapters/alibaba-fc'

const DECL = `
import { StoneApp } from '@stone-js/core'
import { Routing } from '@stone-js/router'
import { AlibabaFcHttp } from '@stone-js/alibaba-fc-http-adapter'

@AlibabaFcHttp()   // Alibaba FC HTTP trigger
@Routing()
@StoneApp({ name: 'tasks' })
export class Application {}
`

const IMP = `
import { defineStoneApp } from '@stone-js/core'
import { routerBlueprint } from '@stone-js/router'
import { alibabaFcHttpAdapterBlueprint } from '@stone-js/alibaba-fc-http-adapter'

export const App = defineStoneApp(
  { name: 'tasks' },
  [routerBlueprint, alibabaFcHttpAdapterBlueprint]
)
`

const ENTRY_DECL = `
import { stoneApp } from '@stone-js/core'
import { Application } from './app/Application'

export const handler = await stoneApp({ modules: [Application] }).run()
`

const ENTRY_IMP = `
import { stoneApp } from '@stone-js/core'
import { App } from './app/Application'

export const handler = await stoneApp({ modules: [App] }).run()
`

const GENERIC_DECL = `
import { StoneApp, IncomingEvent, IEventHandler } from '@stone-js/core'
import { AlibabaFc } from '@stone-js/alibaba-fc-adapter'

@AlibabaFc()
@StoneApp({ name: 'workers' })
export class Application implements IEventHandler<IncomingEvent> {
  async handle (event: IncomingEvent) {
    // FC hands an event function its payload as a Buffer: read it from the source
    const payload = JSON.parse(String((event.source as { rawEvent: Buffer }).rawEvent)) as { triggerName: string }

    // The returned object is the result of the invocation
    return { trigger: payload.triggerName, status: 'processed' }
  }
}
`

const GENERIC_IMP = `
import { defineStoneApp, IncomingEvent } from '@stone-js/core'
import { alibabaFcAdapterBlueprint } from '@stone-js/alibaba-fc-adapter'

const handler = async (event: IncomingEvent) => {
  // FC hands an event function its payload as a Buffer: read it from the source
  const payload = JSON.parse(String((event.source as { rawEvent: Buffer }).rawEvent)) as { triggerName: string }

  // The returned object is the result of the invocation
  return { trigger: payload.triggerName, status: 'processed' }
}

export const App = defineStoneApp(handler, { name: 'workers' }, [alibabaFcAdapterBlueprint])
`

const RETHROW_DECL = `
import { StoneApp, IncomingEvent, IEventHandler } from '@stone-js/core'
import { AlibabaFc } from '@stone-js/alibaba-fc-adapter'

@AlibabaFc({ rethrowOnError: false })   // stone.adapter.rethrowOnError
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
import { ALIBABA_FC_PLATFORM, alibabaFcAdapterBlueprint } from '@stone-js/alibaba-fc-adapter'

const handler = async (event: IncomingEvent) => {
  // Failures are yours to report: nothing rejects the invocation
  return { status: 'processed' }
}

export const App = defineStoneApp(handler, { name: 'workers' }, [alibabaFcAdapterBlueprint])

export const AppConfig = defineConfig({
  afterConfigure (blueprint: IBlueprint) {
    if (blueprint.is('stone.adapter.platform', ALIBABA_FC_PLATFORM)) {
      blueprint.set('stone.adapter.rethrowOnError', false)
    }
  }
})
`

/**
 * Adapters: Alibaba Cloud Function Compute (HTTP).
 */
@Page(PATH, { layout: 'docs' })
export class AlibabaFc implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'Alibaba Cloud Function Compute adapter',
      description: 'Run your domain on Alibaba Cloud Function Compute HTTP triggers, unchanged. The adapter maps FC\'s (req, resp, context) handler to an intention and back. A generic adapter handles the other triggers.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Adapters' title='Alibaba Cloud Function Compute' />
        <Lead>
          Alibaba Cloud Function Compute is the largest serverless platform in China, with a global
          footprint. Its HTTP trigger (FC 2.0) invokes the function with
          <code> (req, resp, context)</code>, a plain request (body pre-read into a
          <code> Buffer</code>) and an imperative response. <code>@stone-js/alibaba-fc-http-adapter</code>
          maps that to an intention, runs your kernel, and writes the response, so your routes run on
          FC unchanged.
        </Lead>

        <H2>Install</H2>
        <Code file='terminal' lang='bash'>{`npm i @stone-js/alibaba-fc-http-adapter`}</Code>

        <H2>Enable it</H2>
        <p>
          Add the decorator (or the blueprint) to the manifest. Your routes, validation, cookies and
          request/response model are the runtime-agnostic ones from <code>@stone-js/http-core</code>;
          nothing in the domain changes.
        </p>
        <CodeTabs file='app/Application.ts' decl={DECL} imp={IMP} />

        <H3>Register the handler</H3>
        <p>
          <code>run()</code> returns the <code>(req, resp, context)</code> handler FC invokes. The
          package is an ES module, so the function entry is one too: export the handler under the
          name your function is configured to call.
        </p>
        <CodeTabs file='index.ts' decl={ENTRY_DECL} imp={ENTRY_IMP} />

        <Callout kind='note' title='FC 3.0 needs no adapter'>
          FC 3.0 runs a container with an ordinary HTTP server. Use
          <code> @stone-js/node-http-adapter</code> there as-is, this adapter is for the FC 2.0 HTTP
          trigger's <code>(req, resp, context)</code> model.
        </Callout>

        <H3>Request bodies</H3>
        <p>
          FC hands the adapter the body already read into a <code>Buffer</code>. The adapter exposes
          the untouched text on <code>event.metadata.rawBody</code> (a <code>Uint8Array</code> for a
          binary body) and parses two kinds of body into <code>event.body</code>: JSON
          (<code>application/json</code> or <code>+json</code>: an object or an array as it is, or
          <code> {'{ value }'}</code> when the JSON is a scalar, a number, a string, a boolean or
          <code> null</code>) and forms
          (<code>application/x-www-form-urlencoded</code>, a plain object of string fields). For any
          other body, text or binary, <code>event.body</code> is <code>{'{}'}</code> and the payload is
          on <code>event.metadata.rawBody</code>.
        </p>
        <Callout kind='important' title='A JSON body that does not parse is not an error here'>
          The Alibaba adapter does not answer <code>400</code> for a malformed JSON body. The handler
          runs with <code>event.body</code> equal to <code>{'{}'}</code>, the text is on
          <code> event.metadata.rawBody</code>, and the response is whatever your handler returns (a
          <code> 200</code> in the measurement). If your handler needs a valid body, check
          <code> event.metadata.rawBody</code> yourself. The adapter applies no size limit of its own
          either: <code>stone.http.body.limit</code> is not read by this adapter.
        </Callout>

        <H2>Generic (non-HTTP) triggers</H2>
        <p>
          For triggers that are not HTTP, an OSS object change, an MNS/queue message, a Timer or an
          EventBridge event, use the generic <code>@stone-js/alibaba-fc-adapter</code> with
          <code> @AlibabaFc()</code>. The function is invoked with <code>(event, context)</code>. FC
          hands a Node.js event function its payload as a <code>Buffer</code>, which is not an object of
          properties, so the event's metadata stays empty: read the payload from
          <code> event.source.rawEvent</code>, for instance
          <code> JSON.parse(event.source.rawEvent.toString())</code>, and dispatch on the trigger from
          there. (When the payload is already an object, its properties are the metadata.) The
          invocation context is on <code>event.source.rawContext</code>.
        </p>
        <Code file='terminal' lang='bash'>{`npm i @stone-js/alibaba-fc-adapter`}</Code>
        <CodeTabs file='app/Application.ts' decl={GENERIC_DECL} imp={GENERIC_IMP} />
        <p>
          The function entry is the same one as above: pass the generic app to
          <code> stoneApp</code> and export <code>handler</code>.
        </p>

        <H3>What your handler returns</H3>
        <p>
          When your handler returns an object, its properties are the result of the invocation, which
          is what a function invoked directly gets back. A handler that returns nothing answers with an
          empty response. A value that is not a plain object (a string, a number, an array, a
          <code> Buffer</code>) is not forwarded.
        </p>

        <H3>Failures and retries</H3>
        <p>
          FC treats an invocation as failed only when the handler rejects, which is what triggers its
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
          Build the function output and deploy with Serverless Devs (<code>s deploy</code>) or the
          console. The per-invocation container matches the Continuum's per-event context exactly.
        </p>
        <Code file='terminal' lang='bash'>{`npm run build
s deploy   # Serverless Devs`}</Code>

        <H2>Triggers</H2>
        <PropsTable nameHeader='Package' rows={[
          { name: '@stone-js/alibaba-fc-http-adapter', type: '@AlibabaFcHttp', desc: 'HTTP-triggered functions (FC 2.0 req/resp/context). Use with @Routing.' },
          { name: '@stone-js/alibaba-fc-adapter', type: '@AlibabaFc', desc: 'Generic event triggers (OSS, MNS, Timer, EventBridge, Log). A failed invocation rejects.' }
        ]} />

        <H3>Adapter options</H3>
        <PropsTable nameHeader='Key' rows={[
          { name: 'stone.adapter.rethrowOnError', type: 'boolean', default: 'true', desc: 'Generic adapter. Reject the invocation when the handler throws, so FC applies its retry and dead-letter policy. Set it on the adapter configuration: rethrowOnError in the @AlibabaFc() options, or afterConfigure for the imperative form.' }
        ]} />

        <Callout kind='future' title='Stack it to keep options open'>
          Add <code>@NodeHttp()</code> or <code>@Fetch()</code> alongside
          <code> @AlibabaFcHttp()</code> and the same build runs locally on Node, on the edge, and on
          Function Compute; the runtime that receives the request collapses the choice.
        </Callout>

        <SeeAlso links={[
          { title: 'Edge & Serverless context', path: '/docs/contexts/edge' },
          { title: 'Node HTTP adapter', path: '/docs/adapters/node-http' },
          { title: 'GCP Cloud Functions adapter', path: '/docs/adapters/gcp-cloud-functions' },
          { title: 'Superposition & collapse', path: '/docs/foundations/superposition' }
        ]} />
        <Pager {...siblings(PATH)} />
      </>
    )
  }
}

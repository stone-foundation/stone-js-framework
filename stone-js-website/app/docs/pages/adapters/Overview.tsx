import { JSX } from 'react'
import { CodeTabs } from '../../components/Code'
import { siblings } from '../../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, Callout, Aphorism, PropsTable, SeeAlso, Pager } from '../../components/content'

const PATH = '/docs/adapters'

const PIN_DECL = `
import { StoneApp } from '@stone-js/core'
import { Routing } from '@stone-js/router'
import { NodeHttp, NODE_HTTP_PLATFORM } from '@stone-js/node-http-adapter'
import { AwsLambdaHttp } from '@stone-js/aws-lambda-http-adapter'

@NodeHttp()
@AwsLambdaHttp()
@Routing()
@StoneApp({
  name: 'tasks',
  adapter: { platform: NODE_HTTP_PLATFORM }   // stone.adapter.platform: run on Node, wherever this starts
})
export class Application {}
`

const PIN_IMP = `
import { defineStoneApp } from '@stone-js/core'
import { routerBlueprint } from '@stone-js/router'
import { nodeHttpAdapterBlueprint, NODE_HTTP_PLATFORM } from '@stone-js/node-http-adapter'
import { awsLambdaHttpAdapterBlueprint } from '@stone-js/aws-lambda-http-adapter'

export const App = defineStoneApp(
  { name: 'tasks', adapter: { platform: NODE_HTTP_PLATFORM } },   // stone.adapter.platform
  [routerBlueprint, nodeHttpAdapterBlueprint, awsLambdaHttpAdapterBlueprint]
)
`

/**
 * Adapters: overview and catalog.
 */
@Page(PATH, { layout: 'docs' })
export class Overview implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'Adapters overview',
      description: 'Every adapter that ships, what it targets, and the one pattern they all share: add a decorator or a blueprint, deploy the same domain.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Adapters' title='Adapters' />
        <Lead>
          An adapter is a context: it captures a platform's cause, normalises it into an intention, and
          emits the result as a native effect. This section documents each first-party adapter A to Z.
          Adding one is always the same move, a decorator or a blueprint, and your domain never changes.
        </Lead>

        <H2>The shared pattern</H2>
        <p>
          Every adapter is enabled the same way: install the package, add its decorator to the manifest
          (or its blueprint imperatively), and deploy. Adapters stack, so several can coexist and the
          collapse to one happens at runtime.
        </p>
        <Aphorism>Install, decorate, deploy. The domain you wrote is already every one of these targets.</Aphorism>

        <H2>The catalog</H2>
        <PropsTable nameHeader='Adapter' rows={[
          { name: '@stone-js/node-http-adapter', type: '@NodeHttp', desc: 'A production HTTP server on Node.' },
          { name: '@stone-js/node-cli-adapter', type: '@NodeConsole', desc: 'Your handlers as CLI commands.' },
          { name: '@stone-js/fetch-adapter', type: '@Fetch', desc: 'One Web-standard adapter: Cloudflare, Deno, Bun, Vercel, Netlify.' },
          { name: '@stone-js/aws-lambda-http-adapter', type: '@AwsLambdaHttp', desc: 'HTTP events from API Gateway / Lambda.' },
          { name: '@stone-js/aws-lambda-adapter', type: '@AwsLambda', desc: 'Generic (non-HTTP) Lambda invocations. A failed invocation rejects, so the platform retries it.' },
          { name: '@stone-js/azure-functions-http-adapter', type: '@AzureFunctionsHttp', desc: 'Azure Functions v4 HTTP triggers.' },
          { name: '@stone-js/azure-functions-adapter', type: '@AzureFunctions', desc: 'Generic Azure triggers (queues, Event Grid, Timer, Blob). A failed invocation rejects.' },
          { name: '@stone-js/gcp-cloud-functions-http-adapter', type: '@GcpCloudFunctionsHttp', desc: 'Google Cloud Functions HTTP triggers.' },
          { name: '@stone-js/gcp-cloud-functions-adapter', type: '@GcpCloudFunctions', desc: 'Generic CloudEvents triggers (Pub/Sub, Storage, Eventarc). A failed invocation rejects.' },
          { name: '@stone-js/tencent-scf-http-adapter', type: '@TencentScfHttp', desc: 'Tencent Cloud SCF HTTP triggers (API Gateway proxy event).' },
          { name: '@stone-js/tencent-scf-adapter', type: '@TencentScf', desc: 'Generic SCF triggers (COS, CMQ/TDMQ, Timer). A failed invocation rejects.' },
          { name: '@stone-js/alibaba-fc-http-adapter', type: '@AlibabaFcHttp', desc: 'Alibaba Cloud Function Compute HTTP triggers (FC 2.0).' },
          { name: '@stone-js/alibaba-fc-adapter', type: '@AlibabaFc', desc: 'Generic FC triggers (OSS, MNS, Timer). A failed invocation rejects.' },
          { name: '@stone-js/browser-adapter', type: '@Browser', desc: 'Run in the browser (SPA, hydration).' },
          { name: '@stone-js/react-native-adapter', type: '@ReactNative', desc: 'Run on a phone (React Native / Expo): launch, deep links and in-app navigation.' }
        ]} />

        <H2>Choosing and stacking</H2>
        <p>
          Pick the adapter for where you deploy; stack several to keep the choice open until runtime.
          The pages that follow cover each one's install, decorator and blueprint, configuration keys,
          platform specifics and deployment.
        </p>

        <H2>How the adapter is selected</H2>
        <p>
          When several adapters are stacked, Stone.js resolves exactly one at run time, when the app
          runs, not when you build or deploy. A single adapter is the one. With several, the first of
          these that matches wins:
        </p>
        <ol>
          <li>the adapter marked <code>current: true</code>;</li>
          <li>the adapter whose <code>alias</code> is the one the app pins, <code>stone.adapter.alias</code>;</li>
          <li>the adapter whose <code>platform</code> is the one the app pins, <code>stone.adapter.platform</code>;</li>
          <li>the adapter marked <code>default: true</code>.</li>
        </ol>
        <p>
          Most apps never mark or pin anything: the adapters mark themselves. The Node HTTP adapter
          becomes the default when no stacked adapter is, and a cloud adapter becomes the default when
          it finds the environment variable its platform sets (<code>AWS_LAMBDA_FUNCTION_NAME</code> on
          Lambda). So the same artifact, with Node and Lambda stacked, collapses onto Node when you run
          it locally and onto Lambda when it runs there, decided freshly at run time on each host.
        </p>
        <p>
          To choose by hand, pin the adapter from the manifest. The <code>adapter</code> option of the
          app is <code>stone.adapter</code>, and the <code>platform</code> and <code>alias</code> it
          carries are read before the selection, so a pin wins over the environment.
        </p>
        <CodeTabs file='app/Application.ts' decl={PIN_DECL} imp={PIN_IMP} />
        <Callout kind='note' title='Mark a default, or pin, when you need to'>
          With one adapter, nothing to set. With several, the self-marking above is usually enough. When
          it is not, give one adapter <code>default: true</code>, or pin one as shown, so the selection
          is unambiguous. The option is named <code>adapter</code>: a key called
          {' '}<code>adapterAlias</code> on the manifest is not read.
        </Callout>

        <Callout kind='future' title='Not listed? Write it'>
          The core defines the boundary and nothing beyond it, so a runtime with no first-party adapter
          is one package away: capture, normalise, emit, register via a blueprint. See Write your own
          adapter.
        </Callout>

        <SeeAlso links={[
          { title: 'Adapters (concept)', path: '/docs/foundations/adapters' },
          { title: 'Write your own adapter', path: '/docs/extending/adapter' },
          { title: 'Superposition & collapse', path: '/docs/foundations/superposition' }
        ]} />
        <Pager {...siblings(PATH)} />
      </>
    )
  }
}

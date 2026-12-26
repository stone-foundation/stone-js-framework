import { JSX } from 'react'
import { Code, CodeTabs } from '../../components/Code'
import { siblings } from '../../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, H3, Callout, PropsTable, SeeAlso, Pager } from '../../components/content'

const PATH = '/docs/adapters/aws-lambda'

const DECL = `
import { StoneApp } from '@stone-js/core'
import { Routing } from '@stone-js/router'
import { AwsLambdaHttp } from '@stone-js/aws-lambda-http-adapter'

@AwsLambdaHttp()   // API Gateway / Function URL HTTP events
@Routing()
@StoneApp({ name: 'tasks' })
export class Application {}
`

const IMP = `
import { defineStoneApp } from '@stone-js/core'
import { routerBlueprint } from '@stone-js/router'
import { awsLambdaHttpAdapterBlueprint } from '@stone-js/aws-lambda-http-adapter'

export const App = defineStoneApp(
  { name: 'tasks' },
  [routerBlueprint, awsLambdaHttpAdapterBlueprint]
)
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
import { AwsLambda } from '@stone-js/aws-lambda-adapter'

@AwsLambda()
@StoneApp({ name: 'workers' })
export class Application implements IEventHandler<IncomingEvent> {
  async handle (event: IncomingEvent) {
    const records = event.get<Array<{ messageId: string, body: string }>>('Records', [])
    const failed = records.filter((record) => record.body === 'poison')

    // The returned object is the Lambda response: here, the records to retry
    return { batchItemFailures: failed.map((record) => ({ itemIdentifier: record.messageId })) }
  }
}
`

const GENERIC_IMP = `
import { defineStoneApp, IncomingEvent } from '@stone-js/core'
import { awsLambdaAdapterBlueprint } from '@stone-js/aws-lambda-adapter'

const handler = async (event: IncomingEvent) => {
  const records = event.get<Array<{ messageId: string, body: string }>>('Records', [])
  const failed = records.filter((record) => record.body === 'poison')

  // The returned object is the Lambda response: here, the records to retry
  return { batchItemFailures: failed.map((record) => ({ itemIdentifier: record.messageId })) }
}

export const App = defineStoneApp(handler, { name: 'workers' }, [awsLambdaAdapterBlueprint])
`

const RETHROW_DECL = `
import { StoneApp, IncomingEvent, IEventHandler } from '@stone-js/core'
import { AwsLambda } from '@stone-js/aws-lambda-adapter'

@AwsLambda({ rethrowOnError: false })   // stone.adapter.rethrowOnError
@StoneApp({ name: 'workers' })
export class Application implements IEventHandler<IncomingEvent> {
  async handle (event: IncomingEvent) {
    // Failures are yours to report: nothing rejects the invocation
    return { batchItemFailures: [] }
  }
}
`

const RETHROW_IMP = `
import { defineStoneApp, defineConfig, IncomingEvent, IBlueprint } from '@stone-js/core'
import { AWS_LAMBDA_PLATFORM, awsLambdaAdapterBlueprint } from '@stone-js/aws-lambda-adapter'

const handler = async (event: IncomingEvent) => {
  // Failures are yours to report: nothing rejects the invocation
  return { batchItemFailures: [] }
}

export const App = defineStoneApp(handler, { name: 'workers' }, [awsLambdaAdapterBlueprint])

export const AppConfig = defineConfig({
  afterConfigure (blueprint: IBlueprint) {
    if (blueprint.is('stone.adapter.platform', AWS_LAMBDA_PLATFORM)) {
      blueprint.set('stone.adapter.rethrowOnError', false)
    }
  }
})
`

/**
 * Adapters: AWS Lambda (HTTP + generic).
 */
@Page(PATH, { layout: 'docs' })
export class AwsLambda implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'AWS Lambda adapter',
      description: 'Run your domain on AWS Lambda: the HTTP adapter for API Gateway / Function URLs, and a generic adapter for non-HTTP invocations whose failures reach the platform.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Adapters' title='AWS Lambda' />
        <Lead>
          AWS Lambda has its own event shape, so it gets its own adapter, in two flavours: an HTTP
          adapter for API Gateway and Function URLs, and a generic adapter for everything else Lambda
          delivers (queues, schedules, custom events).
        </Lead>

        <H2>HTTP on Lambda</H2>
        <p>
          For a web API behind API Gateway or a Function URL, use
          <code> @stone-js/aws-lambda-http-adapter</code>. Your routes work unchanged; the adapter maps
          the Lambda HTTP event to an intention and the response back.
        </p>
        <Code file='terminal' lang='bash'>{`npm i @stone-js/aws-lambda-http-adapter`}</Code>
        <CodeTabs file='app/Application.ts' decl={DECL} imp={IMP} />

        <H3>Request bodies</H3>
        <p>
          The adapter reads the body according to the request's <code>Content-Type</code>, with
          nothing to add to your configuration. JSON becomes the parsed value, a form
          (<code>application/x-www-form-urlencoded</code>) a <code>URLSearchParams</code>, text a
          string, and binary (base64 encoded by API Gateway) a <code>Buffer</code>. The untouched
          payload stays on <code>event.metadata.rawBody</code> (a string, or a <code>Buffer</code> for
          a binary body).
        </p>
        <p>
          A body the client sent that cannot be read is answered by the adapter, before your handler
          runs, as the client's mistake and not as a server error. The failure is still logged.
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
          The error is an <code>AwsLambdaHttpAdapterError</code>, so an error handler registered for
          it receives these two cases; it carries a <code>statusCode</code>, which is what a custom
          handler should read. To accept larger bodies, raise the limit:
        </p>
        <CodeTabs file='app/AppConfiguration.ts' decl={BODY_DECL} imp={BODY_IMP} />

        <H2>Generic (non-HTTP) invocations</H2>
        <p>
          For events that are not HTTP, a queue message, a scheduled trigger, a custom payload, use the
          generic <code>@stone-js/aws-lambda-adapter</code> with <code>@AwsLambda()</code>. The same
          handler contract applies. When the payload is an object (an SQS batch, an EventBridge event),
          its properties are the event's metadata, so <code>event.get('Records')</code> reads them. The
          raw payload is on <code>event.source.rawEvent</code> and the Lambda context on
          <code> event.source.rawContext</code>.
        </p>
        <Code file='terminal' lang='bash'>{`npm i @stone-js/aws-lambda-adapter`}</Code>
        <CodeTabs file='app/Application.ts' decl={GENERIC_DECL} imp={GENERIC_IMP} />

        <H3>What your handler returns</H3>
        <p>
          When your handler returns an object, its properties are the Lambda response. A queue consumer
          reports the records it could not process by returning <code>batchItemFailures</code>, and a
          function invoked directly gets its result back. A handler that returns nothing answers with
          an empty response, which is what a fire-and-forget function needs. A value that is not a
          plain object (a string, a number, an array) is not forwarded: the response stays empty.
        </p>

        <H3>Failures and retries</H3>
        <p>
          Lambda treats an invocation as failed only when the handler rejects. That is what triggers
          the retries, the dead-letter queue and the <code>onFailure</code> destination of a queue,
          topic or event trigger. When your handler throws, the adapter handles the error as usual
          (hooks, error handlers, logging, <code>onTerminate</code>) and then rejects with the
          original error, so the platform sees the failure and applies its policy instead of
          acknowledging the event.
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
          An app that reports its own failures, for instance with <code>batchItemFailures</code>, can
          opt out with <code>stone.adapter.rethrowOnError = false</code>. The invocation then resolves
          with the error handler's response (<code>{'{ statusCode: 500 }'}</code> by default) instead
          of failing, the error is still logged, and Lambda counts the invocation as a success.
        </p>
        <CodeTabs file='app/Application.ts' decl={RETHROW_DECL} imp={RETHROW_IMP} />
        <Callout kind='important' title='Set it in afterConfigure, and mind what it gives up'>
          The adapter in use is copied to <code>stone.adapter</code> after your <code>configure</code>
          step has run, so a plain <code>defineConfig((blueprint) =&gt; blueprint.set(...))</code> that
          sets this key has no effect. Use <code>afterConfigure</code> as above, or the decorator
          option. And with the opt-out on, a handler that throws does not fail the invocation: catch
          what you can retry and return it in <code>batchItemFailures</code>.
        </Callout>
        <Callout kind='note' title='Behind API Gateway, use the HTTP adapter'>
          An application behind API Gateway or a Function URL through this generic adapter fails
          the invocation when its handler throws, instead of resolving with a
          <code> {'{ statusCode: 500 }'}</code> response. For HTTP traffic use
          <code> @stone-js/aws-lambda-http-adapter</code>, which answers with a status.
        </Callout>

        <H2>Which one</H2>
        <PropsTable nameHeader='Package' rows={[
          { name: '@stone-js/aws-lambda-http-adapter', type: '@AwsLambdaHttp', desc: 'API Gateway / Function URL HTTP events. Use with @Routing.' },
          { name: '@stone-js/aws-lambda-adapter', type: '@AwsLambda', desc: 'Generic Lambda invocations (queues, schedules, custom). A failed invocation rejects.' }
        ]} />

        <H3>Adapter options</H3>
        <PropsTable nameHeader='Key' rows={[
          { name: 'stone.adapter.rethrowOnError', type: 'boolean', default: 'true', desc: 'Generic adapter. Reject the invocation when the handler throws, so Lambda retries it or dead-letters it. Set it on the adapter configuration: rethrowOnError in the @AwsLambda() options, or afterConfigure for the imperative form.' },
          { name: 'stone.http.body.limit', type: 'string', default: "'100kb'", desc: 'HTTP adapter. The largest request body the adapter reads; a bigger one is answered 413.' }
        ]} />

        <H2>Deploy</H2>
        <p>
          <code>stone build</code> produces the handler bundle in <code>dist/</code>; point your IaC at
          it. Here it is with AWS SAM: an HTTP API in front of the function, whose <code>Handler</code>
          is the built server file and the name it exports the adapter handler under. The ephemeral
          per-event container matches Lambda's execution model exactly, so there is nothing long-lived
          to warm.
        </p>
        <Code file='terminal' lang='bash'>{`npm run build            # -> dist/ (handler bundle)
sam deploy --guided`}</Code>
        <Code file='template.yaml' lang='yaml'>{`AWSTemplateFormatVersion: '2010-09-09'
Transform: AWS::Serverless-2016-10-31

Resources:
  Api:
    Type: AWS::Serverless::Function
    Properties:
      CodeUri: dist/                 # the stone build output
      Handler: server.stone          # dist/server.mjs, which exports the handler as "stone"
      Runtime: nodejs22.x
      Architectures: [arm64]
      MemorySize: 256
      Timeout: 15
      Environment:
        Variables:
          NODE_ENV: production
      Events:
        HttpApi:
          Type: HttpApi              # API Gateway HTTP API -> @AwsLambdaHttp
          Properties: { Path: /{proxy+}, Method: ANY }`}</Code>
        <Callout kind='note' title='Match the handler to your build output'>
          The CLI bundles the application into <code>dist/server.mjs</code>, and that file exports the
          handler under the name <code>stone</code>, so <code>Handler</code> is
          <code> server.stone</code>. For CDK, Serverless Framework or Terraform, wire the same
          <code> CodeUri</code>/<code>Handler</code> pair; nothing about the app changes.
        </Callout>

        <Callout kind='future' title='Stack it to keep options open'>
          Add <code>@Fetch()</code> or <code>@NodeHttp()</code> alongside <code>@AwsLambdaHttp()</code>
          and the same build runs locally on Node, on the edge, and on Lambda; the runtime that
          receives the request collapses the choice.
        </Callout>

        <SeeAlso links={[
          { title: 'Edge & Serverless context', path: '/docs/contexts/edge' },
          { title: 'Fetch adapter', path: '/docs/adapters/fetch' },
          { title: 'Superposition & collapse', path: '/docs/foundations/superposition' }
        ]} />
        <Pager {...siblings(PATH)} />
      </>
    )
  }
}

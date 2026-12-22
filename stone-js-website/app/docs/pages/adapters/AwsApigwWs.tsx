import { JSX } from 'react'
import { Code, CodeTabs } from '../../components/Code'
import { siblings } from '../../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, H3, Callout, PropsTable, SeeAlso, Pager } from '../../components/content'

const PATH = '/docs/adapters/aws-apigw-ws'

const ENABLE_DECL = `import { StoneApp } from '@stone-js/core'
import { Realtime } from '@stone-js/realtime'
import { ApiGatewayWs } from '@stone-js/aws-apigw-ws-adapter'

@ApiGatewayWs()
@Realtime({ driver: 'memory' })   // bootstraps the RealtimeManager
@StoneApp({ name: 'chat' })
export class Application {}`

const ENABLE_IMP = `
import { defineStoneApp } from '@stone-js/core'
import { realtimeBlueprint } from '@stone-js/realtime'
import { apiGatewayWsAdapterBlueprint } from '@stone-js/aws-apigw-ws-adapter'

export const App = defineStoneApp(
  { name: 'chat' },
  [apiGatewayWsAdapterBlueprint, realtimeBlueprint]
)
`

const PROVIDER_DECL = `import { Provider } from '@stone-js/core'
import { RealtimeManager } from '@stone-js/realtime'
import { ApiGatewayWsBroadcaster, DynamoDbConnectionStore } from '@stone-js/aws-apigw-ws-adapter'

@Provider()
export class ApiGatewayWsRealtimeProvider {
  register () {
    RealtimeManager.getInstance()
      ?.register('apigw-ws', ApiGatewayWsBroadcaster.create({
        store: DynamoDbConnectionStore.create({ table: 'ws_connections' })
      }))
      .setDefaultConnection('apigw-ws')
  }
}`

const PROVIDER_IMP = `import { defineServiceProvider } from '@stone-js/core'
import { RealtimeManager } from '@stone-js/realtime'
import { ApiGatewayWsBroadcaster, DynamoDbConnectionStore } from '@stone-js/aws-apigw-ws-adapter'

class ApiGatewayWsRealtimeProvider {
  register () {
    RealtimeManager.getInstance()
      ?.register('apigw-ws', ApiGatewayWsBroadcaster.create({
        store: DynamoDbConnectionStore.create({ table: 'ws_connections' })
      }))
      .setDefaultConnection('apigw-ws')
  }
}

export const apiGatewayWsRealtimeProvider = defineServiceProvider(ApiGatewayWsRealtimeProvider, { isClass: true })`

const ENTRY_DECL = `
import { stoneApp } from '@stone-js/core'
import { Application } from './app/Application'
import { Chat } from './app/Chat'
import { ApiGatewayWsRealtimeProvider } from './app/ApiGatewayWsRealtimeProvider'

export const handler = await stoneApp({ modules: [Application, Chat, ApiGatewayWsRealtimeProvider] }).run()
`

const ENTRY_IMP = `
import { stoneApp } from '@stone-js/core'
import { App } from './app/Application'
import { keyRoutingBlueprint, ChatService, ChatRoutes } from './app/Chat'
import { apiGatewayWsRealtimeProvider } from './app/ApiGatewayWsRealtimeProvider'

export const handler = await stoneApp({
  modules: [App, keyRoutingBlueprint, ChatService, ChatRoutes, apiGatewayWsRealtimeProvider]
}).run()
`

const CHAT_DECL = `import { IncomingEvent } from '@stone-js/core'
import { RealtimeManager, RealtimeGateway, OnConnect, OnEvent, connectionOf } from '@stone-js/realtime'

@RealtimeGateway()
export class Chat {
  private readonly manager: RealtimeManager

  // The manager, not the broadcaster: the broadcaster is asked for when a message arrives.
  constructor ({ realtimeManager }: { realtimeManager: RealtimeManager }) { this.manager = realtimeManager }

  @OnConnect() onConnect (_: unknown, event: IncomingEvent) { const connection = connectionOf(event) /* … */ }

  @OnEvent('room:1', 'message')
  async onMessage (payload: unknown) {
    await this.manager.connection().to('room:1').emit('message', payload)   // posted to each member
  }
}`

const CHAT_IMP = `import { IncomingEvent, defineConfig, defineService } from '@stone-js/core'
import { keyRoutingBlueprint, defineKeyRoute } from '@stone-js/router'
import { RealtimeManager, CONNECT, eventKey, connectionOf } from '@stone-js/realtime'

export class Chat {
  private readonly manager: RealtimeManager

  // The manager, not the broadcaster: the broadcaster is asked for when a message arrives.
  constructor ({ realtimeManager }: { realtimeManager: RealtimeManager }) { this.manager = realtimeManager }

  onConnect (_: unknown, event: IncomingEvent) { const connection = connectionOf(event) /* … */ }

  async onMessage (payload: unknown) {
    await this.manager.connection().to('room:1').emit('message', payload)   // posted to each member
  }
}

// What @RealtimeGateway() does for you: turn the key router on, register the class
// as a service, and route each key to one of its methods.
export { keyRoutingBlueprint }
export const ChatService = defineService(Chat, { isClass: true, alias: 'chat', singleton: true })
export const ChatRoutes = defineConfig((blueprint) => {
  blueprint.add('stone.keyRouting.definitions', [
    defineKeyRoute(CONNECT, Chat, { isClass: true, action: 'onConnect' }),
    defineKeyRoute(eventKey('room:1', 'message'), Chat, { isClass: true, action: 'onMessage' })
  ])
})`

/**
 * Adapters: AWS API Gateway WebSocket.
 */
@Page(PATH, { layout: 'docs' })
export class AwsApigwWs implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'AWS API Gateway WebSocket adapter',
      description: 'Run your realtime app serverlessly on API Gateway WebSocket APIs: $connect/$disconnect/messages map onto @stone-js/realtime, with DynamoDB presence and Management API fan-out.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Adapters' title='AWS API Gateway WebSocket' />
        <Lead>
          Realtime, serverless. An API Gateway WebSocket API invokes your function once per socket
          event, on whichever container is free: your code holds no socket between two events. So
          <code> @stone-js/aws-apigw-ws-adapter</code> maps <code>$connect</code>,
          <code> $disconnect</code> and messages onto <code>@stone-js/realtime</code>: presence lives
          in DynamoDB, your <code>@On*</code> gateways fire, and replies go out through the API Gateway
          Management API. The gateway API is the one of the Node <code>ws</code> adapter, and a
          gateway written <a href='#gateways'>as below</a> runs on both unchanged: the context
          collapses the difference.
        </Lead>

        <H2>Install</H2>
        <Code file='terminal' lang='bash'>{`npm i @stone-js/aws-apigw-ws-adapter @stone-js/realtime
npm i @aws-sdk/client-apigatewaymanagementapi @aws-sdk/client-dynamodb @aws-sdk/lib-dynamodb`}</Code>

        <H2>Enable it</H2>
        <p>
          Add the adapter to the manifest, on top of <code>@stone-js/realtime</code>. The adapter is
          the default in a Lambda environment.
        </p>
        <CodeTabs file='app/Application.ts' decl={ENABLE_DECL} imp={ENABLE_IMP} />

        <H3>Use the serverless broadcaster</H3>
        <p>
          With no held socket, presence must be shared across invocations. Register the
          DynamoDB-backed broadcaster as the realtime default from a provider, and list that provider
          with the application's modules (next section): without it, the application keeps the
          in-process broadcaster, nothing is written to DynamoDB and nothing is posted to a client.
          The adapter finds the broadcaster through the realtime manager and points it at each
          event's management endpoint.
        </p>
        <CodeTabs file='app/ApiGatewayWsRealtimeProvider.ts' decl={PROVIDER_DECL} imp={PROVIDER_IMP} />

        <H3>Register the handler</H3>
        <p>
          <code>run()</code> returns the <code>(event, context)</code> Lambda handler; wire it to your
          API's routes (<code>$connect</code>, <code>$disconnect</code>, <code>$default</code>). Build
          the app with <code>stoneApp({'{ modules: [...] }'})</code>, listing the application, its
          gateways and the provider, and export what <code>run()</code> resolves to.
        </p>
        <CodeTabs file='index.ts' decl={ENTRY_DECL} imp={ENTRY_IMP} />
        <Callout kind='note' title='Every invocation initializes the application first'>
          The application is initialized once per invocation, before the adapter touches the store,
          whether the container is new or warm. The first event a container ever handles, a
          <code> $connect</code>, a subscription or a <code>$disconnect</code>, is recorded like any
          other. Nothing of the application is kept for the next invocation: what survives is what
          the store holds, in DynamoDB. An application that cannot initialize, a realtime driver
          that does not exist for example, fails the invocation, where API Gateway and the
          function's error metrics can see it, instead of acknowledging an event nothing was done
          with.
        </Callout>

        <H2>Gateways</H2>
        <p>The same gateway API as everywhere else, one method per event:</p>
        <CodeTabs file='app/Chat.ts' decl={CHAT_DECL} imp={CHAT_IMP} />
        <p>
          Hold the manager, not the broadcaster. A gateway is built while the providers register,
          before yours has made <code>apigw-ws</code> the default, so a <code>realtime</code> injected
          into its constructor is the in-process broadcaster: the message stays in memory and no
          connection receives it. <code>realtimeManager.connection()</code>, read when the message is
          handled, is the serverless one. The same gateway runs on the Node <code>ws</code> adapter.
        </p>
        <p>
          <code>@RealtimeGateway()</code> is the realtime name of the key router's
          <code> @KeyHandler()</code>. Its imperative twin is a route per key,
          <code> defineKeyRoute</code>, on a class registered as a service, with the key router
          switched on by <code>keyRoutingBlueprint</code>.
        </p>

        <Callout kind='note' title='Presence is DynamoDB, replies are the Management API'>
          A single table keeps connections and channel memberships across invocations. A
          <code> broadcast</code> reads the channel's members and posts to each connection via
          <code> postToConnection</code>, at the endpoint of the event being handled
          (<code>https://&lt;domainName&gt;/&lt;stage&gt;</code>); a stale (410 Gone) connection is
          skipped. Both AWS SDKs are optional peers, imported lazily.
        </Callout>

        <H2>Configuration</H2>
        <PropsTable nameHeader='key' rows={[
          { name: 'DynamoDbConnectionStore.table', type: 'stone_ws_connections', desc: 'The DynamoDB table holding connections and channel memberships.' }
        ]} />

        <Callout kind='future' title='Same code, any transport'>
          Swap <code>@ApiGatewayWs()</code> for <code>@NodeWs()</code> and the identical gateways run
          on a long-lived Node <code>ws</code> server; the runtime that receives the socket collapses
          the choice.
        </Callout>

        <SeeAlso links={[
          { title: 'Realtime', path: '/docs/extensions/realtime' },
          { title: 'Node WebSocket adapter', path: '/docs/adapters/node-ws' },
          { title: 'AWS Lambda adapter', path: '/docs/adapters/aws-lambda' },
          { title: 'Edge & Serverless context', path: '/docs/contexts/edge' }
        ]} />
        <Pager {...siblings(PATH)} />
      </>
    )
  }
}

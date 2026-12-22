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

const ENTRY_DECL = `
import { stoneApp } from '@stone-js/core'
import { Application } from './app/Application'
import { Chat } from './app/Chat'

export const handler = await stoneApp({ modules: [Application, Chat] }).run()
`

const ENTRY_IMP = `
import { stoneApp } from '@stone-js/core'
import { App } from './app/Application'
import { keyRoutingBlueprint, ChatService, ChatRoutes } from './app/Chat'

export const handler = await stoneApp({ modules: [App, keyRoutingBlueprint, ChatService, ChatRoutes] }).run()
`

const CHAT_DECL = `import { Broadcaster, RealtimeGateway, OnConnect, OnEvent, connectionOf } from '@stone-js/realtime'

@RealtimeGateway()
export class Chat {
  private readonly realtime: Broadcaster

  constructor ({ realtime }: { realtime: Broadcaster }) { this.realtime = realtime }

  @OnConnect() onConnect (_, event) { const connection = connectionOf(event) /* … */ }

  @OnEvent('room:1', 'message')
  async onMessage (payload, event) {
    await this.realtime.to('room:1').emit('message', payload)   // fans out via postToConnection
  }
}`

const CHAT_IMP = `import { defineConfig, defineService } from '@stone-js/core'
import { keyRoutingBlueprint, defineKeyRoute } from '@stone-js/router'
import { Broadcaster, CONNECT, eventKey, connectionOf } from '@stone-js/realtime'

export class Chat {
  private readonly realtime: Broadcaster

  constructor ({ realtime }: { realtime: Broadcaster }) { this.realtime = realtime }

  onConnect (_, event) { const connection = connectionOf(event) /* … */ }

  async onMessage (payload, event) {
    await this.realtime.to('room:1').emit('message', payload)   // fans out via postToConnection
  }
}

// What @RealtimeGateway() does for you: turn the key router on, register the class
// as a service, and route each key to one of its methods.
export { keyRoutingBlueprint }
export const ChatService = defineService(Chat, { isClass: true, singleton: true })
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
          Realtime, serverless. An API Gateway WebSocket API invokes a fresh Lambda per socket event,
          so <code>@stone-js/aws-apigw-ws-adapter</code> maps <code>$connect</code>,
          <code> $disconnect</code> and messages onto <code>@stone-js/realtime</code>: presence lives
          in DynamoDB, your <code>@On*</code> gateways fire, and replies go out through the API Gateway
          Management API. The exact gateway code you run on the Node <code>ws</code> adapter runs here
          unchanged, the context collapses the difference.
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
          DynamoDB-backed broadcaster as the realtime default; the adapter resolves it and points it
          at each event's management endpoint.
        </p>
        <Code file='app/ApiGatewayWsRealtimeProvider.ts'>{`import { RealtimeManager } from '@stone-js/realtime'
import { ApiGatewayWsBroadcaster, DynamoDbConnectionStore } from '@stone-js/aws-apigw-ws-adapter'

export class ApiGatewayWsRealtimeProvider {
  register () {
    RealtimeManager.getInstance()
      ?.register('apigw-ws', ApiGatewayWsBroadcaster.create({
        store: DynamoDbConnectionStore.create({ table: 'ws_connections' })
      }))
      .setDefaultConnection('apigw-ws')
  }
}`}</Code>

        <H3>Register the handler</H3>
        <p>
          <code>run()</code> returns the <code>(event, context)</code> Lambda handler; wire it to your
          API's routes (<code>$connect</code>, <code>$disconnect</code>, <code>$default</code>). Build
          the app with <code>stoneApp({'{ modules: [...] }'})</code>, listing the application and its
          gateways, and export what <code>run()</code> resolves to.
        </p>
        <CodeTabs file='index.ts' decl={ENTRY_DECL} imp={ENTRY_IMP} />

        <H2>Gateways</H2>
        <p>The same gateway API as everywhere else, one method per event:</p>
        <CodeTabs file='app/Chat.ts' decl={CHAT_DECL} imp={CHAT_IMP} />
        <p>
          <code>@RealtimeGateway()</code> is the realtime name of the key router's
          <code> @KeyHandler()</code>. Its imperative twin is a route per key,
          <code> defineKeyRoute</code>, on a class registered as a service, with the key router
          switched on by <code>keyRoutingBlueprint</code>.
        </p>

        <Callout kind='note' title='Presence is DynamoDB, replies are the Management API'>
          A single table keeps connections and channel memberships across invocations. A
          <code> broadcast</code> reads the channel's members and posts to each connection via
          <code> postToConnection</code>; a stale (410 Gone) connection is skipped. Both AWS SDKs are
          optional peers, imported lazily.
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

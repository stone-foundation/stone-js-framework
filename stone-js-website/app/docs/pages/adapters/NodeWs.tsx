import { JSX } from 'react'
import { Code, CodeTabs } from '../../components/Code'
import { siblings } from '../../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, H3, Callout, PropsTable, SeeAlso, Pager } from '../../components/content'

const PATH = '/docs/adapters/node-ws'

const DECL = `
import { StoneApp } from '@stone-js/core'
import { Realtime } from '@stone-js/realtime'
import { NodeWs } from '@stone-js/node-ws-adapter'

@NodeWs({ url: 'ws://localhost:8080' })
@Realtime({ driver: 'memory' })
@StoneApp({ name: 'chat' })
export class Application {}
`

const IMP = `
import { defineStoneApp } from '@stone-js/core'
import { realtimeBlueprint } from '@stone-js/realtime'
import { nodeWsAdapterBlueprint } from '@stone-js/node-ws-adapter'

export const App = defineStoneApp(
  { name: 'chat' },
  [realtimeBlueprint, nodeWsAdapterBlueprint]
)
`

const ADDRESS_DECL = `
import { StoneApp } from '@stone-js/core'
import { Realtime } from '@stone-js/realtime'
import { NodeWs } from '@stone-js/node-ws-adapter'

@NodeWs({ url: 'ws://0.0.0.0:3000' })   // every interface, port 3000
@Realtime({ driver: 'memory' })
@StoneApp({ name: 'chat' })
export class Application {}
`

const ADDRESS_IMP = `
import { defineConfig, IBlueprint } from '@stone-js/core'
import { NODE_WS_PLATFORM } from '@stone-js/node-ws-adapter'

// The stone.adapter.* keys exist once the adapter is selected: set them in afterConfigure.
export const AppConfig = defineConfig({
  afterConfigure (blueprint: IBlueprint) {
    if (blueprint.is('stone.adapter.platform', NODE_WS_PLATFORM)) {
      blueprint.set('stone.adapter.url', 'ws://0.0.0.0:3000')   // every interface, port 3000
    }
  }
})
`

const CHAT_DECL = `import { IncomingEvent } from '@stone-js/core'
import { Broadcaster, RealtimeGateway, OnConnect, OnDisconnect, OnEvent, connectionOf } from '@stone-js/realtime'

@RealtimeGateway()
export class Chat {
  private readonly realtime: Broadcaster

  constructor ({ realtime }: { realtime: Broadcaster }) { this.realtime = realtime }

  @OnConnect()    onConnect (_: unknown, event: IncomingEvent) { const connection = connectionOf(event) /* authorize, greet… */ }
  @OnDisconnect() onLeave (_: unknown, event: IncomingEvent) { /* clean up presence… */ }

  @OnEvent('room:1', 'message')
  async onMessage (payload: unknown) {
    await this.realtime.to('room:1').emit('message', payload)   // fans out to every subscriber
  }
}`

const CHAT_IMP = `import { IncomingEvent, defineConfig, defineService } from '@stone-js/core'
import { keyRoutingBlueprint, defineKeyRoute } from '@stone-js/router'
import { Broadcaster, CONNECT, DISCONNECT, eventKey, connectionOf } from '@stone-js/realtime'

export class Chat {
  private readonly realtime: Broadcaster

  constructor ({ realtime }: { realtime: Broadcaster }) { this.realtime = realtime }

  onConnect (_: unknown, event: IncomingEvent) { const connection = connectionOf(event) /* authorize, greet… */ }
  onLeave (_: unknown, event: IncomingEvent) { /* clean up presence… */ }

  async onMessage (payload: unknown) {
    await this.realtime.to('room:1').emit('message', payload)   // fans out to every subscriber
  }
}

// What @RealtimeGateway() does for you: turn the key router on, register the class
// as a service, and route each key to one of its methods.
export { keyRoutingBlueprint }
export const ChatService = defineService(Chat, { isClass: true, alias: 'chat', singleton: true })
export const ChatRoutes = defineConfig((blueprint) => {
  blueprint.add('stone.keyRouting.definitions', [
    defineKeyRoute(CONNECT, Chat, { isClass: true, action: 'onConnect' }),
    defineKeyRoute(DISCONNECT, Chat, { isClass: true, action: 'onLeave' }),
    defineKeyRoute(eventKey('room:1', 'message'), Chat, { isClass: true, action: 'onMessage' })
  ])
})`

/**
 * Adapters: Node.js WebSocket.
 */
@Page(PATH, { layout: 'docs' })
export class NodeWs implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'Node WebSocket adapter',
      description: 'Run a `ws` server that bridges sockets to @stone-js/realtime: channels, presence and @On* gateways, with optional per-message kernel dispatch.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Adapters' title='Node WebSocket' />
        <Lead>
          The server side of realtime on Node. <code>@stone-js/node-ws-adapter</code> runs a
          <code> ws</code> server and bridges every socket to <code>@stone-js/realtime</code>: each
          connection joins the shared connection store, so a <code>broadcast</code> from anywhere
          reaches it, and its lifecycle drives your <code>@On*</code> gateways. Your domain code stays
          the agnostic one; the socket is the context.
        </Lead>

        <H2>Install</H2>
        <Code file='terminal' lang='bash'>{`npm i @stone-js/node-ws-adapter @stone-js/realtime
npm i ws   # the WebSocket server (optional peer, imported lazily)`}</Code>

        <H2>Enable it</H2>
        <p>
          Stack the adapter on top of <code>@stone-js/realtime</code>. The adapter binds a server on
          <code> stone.adapter.url</code> (default <code>ws://localhost:8080</code>); realtime provides
          the broadcaster, channels and presence.
        </p>
        <CodeTabs file='app/Application.ts' decl={DECL} imp={IMP} />

        <H3>Choose the address</H3>
        <p>
          <code>url</code> is an option of <code>@NodeWs()</code>: the host name and the port the
          server binds on. A URL without a port binds on 8080.
        </p>
        <CodeTabs file='app/Application.ts' decl={ADDRESS_DECL} imp={ADDRESS_IMP} />
        <p>
          Without decorators, the <code>stone.adapter.*</code> keys only exist once the adapter is
          selected, which is after <code>configure</code> has run. A <code>blueprint.set(&apos;stone.adapter.url&apos;, ...)</code> made
          in a plain <code>defineConfig</code> function is ignored and the server binds on
          <code> ws://localhost:8080</code>, hence <code>afterConfigure</code> above.
        </p>

        <Callout kind='note' title='The application is initialized at start, before the first socket'>
          <code>run()</code> initializes the application once, before the server listens, so the
          realtime connection store exists when the first socket connects: that socket is recorded,
          joins its channels and receives broadcasts like every one after it. A server that cannot
          initialize, a realtime driver that does not exist for example, does not start: <code>run()</code> rejects.
          Each socket event then runs through a kernel built for it, as in every adapter, and
          nothing of that kernel is kept between two events. What carries over is the connection
          store, which belongs to the realtime driver.
        </Callout>

        <H3>Gateways react to sockets</H3>
        <p>
          A gateway is a plain, dependency-injected class. The adapter dispatches connection lifecycle
          and channel events into it, one method each:
        </p>
        <CodeTabs file='app/Chat.ts' decl={CHAT_DECL} imp={CHAT_IMP} />
        <p>
          <code>@RealtimeGateway()</code> is the realtime name of the key router's
          <code> @KeyHandler()</code>. Its imperative twin is a route per key,
          <code> defineKeyRoute</code>, on a class registered as a service, with the key router
          switched on by <code>keyRoutingBlueprint</code>.
        </p>
        <p>
          <code>connectionOf(event)</code> gives the connection a method was called for. Its
          <code> id</code> is <code>conn_1</code>, <code>conn_2</code> and so on, counted by each
          server from its start: unique on one server, not across several servers or restarts.
        </p>

        <H2>The frame protocol</H2>
        <p>
          Clients speak a tiny JSON protocol, the same one the isomorphic <code>RealtimeClient</code>
          emits: a control frame to join or leave a channel, and a data frame to send an event.
        </p>
        <Code file='wire.json'>{`{ "type": "subscribe",   "channel": "room:1" }
{ "type": "unsubscribe", "channel": "room:1" }
{ "channel": "room:1", "event": "message", "payload": { "text": "hi" } }`}</Code>

        <Callout kind='note' title='Every event runs through the kernel'>
          Each socket event is normalized into an <code>IncomingEvent</code> (keyed by its lifecycle
          or <code>event:channel:event</code> key) and run through your kernel, where the light
          key-router routes it to the matching gateway method, middleware, hooks and error handlers
          apply as usual. If a gateway returns content, it is sent back to the sender.
        </Callout>

        <H2>Configuration</H2>
        <PropsTable nameHeader='key' rows={[
          { name: 'stone.adapter.url', type: 'ws://localhost:8080', desc: 'The bind URL (host + port).' },
          { name: 'stone.adapter.server', type: '{}', desc: 'Options forwarded to the ws WebSocketServer (e.g. attach to an http server).' },
          { name: 'stone.adapter.shutdownGracePeriod', type: '10000', desc: 'How long connected clients have to leave on stop before they are dropped.' }
        ]} />
        <Callout kind='note' title='Stopping a server everyone is still connected to'>
          A WebSocket client stays connected by definition, and a connected client holds the server
          open: closing the server alone would never finish. Stopping asks every client to leave with
          <code> 1001 Going away</code>, the code a browser reads as "reconnect later" rather than an
          error, and drops whoever has not gone by the end of the grace period. A stop that cannot
          finish is not a stop.
        </Callout>

        <Callout kind='future' title='Scale out with Redis, and edge with API Gateway'>
          Switch realtime to <code>{"{ driver: 'redis' }"}</code> and a broadcast fans out across every
          node. On serverless, the AWS API Gateway WebSocket adapter drives the same gateways from
          <code> $connect</code> / <code>$disconnect</code> / messages, no code change.
        </Callout>

        <SeeAlso links={[
          { title: 'Realtime', path: '/docs/extensions/realtime' },
          { title: 'Node HTTP adapter', path: '/docs/adapters/node-http' },
          { title: 'Service container & DI', path: '/docs/foundations/container' }
        ]} />
        <Pager {...siblings(PATH)} />
      </>
    )
  }
}

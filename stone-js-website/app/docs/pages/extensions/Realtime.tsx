import { JSX } from 'react'
import { Code, CodeTabs } from '../../components/Code'
import { siblings } from '../../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, H3, Callout, Principle, PropsTable, SeeAlso, Pager } from '../../components/content'

const PATH = '/docs/extensions/realtime'

const DECL = `
import { StoneApp } from '@stone-js/core'
import { Realtime } from '@stone-js/realtime'

@Realtime({ driver: 'redis', options: { host: 'localhost', port: 6379 }, prefix: 'rt' })
@StoneApp({ name: 'app' })
export class Application {}
`

const IMP = `
import { defineConfig, defineStoneApp } from '@stone-js/core'
import { realtimeBlueprint } from '@stone-js/realtime'

// Enable the module on the manifest, exactly where the decorator sits
export const App = defineStoneApp({ name: 'app' }, [realtimeBlueprint])

// Then configure it
export const AppConfig = defineConfig((blueprint) => {
  blueprint.set('stone.realtime', {
    default: 'redis',
    connections: [
      { name: 'redis', driver: 'redis', options: { host: 'localhost', port: 6379 }, prefix: 'rt' }
    ]
  })
})
`

const GATEWAY_DECL = `
import { IncomingEvent } from '@stone-js/core'
import { Broadcaster, RealtimeGateway, OnConnect, OnDisconnect, OnEvent, connectionOf } from '@stone-js/realtime'

@RealtimeGateway()
export class Chat {
  private readonly realtime: Broadcaster

  constructor ({ realtime }: { realtime: Broadcaster }) { this.realtime = realtime }

  @OnConnect()    onConnect (_: unknown, event: IncomingEvent) { const connection = connectionOf(event) /* greet, authorize… */ }
  @OnDisconnect() onLeave (_: unknown, event: IncomingEvent)   { /* clean up presence… */ }

  @OnEvent('room:1', 'message')
  async onMessage (payload: unknown, event: IncomingEvent) {
    await this.realtime.to('room:1').emit('message', payload)
  }
}
`

const GATEWAY_IMP = `
import { defineConfig, defineService, IncomingEvent } from '@stone-js/core'
import { defineKeyRoute } from '@stone-js/router'
import { Broadcaster, CONNECT, DISCONNECT, eventKey, connectionOf } from '@stone-js/realtime'

// The manifest lists the key router next to realtime (the decorator adds it for you):
//   defineStoneApp({ name: 'app' }, [realtimeBlueprint, keyRoutingBlueprint])

export class Chat {
  private readonly realtime: Broadcaster

  constructor ({ realtime }: { realtime: Broadcaster }) { this.realtime = realtime }

  onConnect (_: unknown, event: IncomingEvent) { const connection = connectionOf(event) /* greet, authorize… */ }
  onLeave (_: unknown, event: IncomingEvent)   { /* clean up presence… */ }

  async onMessage (payload: unknown, event: IncomingEvent) {
    await this.realtime.to('room:1').emit('message', payload)
  }
}

// A gateway is a service, built by the container.
export const ChatService = defineService(Chat, { isClass: true, alias: 'chat' })

// One key route per method, on the same class.
export const GatewayConfig = defineConfig((blueprint) => {
  blueprint.set('stone.keyRouting.definitions', [
    defineKeyRoute(CONNECT, Chat, { isClass: true, action: 'onConnect' }),
    defineKeyRoute(DISCONNECT, Chat, { isClass: true, action: 'onLeave' }),
    defineKeyRoute(eventKey('room:1', 'message'), Chat, { isClass: true, action: 'onMessage' })
  ])
})
`

const CLIENT_IMP = `
import { defineConfig, defineStoneApp } from '@stone-js/core'
import { realtimeClientBlueprint } from '@stone-js/realtime'

export const App = defineStoneApp({ name: 'web' }, [realtimeClientBlueprint])

export const AppConfig = defineConfig((blueprint) => {
  blueprint.set('stone.realtime.url', 'wss://api.example.com/ws')
})
`

/**
 * Extensions: Realtime.
 */
@Page(PATH, { layout: 'docs' })
export class Realtime implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'Realtime',
      description: 'One Broadcaster API for backend and frontend: broadcast on channels, track presence, fan out over memory or Redis. Gateways with @OnConnect/@OnEvent and an isomorphic client.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Extensions' title='Realtime' />
        <Lead>
          One API to push live updates, on the server and in the browser alike.
          <code> @stone-js/realtime</code> gives you a single <code>Broadcaster</code>: publish an
          event on a channel with <code>to(channel).emit(event, payload)</code>, subscribe with
          <code> on(channel, listener)</code>, and read <code>members(channel)</code> for presence.
          It runs over an in-process broadcaster (zero-config) or Redis pub/sub, and the exact same
          API backs the isomorphic client.
        </Lead>

        <H2>Install</H2>
        <Code file='terminal' lang='bash'>{`npm i @stone-js/realtime
npm i ioredis   # only for the Redis (multi-node) fan-out
npm i ws        # only for the Node client (the browser uses the global WebSocket)`}</Code>

        <H2>Enable it</H2>
        <Principle
          principle={
            <p>
              Emitting a live update is part of the domain. Which socket carries it, and whether it
              fans out across one node or a fleet, is context. The domain should write the intent
              once and let the runtime resolve the transport.
            </p>
          }
          incarnation={
            <p>
              One agnostic <code>Broadcaster</code> contract backs every driver. The provider binds
              the manager as <code>realtimeManager</code> and the default connection as
              <code> realtime</code>. Gateways are routed by the light key-router from
              <code> @stone-js/router</code> (a WS adapter runs each socket event through the kernel).
              The core is never touched.
            </p>
          }
        />
        <CodeTabs file='app/Application.ts' decl={DECL} imp={IMP} />
        <p>
          The decorator takes the options of one connection: the <code>driver</code>, an optional
          <code> name</code> and <code>prefix</code>, and what the driver itself reads
          (<code>options</code> for the <code>ioredis</code> options, or an existing <code>client</code>).
          Its <code>url</code> is the exception: <code>@Realtime</code> keeps it for the client
          endpoint (<code>stone.realtime.url</code>, see <em>On the frontend</em>) and never gives it to the
          Redis connection. To connect with a Redis URL, declare the connection in
          <code> stone.realtime.connections</code> with <code>url: 'redis://…'</code>. Without any
          configuration, <code>realtimeBlueprint</code> serves the in-process <code>memory</code> connection.
        </p>

        <H3>Broadcast</H3>
        <Code file='app/OrderService.ts'>{`import { Broadcaster } from '@stone-js/realtime'

export class OrderService {
  private readonly realtime: Broadcaster

  constructor ({ realtime }: { realtime: Broadcaster }) { this.realtime = realtime }   // the default broadcaster

  async ship (order: { id: string }) {
    // every subscriber of the channel receives it, on this node or across the Redis fleet
    await this.realtime.to(\`order:\${order.id}\`).emit('shipped', { at: Date.now() })
  }
}`}</Code>

        <H3>Listen with a gateway</H3>
        <p>
          A gateway is a plain, dependency-injected class. Its methods react to connection lifecycle
          events and to specific channel events, one method each. Like every keyed handler they
          receive <code>(payload, event)</code>; reach the originating connection with
          <code> connectionOf(event)</code>.
        </p>
        <CodeTabs file='app/Chat.ts' decl={GATEWAY_DECL} imp={GATEWAY_IMP} />
        <p>
          The full set of method decorators: <code>@OnConnect</code>, <code>@OnDisconnect</code>,
          <code> @OnMessage</code>, <code>@OnError</code>, <code>@OnSubscribe</code>,
          <code> @OnUnsubscribe</code> and <code>@OnEvent(channel, event)</code>. Each is a thin alias
          of the light router's <code>@OnKey</code>; <code>@RealtimeGateway</code> is
          <code> @KeyHandler</code>.
        </p>
        <p>
          Without decorators, route each key by hand with <code>defineKeyRoute(key, Class, {'{ isClass: true, action }'})</code>.
          The keys are the ones the decorators use: <code>CONNECT</code>, <code>DISCONNECT</code>,
          <code> MESSAGE</code>, <code>ERROR</code>, <code>SUBSCRIBE</code>, <code>UNSUBSCRIBE</code> and
          <code> eventKey(channel, event)</code>. The class is registered as a service, and the manifest
          carries <code>keyRoutingBlueprint</code> next to <code>realtimeBlueprint</code>, which
          <code> @RealtimeGateway</code> does for you.
        </p>

        <H3>Presence</H3>
        <Code file='app/Room.ts'>{`import { Broadcaster } from '@stone-js/realtime'

export class Room {
  private readonly realtime: Broadcaster

  constructor ({ realtime }: { realtime: Broadcaster }) { this.realtime = realtime }

  async who (channel: string) {
    return await this.realtime.members(channel)   // [{ connectionId, info }]
  }
}`}</Code>

        <H3>On the frontend</H3>
        <p>
          The isomorphic client speaks the same <code>Broadcaster</code> API, so the code that emits
          and listens is written once. The browser uses the global <code>WebSocket</code>; on Node it
          loads <code>ws</code> lazily.
        </p>
        <Code file='app/live.ts'>{`import { RealtimeClient } from '@stone-js/realtime'

const realtime = RealtimeClient.create({ url: 'wss://api.example.com/ws' })

realtime.on('room:1', (message) => render(message.payload))
await realtime.to('room:1').emit('message', { text: 'hi' })`}</Code>
        <p>
          The container can build that client for you. Enable <code>realtimeClientBlueprint</code> and set
          <code> stone.realtime.url</code>, the WebSocket endpoint: the client is injected as
          <code> realtime</code> (and <code>realtimeClient</code>), the same name the server code uses for its
          broadcaster. The key has no default: without a string value the provider throws
          <code> RealtimeError: A realtime client requires `stone.realtime.url` (the WebSocket endpoint).</code>
          The <code>url</code> option of <code>@Realtime</code> writes this same key. The client has no
          decorator: its blueprint enables it.
        </p>
        <Code file='app/web.ts'>{CLIENT_IMP}</Code>
        <Callout kind='note' title='The socket server is an adapter'>
          This package is the agnostic core: the broadcaster, channels, presence and the router. The
          WebSocket server that holds connections ships as an adapter (<code>node-ws</code>,
          <code> aws-apigw-ws</code>), which populates the connection store and dispatches lifecycle
          events into the same router. Build once, run the transport that fits the context.
        </Callout>

        <H2>Drivers</H2>
        <PropsTable nameHeader='driver' rows={[
          { name: 'memory', type: 'built-in', desc: 'In-process fan-out to local listeners and held connections. Zero-config default; single node.' },
          { name: 'redis', type: 'ioredis', desc: 'Pub/sub fan-out across every node: publish on a channel, each instance delivers to its local sockets.' },
          { name: 'provider', type: 'coming next', desc: 'Cloud fan-out (EventBridge, Momento, Ably) wired as a driver, never grafted onto core.' }
        ]} />

        <SeeAlso links={[
          { title: 'Queue', path: '/docs/extensions/queue' },
          { title: 'Cache', path: '/docs/extensions/cache' },
          { title: 'Service container & DI', path: '/docs/foundations/container' }
        ]} />
        <Pager {...siblings(PATH)} />
      </>
    )
  }
}

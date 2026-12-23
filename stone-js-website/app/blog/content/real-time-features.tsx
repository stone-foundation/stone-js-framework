import { JSX } from 'react'
import { Code } from '../../docs/components/Code'
import { Diagram } from '../components/Diagram'
import { ArticleLayout, articleHead } from '../ArticleLayout'
import { HeadContext, IPage, Page, ReactIncomingEvent, StoneLink } from '@stone-js/use-react'

const SLUG = 'real-time-features'

/**
 * Blog: Real-time features, live updates and presence.
 */
@Page(`/blog/${SLUG}`, { layout: 'site' })
export class RealTimeFeatures implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return articleHead(SLUG)
  }

  render (): JSX.Element {
    return (
      <ArticleLayout slug={SLUG}>
        <p className='doc-lead'>
          A request handler answers once and is gone. That is the wrong shape for a chat room, a live
          dashboard or a notification that arrives without a refresh, because all of them need the
          server to speak first, to clients who did not just ask. For that you need two things a
          handler does not have: something that holds a connection open, and something that knows who
          is listening to what.
        </p>

        <h2>Who holds the connection</h2>
        <p>
          A held connection, in Stone.js, is a WebSocket. Server-Sent Events, the one-way stream over
          plain HTTP, suit a feed a client only reads, but <code>@stone-js/realtime</code> does not
          ship an SSE transport: its two adapters speak WebSocket. The work is split in two. An
          <strong> adapter</strong> holds the sockets: <code>@stone-js/node-ws-adapter</code> runs a
          <code> ws</code> server inside a long-lived Node process, and
          <code> @stone-js/aws-apigw-ws-adapter</code> lets API Gateway hold them and calls your
          function once per socket event. <code>@stone-js/realtime</code> is what both share: channels,
          a <code>Broadcaster</code> to publish on them, a connection store that knows who is
          subscribed, and gateways that react.
        </p>

        <Diagram
          caption='The adapter holds the socket and turns each frame into an event for the gateway. The gateway publishes through the broadcaster, and the connection store, the one thing that outlives an event, knows who is subscribed.'
          nodes={[
            { label: 'Client', sub: 'subscribe · send', kind: 'client' },
            { label: 'Adapter', sub: 'holds the socket', kind: 'context' },
            { label: 'Gateway', sub: 'one event per frame', kind: 'domain' },
            { label: 'Connection store', sub: 'memory · DynamoDB', kind: 'store' }
          ]}
        />

        <h2>How it fits the per-event model</h2>
        <p>
          Stone.js builds a context for an event and throws it away afterwards. A socket that stays
          open looks like the opposite, but the open socket belongs to the adapter, it is not an
          event. What the adapter hands to the kernel are the things that happen on it: a connect, a
          subscribe, a message, a disconnect. Each one is its own event, resolved in its own container,
          by a fresh instance of your gateway. Nothing of your code stays alive between two frames.
        </p>
        <p>
          What does have to stay is the list of who is connected and subscribed, and Stone.js does not
          keep it. A connection store does, and the driver you choose is the decision about where:
          the <code>memory</code> driver holds it in the memory of the Node process, an API Gateway
          app points it at DynamoDB. That is the whole story of presence. It is a read of a store
          you picked, not state hidden in the framework.
        </p>

        <h2>A chat room in two files</h2>
        <p>
          Enable the module and an adapter on the entry class, then write a gateway. A gateway is a
          plain class whose decorated methods are the handlers. The container hands it what it asks
          for by destructuring: <code>{'{ realtime }'}</code> is the default broadcaster, with
          <code> to(channel).emit(event, payload)</code>, <code>on(channel, listener)</code> and
          <code> members(channel)</code>.
        </p>
        <Code file='terminal' lang='bash'>{`npm i @stone-js/realtime @stone-js/node-ws-adapter ws`}</Code>
        <Code file='app/Application.ts'>{`import { StoneApp } from '@stone-js/core'
import { Realtime } from '@stone-js/realtime'
import { NodeWs } from '@stone-js/node-ws-adapter'

@NodeWs()                         // a ws server on ws://localhost:8080
@Realtime({ driver: 'memory' })   // the broadcaster and its connection store
@StoneApp()
export class Application {}`}</Code>
        <Code file='app/ChatGateway.ts'>{`import { IncomingEvent } from '@stone-js/core'
import { Broadcaster, RealtimeGateway, OnSubscribe, OnDisconnect, OnEvent, connectionOf } from '@stone-js/realtime'

interface ChatMessage { from: string, text: string }

@RealtimeGateway()
export class ChatGateway {
  private readonly realtime: Broadcaster

  constructor ({ realtime }: { realtime: Broadcaster }) {
    this.realtime = realtime
  }

  @OnSubscribe()   // the payload is the channel the socket just joined
  async onJoin (channel: string, event: IncomingEvent): Promise<void> {
    const online = (await this.realtime.members(channel)).length
    await this.realtime.to(channel).emit('presence', { joined: connectionOf(event)?.id, online })
  }

  @OnDisconnect()
  async onLeave (_: unknown, event: IncomingEvent): Promise<void> {
    const online = (await this.realtime.members('room:general')).length
    await this.realtime.to('room:general').emit('presence', { left: connectionOf(event)?.id, online })
  }

  @OnEvent('room:general', 'message')
  async onMessage (message: ChatMessage): Promise<void> {
    await this.realtime.to('room:general').emit('message', message)   // every subscriber of the room
  }
}`}</Code>
        <p>
          Every handler receives <code>(payload, event)</code>, and <code>connectionOf(event)</code> is
          the connection that caused it. Presence is <code>members(channel)</code>: the connections
          subscribed right now, read from the store. By the time <code>@OnDisconnect</code> runs, the
          connection is already out of every channel, so the count it reads is already the new one.
        </p>
        <p>
          Any WebSocket client can take part, because the protocol is three JSON frames. The client in
          <code> @stone-js/realtime</code> sends them for you, in the browser and on Node, through the
          same <code>Broadcaster</code> API the server uses: <code>on()</code> subscribes, and
          <code> to().emit()</code> sends a frame up to the gateway.
        </p>
        <Code file='wire.json' lang='json'>{`{ "type": "subscribe", "channel": "room:general" }
{ "channel": "room:general", "event": "message", "payload": { "from": "ana", "text": "hello" } }
{ "type": "unsubscribe", "channel": "room:general" }`}</Code>
        <Code file='app/client.ts'>{`import { RealtimeClient } from '@stone-js/realtime'

const realtime = RealtimeClient.create({ url: 'ws://localhost:8080' })

realtime.on('room:general', (message) => console.log(message.event, message.payload))
await realtime.to('room:general').emit('message', { from: 'ana', text: 'hello' })`}</Code>

        <h2>What this does not do</h2>
        <ul>
          <li><strong>One process holds the sockets.</strong> The <code>memory</code> driver reaches the sockets of its own Node process. The <code>redis</code> driver publishes every broadcast on a Redis channel, for listeners you register with <code>realtime.on()</code>, but the Node adapter does not subscribe its sockets to it, so several socket servers behind a load balancer are not wired yet.</li>
          <li><strong>A gateway app is not an HTTP app.</strong> <code>@RealtimeGateway</code> makes the key router the kernel&apos;s event handler, and that cannot live in the same app as the HTTP router (<code>@NodeHttp</code>): the app refuses to start with a <code>KeyRoutingError</code>. The socket server and the HTTP API are two apps, and a memory broadcaster does not cross the line between them.</li>
          <li><strong>No access control on channels or connections.</strong> A subscribe frame is recorded before your <code>@OnSubscribe</code> runs, and an error in the handler does not undo it, so a channel name is not a secret. The gateway gets the connection and the frame, not the upgrade request, so there are no headers, cookies or query string to authenticate with, and a member is a connection id (<code>conn_1</code>, <code>conn_2</code>, counted from the server&apos;s start), not a user. Mapping one to the other is yours.</li>
          <li><strong>Live delivery only.</strong> A broadcast reaches the members it finds when it runs. Nothing is queued for a client that is offline or replayed later, and the client does not reconnect or resubscribe on its own. Work that must not be lost, an email or a webhook, belongs on <code>@stone-js/queue</code>, which retries with a growing delay and then dead-letters.</li>
          <li><strong>API Gateway takes more wiring than Node.</strong> The adapter maps <code>$connect</code>, <code>$disconnect</code> and each message onto the same gateway methods and keeps channel membership in DynamoDB (connection ids only). Pushing from a gateway there also needs the DynamoDB-backed broadcaster registered as the default by a provider you write, a gateway that reads it from <code>realtimeManager.connection()</code> when it answers (the default is chosen after the gateway is built, so destructuring <code>realtime</code> in the constructor would bind the in-memory one), and the Management API endpoint, which the adapter does not yet deliver to the broadcaster a gateway uses.</li>
        </ul>

        <h2>Why it matters</h2>
        <ul>
          <li><strong>The transport is the adapter&apos;s.</strong> The gateway holds no socket. It reads a frame and calls a broadcaster, so the same decorated methods are dispatched on the Node server and on the API Gateway adapter; only where the broadcaster comes from changes.</li>
          <li><strong>Nothing is kept between events.</strong> Every frame is an event with its own container. What must outlive it lives in a store, and which store is a choice you make, not a hidden cost.</li>
          <li><strong>One API on both ends.</strong> The browser and the server publish and subscribe through the same <code>Broadcaster</code>, so the code that emits and the code that listens are written once.</li>
        </ul>

        <p>
          The takeaway: an open socket is the adapter&apos;s job, each frame is an ordinary event, and
          presence is whatever store you chose. Write the gateway once, then pick the adapter and the
          store for where it runs. Start with
          <StoneLink to='/docs/extensions/realtime'> Realtime</StoneLink> for the broadcaster, the
          drivers and the client, then
          <StoneLink to='/docs/adapters/node-ws'> Node WebSocket</StoneLink> or
          <StoneLink to='/docs/adapters/aws-apigw-ws'> AWS API Gateway WebSocket</StoneLink> for the
          transport you run on. <StoneLink to='/docs/foundations/ephemeral-context'> The ephemeral context</StoneLink> explains
          why nothing survives between frames, and <StoneLink to='/docs/extensions/queue'> Queue</StoneLink> covers
          the work that must not be lost.
        </p>
      </ArticleLayout>
    )
  }
}

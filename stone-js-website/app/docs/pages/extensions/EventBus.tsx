import { JSX } from 'react'
import { Code, CodeTabs } from '../../components/Code'
import { siblings } from '../../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, H3, Callout, Principle, PropsTable, SeeAlso, Pager } from '../../components/content'

const PATH = '/docs/extensions/event-bus'

const DECL = `
import { StoneApp } from '@stone-js/core'
import { EventBus } from '@stone-js/event-bus'

@EventBus({ name: 'cloud', driver: 'eventbridge', source: 'my.app' })
@StoneApp({ name: 'orders' })
export class Application {}
`

const IMP = `
import { defineConfig, defineStoneApp } from '@stone-js/core'
import { eventBusBlueprint } from '@stone-js/event-bus'

// Enable the module on the manifest, exactly where the decorator sits
export const App = defineStoneApp({ name: 'app' }, [eventBusBlueprint])

// Then configure it
export const AppConfig = defineConfig((blueprint) => {
  blueprint.set('stone.eventBus', {
    default: 'cloud',
    targets: ['local', 'cloud'],
    connections: [{ name: 'cloud', driver: 'eventbridge', source: 'my.app' }]
  })
})
`

const LISTEN_DECL = `
import { StoneApp } from '@stone-js/core'
import { AwsLambda } from '@stone-js/aws-lambda-adapter'
import { BusListener } from '@stone-js/event-bus'

@BusListener({ source: 'detail-type' })   // which incoming property carries the routing key
@AwsLambda()
@StoneApp({ name: 'consumer' })
export class Application {}
`

const LISTEN_IMP = `
import { defineConfig, defineStoneApp } from '@stone-js/core'
import { keyRoutingBlueprint } from '@stone-js/router'
import { awsLambdaAdapterBlueprint } from '@stone-js/aws-lambda-adapter'

export const App = defineStoneApp(
  { name: 'consumer' },
  [keyRoutingBlueprint, awsLambdaAdapterBlueprint]
)

// which incoming property carries the routing key
export const AppConfig = defineConfig((blueprint) => {
  blueprint.set('stone.keyRouting.source', 'detail-type')
})
`

const HANDLER_DECL = `
import { BusHandler, OnBusEvent } from '@stone-js/event-bus'

@BusHandler()
export class Orders {
  @OnBusEvent('order.shipped')   async onShipped (payload: { id: string }) { /* … */ }
  @OnBusEvent('order.cancelled') async onCancelled (payload: { id: string }) { /* … */ }
}
`

const HANDLER_IMP = `
import { defineConfig, defineService } from '@stone-js/core'
import { defineKeyRoute } from '@stone-js/router'

export class Orders {
  async onShipped (payload: { id: string }) { /* … */ }
  async onCancelled (payload: { id: string }) { /* … */ }
}

// A class handler is a service, built by the container.
export const OrdersService = defineService(Orders, { isClass: true, alias: 'orders' })

// One key route per method, on the same class.
export const AppConfig = defineConfig((blueprint) => {
  blueprint.set('stone.keyRouting.definitions', [
    defineKeyRoute('order.shipped', Orders, { isClass: true, action: 'onShipped' }),
    defineKeyRoute('order.cancelled', Orders, { isClass: true, action: 'onCancelled' })
  ])
})
`

const EXTRACTOR_DECL = `
import { StoneApp } from '@stone-js/core'
import { AwsLambda } from '@stone-js/aws-lambda-adapter'
import { BusListener } from '@stone-js/event-bus'

@BusListener({
  extractor: (event) => {
    const raw = event.metadata as { type: string, data: unknown }
    return { key: raw.type, payload: raw.data }
  }
})
@AwsLambda()
@StoneApp({ name: 'consumer' })
export class Application {}
`

const EXTRACTOR_IMP = `
import { defineConfig, defineStoneApp, IncomingEvent } from '@stone-js/core'
import { keyRoutingBlueprint } from '@stone-js/router'
import { awsLambdaAdapterBlueprint } from '@stone-js/aws-lambda-adapter'

export const App = defineStoneApp(
  { name: 'consumer' },
  [keyRoutingBlueprint, awsLambdaAdapterBlueprint]
)

export const AppConfig = defineConfig((blueprint) => {
  blueprint.set('stone.keyRouting.extractor', (event: IncomingEvent) => {
    const raw = event.metadata as { type: string, data: unknown }
    return { key: raw.type, payload: raw.data }
  })
})
`

/**
 * Extensions: Event Bus.
 */
@Page(PATH, { layout: 'docs' })
export class EventBus implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'Event Bus',
      description: 'Emit domain events to local and/or cloud targets, and route incoming bus events to @OnBusEvent handlers on any simple cloud adapter. EventBridge driver, key-router dispatch.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Extensions' title='Event Bus' />
        <Lead>
          <code>emit</code> on one side, <code>@OnBusEvent</code> on the other. The in-process
          <code> EventEmitter</code> already handles local events; <code>@stone-js/event-bus</code>
          handles the cloud: publish a domain event to <code>local</code> and/or <code>cloud</code>
          targets, and route incoming bus events to their handlers, on any simple cloud adapter. No
          dedicated adapter, no touching the core.
        </Lead>

        <H2>Install</H2>
        <Code file='terminal' lang='bash'>{`npm i @stone-js/event-bus
npm i @aws-sdk/client-eventbridge   # only for the EventBridge driver`}</Code>

        <H2>Emit</H2>
        <Principle
          principle={
            <p>
              Publishing a domain fact is part of the domain. Whether a listener is in this process or
              another service reached through a cloud bus is context. The code emits once; the runtime
              resolves who hears it.
            </p>
          }
          incarnation={
            <p>
              One <code>emit(name, payload, {'{'} targets {'}'})</code>. <code>local</code> uses the
              app's <code>EventEmitter</code> (used, not modified); <code>cloud</code> publishes
              through the driver. <code>eventBus</code> is injected.
            </p>
          }
        />
        <CodeTabs file='app/Application.ts' decl={DECL} imp={IMP} />
        <Code file='app/OrderService.ts'>{`export class OrderService {
  constructor ({ eventBus }) { this.eventBus = eventBus }   // the container hands its services in one object

  async ship (order) {
    // reaches in-process listeners AND the cloud bus, same code, monolith or distributed
    await this.eventBus.emit('order.shipped', { id: order.id }, { targets: ['local', 'cloud'] })
  }
}`}</Code>
        <p>
          The name of the connection is the name of the target: the decorator above calls it
          <code> cloud</code>, so <code>targets: ['local', 'cloud']</code> names two connections that
          exist. A target no connection answers to is a failure like any other, see below.
        </p>

        <H3>When a target refuses</H3>
        <p>
          <code>emit</code> waits for every target, in order, and <strong>every target is
          attempted</strong>: a target that fails never keeps the next ones from receiving the event.
          Once all have been tried, <code>emit</code> rejects, with the target's own error when one
          failed, or with an <code>AggregateError</code> (one error per failed target, in target
          order) when several did.
        </p>
        <p>
          The cloud target can refuse without the call failing. EventBridge answers
          <code> PutEvents</code> with HTTP 200 even when it refuses an entry (throttling, a malformed
          entry): the verdict is in the body, in <code>FailedEntryCount</code>. The driver reads it,
          and <code>emit</code> rejects with an <code>EventBusError</code> whose <code>code</code> is
          the entry's <code>ErrorCode</code> and whose <code>metadata</code> carries
          <code> ErrorCode</code>, <code>ErrorMessage</code> and the response <code>Entries</code>.
          An empty or missing reply is still read as a success. An event that was never published is
          therefore never mistaken for one that was, and a caller that cares handles the rejection:
        </p>
        <Code file='app/OrderService.ts'>{`import { EventBusError } from '@stone-js/event-bus'

async ship (order) {
  try {
    await this.eventBus.emit('order.shipped', { id: order.id }, { targets: ['cloud', 'local'] })
  } catch (error) {
    // One target failed: its own error. Several: an AggregateError, in target order.
    const failures = error instanceof AggregateError ? error.errors : [error]

    for (const failure of failures) {
      if (failure instanceof EventBusError) {
        // failure.code is the EventBridge ErrorCode, for instance 'ThrottlingException';
        // failure.metadata carries ErrorCode, ErrorMessage and the Entries of the reply.
      }
    }

    throw error   // 'local' listeners have heard the event all the same
  }
}`}</Code>

        <H2>Listen, on any cloud adapter</H2>
        <p>
          The listener side needs no adapter of its own: it is the light key-router from
          <code> @stone-js/router</code>. <code>@BusListener</code>, <code>@BusHandler</code> and
          <code> @OnBusEvent</code> are bus-flavoured aliases of <code>@KeyRouting</code>,
          <code> @KeyHandler</code> and <code>@OnKey</code>, so the router installs itself as the
          kernel event handler. Stack <code>@BusListener()</code> on a simple cloud adapter (here AWS
          Lambda); the adapter receives the event, the light router dispatches it.
        </p>
        <CodeTabs file='app/Application.ts' decl={LISTEN_DECL} imp={LISTEN_IMP} />
        <CodeTabs file='app/Orders.ts' decl={HANDLER_DECL} imp={HANDLER_IMP} />

        <H3>The routing key is configurable</H3>
        <p>
          The <code>source</code> names the incoming-event property holding the key. It defaults to
          <code> detail-type</code> (where the EventBridge driver puts the event name, so the pair
          round-trips), and is never hard-coded: set another property, or pass a full
          <code> extractor</code> for any bus shape.
        </p>
        <CodeTabs file='app/Application.ts' decl={EXTRACTOR_DECL} imp={EXTRACTOR_IMP} />

        <Callout kind='note' title='emit → Lambda → handler, and → postToConnection'>
          The consumer function is the generic cloud adapter plus the key-router, no bespoke wiring.
          The same emit-to-fan-out shape backs realtime on API Gateway: broadcast becomes an emit, a
          Lambda relays it to connections via <code>postToConnection</code>.
        </Callout>

        <H2>Drivers</H2>
        <PropsTable nameHeader='driver' rows={[
          { name: 'local', type: 'built-in', desc: 'The app EventEmitter. In-process delivery, zero-config.' },
          { name: 'memory', type: 'built-in', desc: 'Records emitted messages for tests and local dev.' },
          { name: 'eventbridge', type: 'AWS SDK', desc: 'PutEvents (Source / DetailType / Detail); rules fan out to consumer functions.' }
        ]} />

        <H3>EventBridge connection options</H3>
        <PropsTable nameHeader='option' rows={[
          { name: 'source', type: 'string', default: "'stone.app'", desc: <>The <code>Source</code> of each entry. An <code>emit</code> overrides it for one call with <code>{'{ source }'}</code>.</> },
          { name: 'busName', type: 'string', default: "'default'", desc: <>The event bus the entries are put on (<code>EventBusName</code>).</> },
          { name: 'region', type: 'string', desc: 'Passed to the client the driver builds. Unused when you hand it a client.' },
          { name: 'client', type: 'EventBridgeClient', desc: <>A client you already built. Without one, the driver builds its own the first time it emits and keeps it: once per connection, however many events it publishes.</> }
        ]} />
        <p>
          The <code>DetailType</code> of an entry is the event name, unless one call says otherwise
          with <code>{'{ detailType }'}</code>. The event payload travels as the <code>Detail</code>,
          as JSON.
        </p>

        <SeeAlso links={[
          { title: 'Testing', path: '/docs/extensions/testing' },
          { title: 'Queue', path: '/docs/extensions/queue' },
          { title: 'Realtime', path: '/docs/extensions/realtime' },
          { title: 'AWS API Gateway WebSocket adapter', path: '/docs/adapters/aws-apigw-ws' },
          { title: 'AWS Lambda adapter', path: '/docs/adapters/aws-lambda' }
        ]} />
        <Pager {...siblings(PATH)} />
      </>
    )
  }
}

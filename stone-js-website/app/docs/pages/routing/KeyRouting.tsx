import { JSX } from 'react'
import { Code, CodeTabs } from '../../components/Code'
import { siblings } from '../../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent, StoneLink } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, H3, Callout, PropsTable, SeeAlso, Pager } from '../../components/content'

const PATH = '/docs/routing/key-routing'

const APP_DECL = `
import { StoneApp } from '@stone-js/core'
import { AwsLambda } from '@stone-js/aws-lambda-adapter'
import { KeyRouting } from '@stone-js/router'

@KeyRouting({ source: 'detail-type' })   // which property of the raw event carries the key
@AwsLambda()
@StoneApp({ name: 'consumer' })
export class Application {}
`

const APP_IMP = `
import { defineConfig, defineStoneApp } from '@stone-js/core'
import { keyRoutingBlueprint } from '@stone-js/router'
import { awsLambdaAdapterBlueprint } from '@stone-js/aws-lambda-adapter'

export const App = defineStoneApp(
  { name: 'consumer' },
  [keyRoutingBlueprint, awsLambdaAdapterBlueprint]
)

// which property of the raw event carries the key
export const AppConfig = defineConfig((blueprint) => {
  blueprint.set('stone.keyRouting.source', 'detail-type')
})
`

const HANDLERS_DECL = `
import { KeyHandler, OnKey } from '@stone-js/router'

@KeyHandler()
export class Handlers {
  @OnKey('order.shipped')   async onShipped (payload, event) { return { shipped: payload.orderId } }
  @OnKey('order.cancelled') async onCancelled (payload) { return { cancelled: payload.orderId } }
}
`

const HANDLERS_IMP = `
import { defineConfig, defineService } from '@stone-js/core'
import { defineKeyRoute } from '@stone-js/router'

// A function handler needs nothing else.
const onCancelled = async (payload) => ({ cancelled: payload.orderId })

// A class handler is a service, built by the container. Its method is handle() by default.
export class OnShipped {
  async handle (payload, event) { return { shipped: payload.orderId } }
}
export const OnShippedService = defineService(OnShipped, { isClass: true })

export const AppConfig = defineConfig((blueprint) => {
  blueprint.set('stone.keyRouting.definitions', [
    defineKeyRoute('order.shipped', OnShipped, { isClass: true }),
    defineKeyRoute('order.cancelled', onCancelled)
  ])
})
`

const EXTRACTOR_DECL = `
import { StoneApp } from '@stone-js/core'
import { AwsLambda } from '@stone-js/aws-lambda-adapter'
import { KeyRouting } from '@stone-js/router'

@KeyRouting({
  // The raw event of the platform is event.metadata. Here it looks like { type, data }.
  extractor: (event) => {
    const raw = event.metadata
    return { key: raw.type, payload: raw.data }
  },
  strict: true
})
@AwsLambda()
@StoneApp({ name: 'consumer' })
export class Application {}
`

const EXTRACTOR_IMP = `
import { defineConfig, defineStoneApp } from '@stone-js/core'
import { keyRoutingBlueprint } from '@stone-js/router'
import { awsLambdaAdapterBlueprint } from '@stone-js/aws-lambda-adapter'

export const App = defineStoneApp(
  { name: 'consumer' },
  [keyRoutingBlueprint, awsLambdaAdapterBlueprint]
)

export const AppConfig = defineConfig((blueprint) => {
  // The raw event of the platform is event.metadata. Here it looks like { type, data }.
  blueprint.set('stone.keyRouting.extractor', (event) => {
    const raw = event.metadata
    return { key: raw.type, payload: raw.data }
  })
  blueprint.set('stone.keyRouting.strict', true)
})
`

/**
 * Routing: Key routing (light).
 */
@Page(PATH, { layout: 'docs' })
export class KeyRouting implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'Key routing (light)',
      description: 'The event-routing sibling of @Routing(): route events by a key, not a path. One kernel handler for bus events and realtime gateways, tree-shaken away when unused.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Routing' title='Key routing (light)' />
        <Lead>
          Not every event has a URL. A cloud bus message or a WebSocket frame is keyed by a name, not
          a path. <code>@KeyRouting()</code> is the event-routing sibling of
          <code> @Routing()</code>: it installs a tiny kernel event handler that routes by a
          <em> key</em> instead of matching a route. Same pattern as the full router
          (<code>adapter → kernel → handler</code>), a fraction of the size, and tree-shaken away when
          you do not use it.
        </Lead>

        <H2>Why a second router</H2>
        <p>
          The universal <code>@Routing()</code> carries paths, parameters, constraints, groups and URL
          generation, everything an HTTP surface needs. An event consumer needs none of that: it maps
          <code> order.shipped</code> to a handler. Forcing the full router onto a queue worker or a
          bus consumer is weight with no benefit. <code>@KeyRouting()</code> is that mapping and
          nothing else, a minimal key-to-handler registry that ships inside the router package.
        </p>
        <Callout kind='note' title='They are mutually exclusive'>
          Both routers provide <code>stone.kernel.eventHandler</code>, so an application uses one or
          the other. Declaring <code>@Routing()</code> and <code>@KeyRouting()</code> together throws
          at build time. Tree-shaking keeps the full router out of the bundle when only
          <code> @KeyRouting()</code> is present.
        </Callout>

        <H2>Install and enable it</H2>
        <p>
          Stack it on any adapter that runs the kernel. Each incoming event is routed by a key read
          from a configurable property of the raw event the adapter received.
        </p>
        <Code file='terminal' lang='bash'>{`npm i @stone-js/router`}</Code>
        <CodeTabs file='app/Application.ts' decl={APP_DECL} imp={APP_IMP} />

        <H3>Handlers</H3>
        <p>
          A handler receives two things: the <strong>payload</strong> and the incoming
          {' '}<strong>event</strong>. What it returns is the response.
        </p>
        <CodeTabs file='app/Handlers.ts' decl={HANDLERS_DECL} imp={HANDLERS_IMP} />

        <H3>The routing key is configurable</H3>
        <p>
          The adapter keeps the raw platform event as the incoming event's <code>metadata</code>. The
          light router reads the key from it, <code>event.metadata[source]</code>, and
          {' '}<code>source</code> names that property: it defaults to <code>detail-type</code>, where
          cloud buses put the event name. The key must be a string.
        </p>
        <ul>
          <li><strong>The payload</strong> is the raw event's <code>detail</code>, or the whole raw event when it has none.</li>
          <li><strong>No key, or no handler for it</strong>: nothing is called and the invocation succeeds with an empty response. With <code>strict: true</code> it is rejected instead, with a <code>KeyRoutingError</code>, so the platform sees a failed invocation.</li>
          <li><strong>Any other shape</strong>: pass a full <code>extractor</code>, which returns the key and the payload.</li>
        </ul>
        <CodeTabs file='app/Application.ts' decl={EXTRACTOR_DECL} imp={EXTRACTOR_IMP} />
        <Callout kind='important' title='Set each key on its own'>
          Write <code>stone.keyRouting.extractor</code> and <code>stone.keyRouting.strict</code> one
          by one, as above. <code>blueprint.set('stone.keyRouting', {'{ ... }'})</code> replaces
          everything under <code>stone.keyRouting</code>, the handlers you registered included:
          every key then finds no handler, and with <code>strict</code> every invocation fails. See{' '}
          <StoneLink to='/docs/essentials/configuration'>Configuration</StoneLink>.
        </Callout>
        <Callout kind='important' title='The raw event is event.metadata'>
          Read it as <code>event.metadata</code>. <code>event.get('metadata')</code> is not the same
          thing: <code>get(key)</code> reads a path <em>inside</em> the metadata, so that is
          {' '}<code>metadata.metadata</code>, a property no adapter sets. An extractor written with
          {' '}<code>event.get('metadata', {'{}'})</code> finds no key, and the event never reaches its
          handler: without <code>strict</code>, the invocation succeeds with an empty response and
          nothing says why.
        </Callout>

        <H2>Who uses it</H2>
        <PropsTable nameHeader='caller' rows={[
          { name: '@stone-js/event-bus', type: 'listener', desc: 'Incoming bus events (@OnBusEvent) route through the light router on any cloud adapter.' },
          { name: '@stone-js/realtime', type: 'gateways', desc: 'WebSocket adapters feed socket events to the kernel; @On* gateway methods are keyed handlers.' }
        ]} />
        <Callout kind='note' title='CLI commands have their own router'>
          The Node CLI adapter installs its own kernel event handler, which dispatches the commands
          of <code>stone.adapter.commands</code>. It does not go through the light router, and a
          console application does not use <code>@KeyRouting()</code>.
        </Callout>

        <SeeAlso links={[
          { title: 'Routing overview', path: '/docs/routing' },
          { title: 'Event Bus', path: '/docs/extensions/event-bus' },
          { title: 'Realtime', path: '/docs/extensions/realtime' }
        ]} />
        <Pager {...siblings(PATH)} />
      </>
    )
  }
}

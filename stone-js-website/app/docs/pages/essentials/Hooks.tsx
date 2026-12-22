import { JSX } from 'react'
import { CodeTabs } from '../../components/Code'
import { siblings } from '../../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, Callout, PropsTable, SeeAlso, Pager } from '../../components/content'

const PATH = '/docs/essentials/hooks'

const DECL = `
import { Hook, StoneApp, IBlueprint, IContainer } from '@stone-js/core'
import { pool } from './pool'
import { Audit } from './Audit'

@StoneApp({ name: 'tasks' })
export class Application {
  // An adapter hook: it receives { context, error, blueprint }, and no container.
  @Hook('onStart')
  async warmUp ({ blueprint }: { blueprint: IBlueprint }) {
    // once, when the app starts
    await pool.open(blueprint.get<string>('stone.tasks.databaseUrl', 'postgres://localhost/tasks'))
  }

  @Hook('onStop')
  async drain () {
    await pool.close()   // once, when the process stops
  }

  // A kernel hook: it receives the container of the event, and it fires for every event.
  @Hook('onTerminate')
  async flush (container: IContainer) {
    await container.resolve<Audit>('audit').flush()   // after each response
  }
}
`

const IMP = `
import { defineHookListener, IBlueprint, IContainer } from '@stone-js/core'
import { pool } from './pool'
import { Audit } from './Audit'

// One export per hook: each export is one module, and an array of them is not a module.
export const warmUp = defineHookListener(
  async ({ blueprint }: { blueprint: IBlueprint }) => {
    // once, when the app starts
    await pool.open(blueprint.get<string>('stone.tasks.databaseUrl', 'postgres://localhost/tasks'))
  },
  { name: 'onStart' }
)

export const drain = defineHookListener(
  async () => { await pool.close() },   // once, when the process stops
  { name: 'onStop' }
)

export const flush = defineHookListener(
  async (container: IContainer) => {
    await container.resolve<Audit>('audit').flush()   // after each response
  },
  { name: 'onTerminate' }
)
`

/**
 * Essentials: hooks (practical).
 */
@Page(PATH, { layout: 'docs' })
export class Hooks implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'Hooks & lifecycle',
      description: 'Run code at precise moments in the app and event lifecycle, startup, shutdown, around each event, without threading it through your handlers.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Essentials' title='Hooks & lifecycle' />
        <Lead>
          Some work has to happen at a specific moment, not in response to a request: open a pool at
          startup, flush it at shutdown, observe every event as it passes. Hooks give you those
          moments by name, so that code lives where it belongs instead of leaking into handlers.
        </Lead>

        <H2>Declaring a hook</H2>
        <p>
          Mark a method with <code>@Hook(name)</code>. The adapter or the kernel calls it at the
          matching moment, and what it receives depends on who fires it. The hooks of the adapter
          (<code>onStart</code>, <code>onStop</code>, <code>onBuildingIncomingEvent</code>,
          {' '}<code>onBuildingRawResponse</code>) receive <code>{'{ context, error, blueprint }'}</code>:
          there is no container yet, so read what you need from the blueprint. The hooks of the kernel,
          every other one, receive the container of the event.
        </p>
        <CodeTabs file='app/Application.ts' decl={DECL} imp={IMP} />
        <p>
          <code>onStart</code> and <code>onStop</code> fire once per process. Every other hook fires for
          each event, inside its own ephemeral container, <code>onInit</code> and <code>onTerminate</code>{' '}
          included: <code>onInit</code> when the container of the event is ready, <code>onTerminate</code>{' '}
          when its response has been built.
        </p>

        <H2>The lifecycle moments</H2>
        <PropsTable nameHeader='Hook' rows={[
          { name: 'onStart', type: 'once', desc: 'The adapter has started, before it accepts the first cause. Receives { context, error, blueprint }.' },
          { name: 'onInit', type: 'per event', desc: 'The container of the event is up and its providers are registered. Receives the container.' },
          { name: 'onHandlingEvent', type: 'per event', desc: 'An event is about to be handled. Receives the container.' },
          { name: 'onExecutingEventHandler', type: 'per event', desc: 'The handler is about to run. Receives the container.' },
          { name: 'onExecutingErrorHandler', type: 'per event', desc: 'An error handler is about to run, after a throw. Receives the container.' },
          { name: 'onTerminate', type: 'per event', desc: 'The response is built and the event is over. Receives the container.' },
          { name: 'onStop', type: 'once', desc: 'The process is stopping. The Node HTTP adapter fires it on SIGINT and SIGTERM, before it closes the server. Receives { context, error, blueprint }.' }
        ]} />
        <p>
          Within one event they fire in this order: <code>onInit</code>,{' '}
          <code>onBuildingIncomingEvent</code>, <code>onHandlingEvent</code>, <code>onEvent</code>,{' '}
          <code>onExecutingEventHandler</code> (and <code>onExecutingErrorHandler</code> when it threw),{' '}
          <code>onPreparingResponse</code>, <code>onResponsePrepared</code>, <code>onEventHandled</code>,{' '}
          <code>onBuildingRawResponse</code>, <code>onTerminate</code>.
        </p>

        <Callout kind='note' title='Hook or middleware?'>
          Use a hook for lifecycle moments (startup, shutdown, cross-event observation). Use middleware
          to participate in handling a specific event (guarding, transforming). Reaching for the wrong
          one is the usual source of confusion; keep the two roles distinct.
        </Callout>

        <SeeAlso links={[
          { title: 'Lifecycle & the kernel', path: '/docs/foundations/lifecycle' },
          { title: 'Middleware & the pipeline', path: '/docs/foundations/middleware' },
          { title: 'Events & listeners', path: '/docs/essentials/events' }
        ]} />
        <Pager {...siblings(PATH)} />
      </>
    )
  }
}

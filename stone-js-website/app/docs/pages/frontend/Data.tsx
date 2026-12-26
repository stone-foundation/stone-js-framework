import { JSX } from 'react'
import { Code, CodeTabs } from '../../components/Code'
import { siblings } from '../../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, H3, Callout, Principle, SeeAlso, Pager } from '../../components/content'

const PATH = '/docs/frontend/data'

const DECL = `
import { Page, IPage, ReactIncomingEvent, PageRenderContext } from '@stone-js/use-react'

@Page('/tasks/:id')
export class TaskPage implements IPage<ReactIncomingEvent> {
  // Services arrive in the constructor, by alias, like any class.
  constructor ({ tasks }: { tasks: TaskService }) {
    this.tasks = tasks
  }

  // The loader: receives the event and runs before render. On SSR it runs on the
  // server; on a client navigation it runs in the browser. Same code, either way.
  async handle (event: ReactIncomingEvent) {
    return this.tasks.find(event.getParam('id'))
  }

  render ({ data }: PageRenderContext<Task>) {
    return <h1>{data?.title}</h1>
  }
}
`

const IMP = `
import { definePage } from '@stone-js/use-react'

const TaskPage = ({ tasks }) => ({
  handle: (event) => tasks.find(event.getParam('id')),
  render: ({ data }) => <h1>{data.title}</h1>
})

// One export per page: the build collects each export, not the contents of an array.
export const taskPage = definePage(TaskPage, { path: '/tasks/:id' })
`

const LOADER_DECL = `
import {
  Page, IPage, ReactIncomingEvent, PageRenderContext,
  defineServerLoader, runServerLoader, createServerLoaderContext
} from '@stone-js/use-react'

type Report = { title: string }

// The loader receives a context: the event, isServer and isClient, the request's token and
// cookies, a fetch and an abort signal. It does not receive the container.
const loadReport = defineServerLoader<Report, ReactIncomingEvent>(async ({ event, fetch, signal }) => {
  const response = await fetch(\`https://api.example.com/reports/\${event.getParam('id')}\`, { signal })
  if (!response.ok) throw new Error('report unavailable')
  return await response.json()
}, { policy: 'server-first' })

@Page('/reports/:id')
export class ReportPage implements IPage<ReactIncomingEvent> {
  async handle (event: ReactIncomingEvent) {
    const context = createServerLoaderContext({ event, isServer: typeof window === 'undefined' })
    const outcome = await runServerLoader(loadReport, context)
    return outcome.data   // undefined when the load failed: render without it
  }

  render ({ data }: PageRenderContext<Report>) {
    return <h1>{data?.title ?? 'Report unavailable'}</h1>
  }
}
`

const LOADER_IMP = `
import {
  definePage, defineServerLoader, runServerLoader, createServerLoaderContext, ReactIncomingEvent
} from '@stone-js/use-react'

type Report = { title: string }

// The loader receives a context: the event, isServer and isClient, the request's token and
// cookies, a fetch and an abort signal. It does not receive the container.
const loadReport = defineServerLoader<Report, ReactIncomingEvent>(async ({ event, fetch, signal }) => {
  const response = await fetch(\`https://api.example.com/reports/\${event.getParam('id')}\`, { signal })
  if (!response.ok) throw new Error('report unavailable')
  return await response.json()
}, { policy: 'server-first' })

const ReportPage = () => ({
  handle: async (event) => {
    const context = createServerLoaderContext({ event, isServer: typeof window === 'undefined' })
    const outcome = await runServerLoader(loadReport, context)
    return outcome.data   // undefined when the load failed: render without it
  },
  render: ({ data }) => <h1>{data?.title ?? 'Report unavailable'}</h1>
})

export const reportPage = definePage(ReportPage, { path: '/reports/:id' })
`

/**
 * Frontend: data fetching.
 */
@Page(PATH, { layout: 'docs' })
export class Data implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'Data fetching',
      description: 'Load a page’s data with its handle loader; read it with useData. One loader serves the server render and client navigations alike.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Frontend' title='Data fetching' />
        <Lead>
          A page loads its data in one place: <code>handle</code>. That is the same loader whether the
          page is rendered on the server for the first paint or resolved in the browser on a client
          navigation, so there is no separate server codebase to keep in sync.
        </Lead>

        <H2>One loader, both sides</H2>
        <Principle
          principle={
            <p>
              A page has one place to load its data, and it is the same place on the server and in
              the browser. With a single loader there are not two paths to keep in sync: the page
              fetches its data the same way wherever it renders.
            </p>
          }
          incarnation={
            <p>
              A page's <code>handle</code> is an event handler: it reads the event, resolves services,
              returns data. On SSR it runs server-side and the result is serialised into the page; on a
              client navigation it runs in the browser. Its return is the render's <code>data</code>.
            </p>
          }
        />
        <CodeTabs file='app/pages/TaskPage.tsx' decl={DECL} imp={IMP} />

        <H2>Reading data</H2>
        <p>
          <code>render</code> receives <code>data</code> directly; deeper components read it with
          <code> useData()</code>, so you rarely thread it through props.
        </p>
        <Code file='app/pages/TaskMeta.tsx' lang='tsx'>{`import { useData } from '@stone-js/use-react'

export function TaskMeta () {
  const task = useData<Task>()
  return <small>Created {task?.createdAt}</small>
}`}</Code>

        <H3>Server loaders</H3>
        <p>
          When a page needs the request's own credentials, or must degrade gracefully when its
          source fails, wrap the fetch in a server loader and run it from <code>handle</code>. The
          loader receives a context, not the container: the <code>event</code>, <code>isServer</code>{' '}
          and <code>isClient</code>, the request's <code>token</code> and <code>cookies</code>, a{' '}
          <code>fetch</code> and an abort <code>signal</code>. Services still reach a page through
          its constructor, as above.
        </p>
        <CodeTabs file='app/pages/ReportPage.tsx' decl={LOADER_DECL} imp={LOADER_IMP} />
        <p>
          <code>runServerLoader</code> does not throw when the load fails. It answers an outcome,
          the <code>data</code> with a <code>status</code> and a <code>clientFetch</code> flag, and
          the <code>policy</code> decides which: <code>server-first</code> (the default) flags the
          client to try again, <code>server-only</code> gives up, or answers its{' '}
          <code>fallback</code> when it has one, and <code>client-only</code> never loads on the
          server.
        </p>

        <H2>Loading states</H2>
        <p>
          On the first paint (SSR/SSG) the data is already there, no spinner, no layout shift. On a
          client navigation, the loader runs before the new page shows; the current page stays put
          until it resolves, so there is no flash of empty UI. For slow loaders, render pending UI with
          React's ordinary tools (<code>Suspense</code>, a transition), the data layer does not fight
          them.
        </p>
        <Callout kind='important' title='Loaders run where you think'>
          Be deliberate about what a page loader touches. In an SSR app a naive <code>handle</code>
          runs in the browser on client navigations, and so does a server loader: on the client,
          <code> runServerLoader</code> runs the load whatever its policy. Keep secrets and direct
          database access behind an API that the loader reaches with <code>fetch</code>, and
          validate any input the loader reads.
        </Callout>

        <SeeAlso links={[
          { title: 'Pages', path: '/docs/frontend/pages' },
          { title: 'Rendering: CSR, SSR, SSG', path: '/docs/frontend/rendering' },
          { title: 'Incoming event', path: '/docs/essentials/incoming-event' }
        ]} />
        <Pager {...siblings(PATH)} />
      </>
    )
  }
}

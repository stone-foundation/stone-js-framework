import { JSX } from 'react'
import { CodeTabs } from '../../components/Code'
import { siblings } from '../../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, H3, Callout, PropsTable, SeeAlso, Pager } from '../../components/content'

const PATH = '/docs/frontend/pages'

const DECL = `
import { Page, IPage, ReactIncomingEvent, HeadContext, PageRenderContext } from '@stone-js/use-react'
import { JSX } from 'react'

@Page('/tasks')
export class TasksPage implements IPage<ReactIncomingEvent> {
  // Services arrive in the constructor, by alias, like any class.
  constructor ({ tasks }: { tasks: TaskService }) {
    this.tasks = tasks
  }

  // Optional loader: receives the event, runs before render (server or client).
  handle () {
    return this.tasks.list()
  }

  // Optional document head for this page.
  head (): HeadContext {
    return { title: 'Tasks', description: 'Everything to do.' }
  }

  // Required: return the view.
  render ({ data = [] }: PageRenderContext<Task[]>): JSX.Element {
    return <ul>{data.map((t) => <li key={t.id}>{t.title}</li>)}</ul>
  }
}
`

const IMP = `
import { definePage } from '@stone-js/use-react'

// A factory: it receives the bindings, destructured, and returns the page.
const TasksPage = ({ tasks }) => ({
  handle: () => tasks.list(),
  head: () => ({ title: 'Tasks', description: 'Everything to do.' }),
  render: ({ data }) => <ul>{data.map((t) => <li key={t.id}>{t.title}</li>)}</ul>
})

// A page is a factory unless you say it is a class (isClass: true).
// One export per page: the build collects each export, not the contents of an array.
// The blueprint is all the file exports: TasksPage itself does not need to be.
export const tasksPage = definePage(TasksPage, { path: '/tasks' })
`

/**
 * Frontend: pages.
 */
@Page(PATH, { layout: 'docs' })
export class Pages implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'Pages',
      description: 'A page is a route that renders. Load data with handle, describe the head with head, return the view with render.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Frontend' title='Pages' />
        <Lead>
          A page is the frontend's handler: a route that resolves into a view. It shares the handler
          contract you already know, with one addition, <code>render</code>, and one convenience,
          <code> head</code>. Data still comes from <code>handle</code>.
        </Lead>

        <H2>The page contract</H2>
        <p>
          Mark a class with <code>@Page(path)</code> (or register a <code>definePage</code>). Three
          methods, all but <code>render</code> optional:
        </p>
        <PropsTable nameHeader='Method' rows={[
          { name: 'handle(event)', type: 'loader', desc: 'Receives the event. Load the page data before render; its return is available as data. Optional.' },
          { name: 'render(context)', type: 'view', required: true, desc: 'Return the React node. Receives { data, event, container, statusCode }.' },
          { name: 'head(context)', type: 'metadata', desc: 'Return the document head for this page (title, meta, ...). Optional.' }
        ]} />
        <CodeTabs file='app/pages/TasksPage.tsx' decl={DECL} imp={IMP} />
        <p>
          A page written with <code>definePage</code> also shows up when the views are lazy, which is
          the default: the blueprint the file exports is enough, and the factory or the class you
          wrote does not have to be exported.
        </p>

        <H3>The render context</H3>
        <p>
          <code>render</code> receives the data from <code>handle</code>, the event, the container and
          a status code. Reading data is usually done straight from the argument, or with
          <code> useData()</code> deeper in the tree.
        </p>

        <Callout kind='note' title='handle is the loader you already know'>
          A page's <code>handle</code> is the same event handler contract as the backend: it can read
          the event, resolve services, and return data. On SSR it runs on the server; on a client
          navigation it runs in the browser. See Data fetching.
        </Callout>

        <SeeAlso links={[
          { title: 'Layouts', path: '/docs/frontend/layouts' },
          { title: 'Data fetching', path: '/docs/frontend/data' },
          { title: 'Head & metadata', path: '/docs/frontend/head' },
          { title: 'Routing', path: '/docs/routing' }
        ]} />
        <Pager {...siblings(PATH)} />
      </>
    )
  }
}

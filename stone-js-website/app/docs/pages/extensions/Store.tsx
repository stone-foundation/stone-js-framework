import { JSX } from 'react'
import { siblings } from '../../nav'
import { Code, CodeTabs } from '../../components/Code'
import { HeadContext, IPage, Page, ReactIncomingEvent } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, H3, Callout, Principle, Aphorism, PropsTable, SeeAlso, Pager } from '../../components/content'

const PATH = '/docs/extensions/store'

const DECL = `
import { StoneApp } from '@stone-js/core'
import { Store, defineStore } from '@stone-js/store'

@Store({ stores: [defineStore({ name: 'tasks', state: { items: [], filter: 'all' } })] })
@StoneApp({ name: 'app' })
export class Application {}
`

const IMP = `
import { defineConfig, defineStoneApp } from '@stone-js/core'
import { defineStore, storeBlueprint } from '@stone-js/store'

export const App = defineStoneApp({ name: 'app' }, [storeBlueprint])

export const AppConfig = defineConfig((blueprint) => {
  blueprint.set('stone.store.stores', [
    defineStore({ name: 'tasks', state: { items: [], filter: 'all' } })
  ])
})
`

const READ = `
import { useContainer } from '@stone-js/use-react'

export function TaskList () {
  const store = useContainer().make('store.tasks')
  const items = store.select((state) => state.items)

  return <ul>{items.map((item) => <li key={item.id}>{item.title}</li>)}</ul>
}
`

const WRITE = `
// Anywhere the container reaches: a handler, a service, a page.
constructor ({ 'store.tasks': tasks }) {
  this.tasks = tasks
}

addTask (task) {
  this.tasks.setState((state) => ({ items: [...state.items, task] }))
}
`

const SHARED_DECL = `
import { StoneApp } from '@stone-js/core'
import { Store, defineStore } from '@stone-js/store'

@Store({
  stores: [defineStore({ name: 'tasks', state: { items: [], filter: 'all' }, perRequest: false })]
})
@StoneApp({ name: 'app' })
export class Application {}
`

const SHARED_IMP = `
import { defineConfig, defineStoneApp } from '@stone-js/core'
import { defineStore, storeBlueprint } from '@stone-js/store'

export const App = defineStoneApp({ name: 'app' }, [storeBlueprint])

export const AppConfig = defineConfig((blueprint) => {
  blueprint.set('stone.store.stores', [
    defineStore({ name: 'tasks', state: { items: [], filter: 'all' }, perRequest: false })
  ])
})
`

const LIFETIME = `
const tasks = container.make('store.tasks')
tasks.setState({ filter: 'done' })

// Default: every resolution is a new store, built from the declared state.
container.make('store.tasks') === tasks                     // false
container.make('store.tasks').getState().filter             // 'all'

// With perRequest: false: the same store, for the rest of the event.
container.make('store.tasks') === tasks                     // true
container.make('store.tasks').getState().filter             // 'done'
`

/**
 * Extensions: the universal store.
 */
@Page(PATH, { layout: 'docs' })
export class Store implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'Store: universal state',
      description: 'State that crosses the server-to-browser boundary: declared once, resolved from the container, isolated from other requests by default, and hydrated from the render snapshot before the first render.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Extensions' title='Store: universal state' />
        <Lead>
          A store holds state your pages and services read. What makes this one worth having in the
          framework is not the API, which is small on purpose. It is that state has to cross the
          server-to-browser boundary, and crossing it correctly is not something a store can do from
          the outside.
        </Lead>

        <H2>Install and enable</H2>
        <Code file='terminal' lang='bash'>{'npm i @stone-js/store'}</Code>
        <p>
          Then declare a store, in either paradigm. The name is how it is resolved:
          {' '}<code>store.tasks</code> in the container.
        </p>
        <CodeTabs file='app/Application.ts' decl={DECL} imp={IMP} />
        <p>
          <code>defineStore</code> only describes a store. It is the module that registers what it is
          handed, through <code>@Store({'{'} stores {'}'})</code> or <code>stone.store.stores</code>. A
          description given to neither is never created, and <code>store.tasks</code> then fails to
          resolve.
        </p>

        <H2>A feature's store, as a class</H2>
        <p>
          A data declaration is state with no behaviour. A feature usually wants more: the
          {' '}<code>competition</code> module has its client, its service and its store, and the
          store's actions call the client. Write it as a class extending <code>StateStore</code> and
          the container builds it, so its constructor is auto-wired like any other class:
        </p>
        <CodeTabs
          file='app/competition/CompetitionStore.ts'
          decl={`import { FeatureStore, StateStore } from '@stone-js/store'

interface CompetitionState {
  list: Competition[]
  selected?: Competition
}

@FeatureStore('competition')
export class CompetitionStore extends StateStore<CompetitionState> {
  private readonly client: CompetitionClient

  constructor ({ competitionClient }: { competitionClient: CompetitionClient }) {
    super({ list: [] })
    this.client = competitionClient
  }

  async load (): Promise<void> {
    this.setState({ list: await this.client.list() })
  }

  choose (id: string): void {
    this.setState((state) => ({ selected: state.list.find((c) => c.id === id) }))
  }
}`}
          imp={`import { defineConfig, defineStoneApp } from '@stone-js/core'
import { defineStore, StateStore, storeBlueprint } from '@stone-js/store'

interface CompetitionState {
  list: Competition[]
  selected?: Competition
}

export class CompetitionStore extends StateStore<CompetitionState> {
  private readonly client: CompetitionClient

  constructor ({ competitionClient }: { competitionClient: CompetitionClient }) {
    super({ list: [] })
    this.client = competitionClient
  }

  async load (): Promise<void> {
    this.setState({ list: await this.client.list() })
  }

  choose (id: string): void {
    this.setState((state) => ({ selected: state.list.find((c) => c.id === id) }))
  }
}

export const App = defineStoneApp({ name: 'app' }, [storeBlueprint])

export const AppConfig = defineConfig((blueprint) => {
  blueprint.set('stone.store.stores', [
    defineStore(CompetitionStore, { name: 'competition' })
  ])
})`}
        />
        <p>
          Everything a data store gets, a class store gets too: resolved under{' '}
          <code>store.competition</code>, hydrated from the snapshot before the first render, and
          given the same lifetime, described below. The decorator carries the module's blueprint with
          it, so declaring the class is the whole setup. Imperatively, <code>storeBlueprint</code>{' '}
          enables the module and <code>stone.store.stores</code> lists what it registers. Name the
          action methods anything but <code>select</code>, which a class extending{' '}
          <code>StateStore</code> already has.
        </p>
        <p>
          A third form is a factory, which receives the container before the store exists. It has no
          decorator, since a decorator needs a class, and it goes in the same <code>stone.store.stores</code>{' '}
          list as the others.
        </p>
        <Code file='app/AppConfig.ts'>{`import { defineConfig } from '@stone-js/core'
import { defineStore, StateStore } from '@stone-js/store'
import { CompetitionStore } from './competition/CompetitionStore'

export const AppConfig = defineConfig((blueprint) => {
  // One list: the class store above and the factory store side by side.
  blueprint.set('stone.store.stores', [
    defineStore(CompetitionStore, { name: 'competition' }),
    defineStore(
      (container) => StateStore.create({ scores: container.make('feed').initial() }),
      { name: 'live', isFactory: true }
    )
  ])
})`}</Code>
        <Callout kind='note' title='Actions live with the state they move'>
          The alternative is a service that reaches into a bag of state it does not own. A class store
          keeps the transition next to the data and gives it the dependencies it needs, which is what
          makes <code>store.load()</code> from a page both testable and honest: the store is the only
          writer of its own state.
        </Callout>

        <H2>Reading and writing</H2>
        <p>
          The store is a container binding like any other, so a page reaches it through
          {' '}<code>useContainer()</code> and a service receives it in its constructor. There is no
          provider to wrap your tree in, and no import that only works on one side of the boundary.
        </p>
        <Code file='app/components/TaskList.tsx' lang='tsx'>{READ.trim()}</Code>
        <Code file='app/TaskService.ts'>{WRITE.trim()}</Code>
        <p>
          With the default lifetime, described below, each of these resolves a store of its own: the
          one the service received and the one the component asks the container for are two stores,
          and what <code>addTask</code> writes is not what <code>TaskList</code> reads. A store that
          several parts of one event must share is declared with <code>perRequest: false</code>.
        </p>

        <H2>Why this belongs to the framework</H2>
        <Principle
          principle={
            <p>
              State that outlives one runtime has to cross the boundary between them, and whoever owns
              the boundary owns the crossing. A store bolted on from outside cannot see the channel,
              so the crossing becomes glue written by hand in every application.
            </p>
          }
          incarnation={
            <p>
              Server rendering already serialises a page's data into the HTML: keyed per request,
              escaped against injection, read before anything renders. A solved channel. This store
              does not invent one, it <em>uses</em> that one, which is exactly what a store outside
              the framework cannot do, because it cannot write into a snapshot it does not know exists.
            </p>
          }
        />

        <H3>Hydration happens at registration, before the first render</H3>
        <p>
          The store is filled from the snapshot when it is registered in the container, not in an
          effect after the tree has mounted. That ordering is the difference between a page that
          renders its real state immediately and one that renders empty, then flashes. The flash is
          not a styling problem; it is what hydrating too late looks like.
        </p>

        <H3>One declaration, isolated by default</H3>
        <p>
          A store that is a module-level singleton leaks state between requests during server
          rendering: one visitor's data reaching another's page. It is the single most common failure
          in universal state, and it is invisible until it is not.
        </p>
        <p>
          Here the store lives in the container, which the kernel builds for each event on the
          server. <code>perRequest</code> decides how long one instance lives inside it, and its name
          promises less than the first value delivers:
        </p>
        <ul>
          <li>
            <strong><code>perRequest: true</code>, the default.</strong> A new store at{' '}
            <strong>every resolution</strong>, built from the declared state, or from the snapshot's
            when there is one. Nothing one request holds can reach another, and nothing one
            resolution holds reaches the next: two <code>make('store.tasks')</code> in the same
            request are two stores, and a write to one is not seen by the other.
          </li>
          <li>
            <strong><code>perRequest: false</code>.</strong> One store in the container, shared by
            every resolution of the same event. On the server the container is rebuilt for each
            request, so the next request starts from the declared state again: shared within a
            request, never across requests. In the browser the container lives as long as the page,
            so one store serves every navigation.
          </li>
        </ul>
        <CodeTabs file='app/Application.ts' decl={SHARED_DECL} imp={SHARED_IMP} />
        <Code file='app/TaskService.ts'>{LIFETIME.trim()}</Code>

        <H3>Serialisation is stated, not guessed</H3>
        <p>
          A snapshot carries JSON. A store holding a <code>Map</code>, a <code>Date</code> or a class
          instance therefore either says how it serialises, or is told that it cannot, because the
          alternative is <code>[object Object]</code> appearing after hydration, in a place far from
          the declaration that caused it. <code>dehydrate</code> and <code>hydrate</code> are where
          that conversion lives when the state is not plain data.
        </p>

        <H3>Selector equality, documented rather than folklore</H3>
        <p>
          A selector that builds a fresh object on every call compares unequal to itself, and a
          component subscribed to it re-renders forever. <code>watch</code> compares before it
          notifies, so the core does not amplify the mistake, and the rule stays written down here
          rather than passed around: select values, or memoise what you build.
        </p>
        <Aphorism>State crosses the boundary once, and arrives before the first paint.</Aphorism>

        <H2>The API</H2>
        <PropsTable nameHeader='Member' rows={[
          { name: 'getState()', type: '() => State', desc: 'The current state, as a copy.' },
          { name: 'setState(patch)', type: '(patch | fn) => void', desc: 'Merge a patch, or map the current state.' },
          { name: 'replaceState(state)', type: '(state) => void', desc: 'Replace it wholesale.' },
          { name: 'select(selector)', type: '(fn) => Value', desc: 'Read a value out of the state.' },
          { name: 'watch(selector, fn)', type: '(fn, fn) => stop', desc: 'React to one value changing; compares before notifying.' },
          { name: 'subscribe(fn)', type: '(fn) => stop', desc: 'React to any change.' },
          { name: 'reset()', type: '() => void', desc: 'Back to the declared initial state.' },
          { name: 'dehydrate() / hydrate(v)', type: '() => JSON / (JSON) => void', desc: 'How the state crosses the boundary when it is not plain data.' }
        ]} />

        <Callout kind='note' title='No view library required'>
          The store is agnostic: it holds state and notifies listeners, and knows nothing about React.
          A React binding is a thin layer on top of <code>watch</code>; the same store serves a view
          layer that is not React at all, which is the point of keeping it here rather than inside one.
        </Callout>

        <SeeAlso links={[
          { title: 'Rendering: CSR, SSR, SSG', path: '/docs/frontend/rendering' },
          { title: 'Data fetching', path: '/docs/frontend/data' },
          { title: 'Service container', path: '/docs/foundations/container' }
        ]} />
        <Pager {...siblings(PATH)} />
      </>
    )
  }
}

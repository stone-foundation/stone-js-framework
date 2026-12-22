import { JSX } from 'react'
import { Code } from '../../components/Code'
import { siblings } from '../../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, H3, Callout, PropsTable, SeeAlso, Pager } from '../../components/content'

const PATH = '/docs/frontend/components'

/**
 * Frontend: components, links and hooks.
 */
@Page(PATH, { layout: 'docs' })
export class Components implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'Components & links',
      description: 'Plain React components, plus the framework primitives (StoneLink, StoneOutlet, StonePage) and the hooks that reach the app from a component.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Frontend' title='Components & links' />
        <Lead>
          Below pages and layouts, you write ordinary React components. The framework adds a few
          primitives for links and outlets, and a set of hooks so a component can reach the router,
          the container, config and the current data without prop drilling.
        </Lead>

        <H2>Framework components</H2>
        <PropsTable nameHeader='Component' rows={[
          { name: '<StoneLink name={} params={} />', type: 'link', desc: 'Client-side navigation in SPA/SSR, addressed by route name, a normal link where that is right.' },
          { name: '<StoneOutlet>', type: 'outlet', desc: 'Where a layout renders its page.' },
          { name: '<StonePage />', type: 'page mount', desc: 'Mounts a resolved page (advanced; used internally and for custom shells).' }
        ]} />
        <Code file='app/pages/TaskRow.tsx' lang='tsx'>{`import { StoneLink } from '@stone-js/use-react'

export function TaskRow ({ task }: { task: Task }) {
  return <StoneLink name='tasks.show' params={{ id: task.id }}>{task.title}</StoneLink>
}`}</Code>
        <p>
          <strong>Name the route, do not write the path.</strong> The router owns the shape of every
          path, so a link that names a route and hands over its parameters cannot go stale the day
          that path changes, and a name nobody declared says so in the console instead of rendering a
          broken address that looks fine. Everything <code>router.generate()</code> accepts is a
          prop: <code>params</code>, <code>query</code>, <code>hash</code>, <code>protocol</code> and{' '}
          <code>withDomain</code>.
        </p>
        <Code file='more of the same component' lang='tsx'>{`<StoneLink name='tasks.index' query={{ page: 2 }} hash='top'>Page 2</StoneLink>
<StoneLink href='https://stonejs.dev' external>The site</StoneLink>   // no route describes it
<StoneLink to={\`/tasks/\${task.id}\`}>Still works</StoneLink>          // the older way`}</Code>
        <Callout kind='note' title='The same link on mobile'>
          An anchor is a browser element and a route name is not, so the resolution lives in{' '}
          <code>@stone-js/use-react-core</code> as <code>useLink</code> and only the rendering lives
          here. A React Native component calls the same hook and gets the address, whether the link
          is current, and a <code>navigate()</code> that goes through the router:
          <code> const {'{'} href, isCurrent, navigate {'}'} = useLink({'{'} name: 'tasks.show', params: {'{'} id {'}'} {'}'})</code>.
        </Callout>

        <H3>Testing a component that holds a link</H3>
        <p>
          <code>StoneLink</code> goes through <code>useLink</code>, which calls <code>useRouter()</code>
          (the router is <code>container.make('router')</code>) and <code>useRoute()</code>, and reads{' '}
          <code>route.getOption('name')</code> to know whether the link is the current one. A real
          container and a real route give it all of that, so the simplest test lets the application
          build them: boot it with <code>createTestApp</code> and read the page it renders.
        </p>
        <Code file='tests/TaskRow.spec.tsx' lang='tsx'>{`import { createTestApp } from '@stone-js/testing'
import { makeIncomingBrowserEvent } from '@stone-js/testing/browser'

it('links a task to its page, by route name', async () => {
  const app = await createTestApp()   // the real container, the real router, the real route

  const response = await app.send(makeIncomingBrowserEvent({ url: '/tasks/42' }))

  expect(response.html()).toContain('<a href="/tasks/42" class="selected" aria-current="page">Write docs</a>')
})`}</Code>
        <p>
          A test that builds its own Stone context has to provide what the link asks for: a container
          that answers <code>router</code>, and a current route that has <code>getOption</code>. A real{' '}
          <code>Container</code> from <code>@stone-js/service-container</code> already answers{' '}
          <code>has</code> and <code>make</code> the way the hook asks, so only the router is left to
          bind. Without it the render throws a <code>ContainerError</code> naming <code>'router'</code>;
          with a current route that has no <code>getOption</code> it throws{' '}
          <code>route?.getOption is not a function</code>. With no current route at all the link still
          renders, it is just never the current one.
        </p>
        <Code file='tests/TaskRow.context.spec.tsx' lang='tsx'>{`import { renderToString } from 'react-dom/server'
import { Container } from '@stone-js/service-container'
import { StoneContext } from '@stone-js/use-react'
import { makeIncomingBrowserEvent } from '@stone-js/testing/browser'
import { TaskRow } from '../app/pages/TaskRow'

const router = {
  generate: ({ params }: { params: { id: number } }) => \`/tasks/\${params.id}\`,
  getCurrentRoute: () => ({ params: { id: '42' }, getOption: (key: string) => (key === 'name' ? 'tasks.show' : undefined) }),
  on: () => {},
  off: () => {}
}

it('renders the link of a task', () => {
  const container = Container.create().instance('router', router)

  const html = renderToString(
    <StoneContext.Provider value={{ container, data: undefined, event: makeIncomingBrowserEvent({ url: '/tasks/42' }) }}>
      <TaskRow task={{ id: 42, title: 'Write docs' }} />
    </StoneContext.Provider>
  )

  expect(html).toBe('<a href="/tasks/42" class="selected" aria-current="page">Write docs</a>')
})`}</Code>

        <H2>Hooks</H2>
        <p>
          Hooks are how a component reaches the application. They work the same on the server render
          and in the browser.
        </p>
        <PropsTable nameHeader='Hook' rows={[
          { name: 'useData<T>()', type: '() => T', desc: 'The current page data (from the page handle).' },
          { name: 'useRoute()', type: '() => Route', desc: 'The active route: name, params, path.' },
          { name: 'useRouter()', type: '() => Router', desc: 'The router: generate URLs, navigate.' },
          { name: 'useHead(head)', type: '(head) => void', desc: 'Set document head from within a component.' },
          { name: 'useConfig()', type: '() => Config', desc: 'The read-only Blueprint config.' },
          { name: 'useService(alias)', type: '(alias) => T', desc: 'Resolve a service from the container.' },
          { name: 'useContainer()', type: '() => Container', desc: 'The container itself (advanced).' },
          { name: 'useEventEmitter()', type: '() => Emitter', desc: 'Emit and listen to domain events.' },
          { name: 'useEvent()', type: '() => IncomingEvent', desc: 'The current incoming event (the intention being rendered).' },
          { name: 'useRawEvent()', type: '() => raw', desc: 'The platform’s raw cause (escape hatch; rarely needed).' },
          { name: 'useBlueprint()', type: '() => Blueprint', desc: 'The frozen manifest, for advanced introspection.' },
          { name: 'useRuntime()', type: '() => Runtime', desc: 'The React runtime (SSR/CSR state).' },
          { name: 'useStone()', type: '() => context', desc: 'The full Stone context, when you need several of the above at once.' }
        ]} />
        <Code file='app/pages/TaskCount.tsx' lang='tsx'>{`import { useData, useRouter } from '@stone-js/use-react'

export function TaskCount () {
  const tasks = useData<Task[]>() ?? []
  const router = useRouter()
  return <a href={router.generate({ name: 'tasks.list' })}>{tasks.length} tasks</a>
}`}</Code>

        <H3>Everything else is React</H3>
        <p>
          Beyond these, there is nothing special: your components are plain React, free to use hooks,
          context and libraries as usual. The framework primitives exist only where the app boundary
          needs to show through.
        </p>

        <Callout kind='note' title='Prefer StoneLink for internal links'>
          Use <code>StoneLink</code> for in-app navigation so it stays client-side where possible and
          falls back correctly elsewhere. Reserve plain <code>&lt;a&gt;</code> for external links.
        </Callout>

        <SeeAlso links={[
          { title: 'Navigation', path: '/docs/frontend/navigation' },
          { title: 'Data fetching', path: '/docs/frontend/data' },
          { title: 'Named routes & URL generation', path: '/docs/routing/names' }
        ]} />
        <Pager {...siblings(PATH)} />
      </>
    )
  }
}

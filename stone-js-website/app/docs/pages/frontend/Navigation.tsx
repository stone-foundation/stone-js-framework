import { JSX } from 'react'
import { Code, CodeTabs } from '../../components/Code'
import { siblings } from '../../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, H3, Callout, SeeAlso, Pager } from '../../components/content'

const PATH = '/docs/frontend/navigation'

const NAVIGATOR_DECL = `
import { Configuration, IBlueprint } from '@stone-js/core'

@Configuration()
export class AppConfiguration {
  configure (blueprint: IBlueprint): void {
    blueprint.set('stone.router.navigator', ({ path, replace, options }) => {
      // Perform the platform's effect. The path is already resolved.
    })
  }
}
`

const NAVIGATOR_IMP = `
import { defineConfig } from '@stone-js/core'

export const AppConfig = defineConfig((blueprint) => {
  blueprint.set('stone.router.navigator', ({ path, replace, options }) => {
    // Perform the platform's effect. The path is already resolved.
  })
})
`

const MOTION_DECL = `
import { Configuration, IBlueprint } from '@stone-js/core'

@Configuration()
export class AppConfiguration {
  configure (blueprint: IBlueprint): void {
    blueprint.set('stone.useReact.scrollRestoration', false)
    blueprint.set('stone.useReact.viewTransitions', false)
  }
}
`

const MOTION_IMP = `
import { defineConfig } from '@stone-js/core'

export const AppConfig = defineConfig((blueprint) => {
  blueprint.set('stone.useReact.scrollRestoration', false)
  blueprint.set('stone.useReact.viewTransitions', false)
})
`

/**
 * Frontend: navigation.
 */
@Page(PATH, { layout: 'docs' })
export class Navigation implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'Navigation',
      description: 'Move between pages with StoneLink or programmatically through the router, using the same routes the server render uses.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Frontend' title='Navigation' />
        <Lead>
          Navigation runs on the same universal router as everything else. In the browser it moves
          between pages without a full reload; on the server it produces the first render. You write
          links and calls once, and they behave correctly in every rendering mode.
        </Lead>

        <H2>Declarative: StoneLink</H2>
        <p>
          <code>StoneLink</code> is the link. In SPA and SSR it navigates client-side; where a real
          navigation is needed, it falls back to one. Give it a path or a generated URL.
        </p>
        <Code file='app/pages/Nav.tsx' lang='tsx'>{`import { StoneLink, useRouter, useRoute } from '@stone-js/use-react'

export function Nav () {
  const router = useRouter()
  const route = useRoute()
  return (
    <nav>
      <StoneLink to='/tasks' className={route?.getOption('name') === 'tasks.list' ? 'active' : ''}>Tasks</StoneLink>
      <StoneLink to={router.generate({ name: 'tasks.show', params: { id: 1 } })}>First</StoneLink>
    </nav>
  )
}`}</Code>

        <H2>Programmatic navigation</H2>
        <p>
          When navigation follows an action, ask the router to navigate. Generate the target by name
          so the path stays in one place.
        </p>
        <Code file='app/pages/NewTask.tsx' lang='tsx'>{`const router = useRouter()

async function onSubmit (values: NewTask) {
  const task = await api.create(values)
  router.navigate(router.generate({ name: 'tasks.show', params: { id: task.id } }))
}`}</Code>

        <H3>Knowing where you are</H3>
        <p>
          <code>useRoute()</code> gives the active route, which is how you highlight the current link,
          read a param, or branch on the page. It updates as navigation happens.
        </p>

        <H3>Where the navigation actually happens</H3>
        <p>
          Resolving a destination is the same everywhere: a route name plus params becomes a path.
          Performing it is not. The browser pushes a History entry and announces it, so the adapter
          hears the change and the kernel resolves the new page. A native application drives a
          navigation stack instead, and has no History API at all.
        </p>
        <p>
          So only that last step is pluggable, under <code>stone.router.navigator</code>. You will
          not set it in a web application, where the browser navigator is already the default. A
          platform integration sets it once, and every <code>navigate()</code> call in your pages
          keeps working untouched: that is what lets the same pages run on another platform.
        </p>
        <CodeTabs file='app/config.ts' decl={NAVIGATOR_DECL} imp={NAVIGATOR_IMP} />

        <H2>Scroll restoration</H2>
        <p>
          Client navigation restores scroll position the way users expect: to the top on a new page
          (or to the <code>#hash</code> target), back to where they were on back/forward. It is on by
          default: the first render installs it, so there is nothing to enable and nothing to wire
          per link.
        </p>

        <H2>View transitions</H2>
        <p>
          Route changes animate with the View Transitions API, a cross-fade, a shared element,
          without hand-rolling animation state. They are on by default too: a client navigation is
          wrapped in a transition where the browser supports it, and the first paint and hydration
          never are. Where the API is absent, the page simply changes.
        </p>
        <p>
          Both are settings of the React integration, and either can be turned off:
        </p>
        <CodeTabs file='app/config.ts' decl={MOTION_DECL} imp={MOTION_IMP} />
        <p>
          A custom client entry can call the same building blocks the framework does:
          {' '}<code>setupScrollRestoration(options?)</code> and{' '}
          <code>renderWithTransition(root, app, options?)</code>, both exported by{' '}
          <code>@stone-js/use-react</code>.
        </p>

        <Callout kind='note' title='SPA feel, server-rendered first paint'>
          Scroll restoration and transitions give the smooth feel of an SPA, while the first paint
          still comes fully rendered from the server (or a static file). You give up neither.
        </Callout>

        <SeeAlso links={[
          { title: 'Components & links', path: '/docs/frontend/components' },
          { title: 'Named routes & URL generation', path: '/docs/routing/names' },
          { title: 'Rendering: CSR, SSR, SSG', path: '/docs/frontend/rendering' }
        ]} />
        <Pager {...siblings(PATH)} />
      </>
    )
  }
}

import { JSX } from 'react'
import { Code, CodeTabs } from '../../components/Code'
import { siblings } from '../../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent, StoneLink } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, Callout, Principle, SeeAlso, Pager } from '../../components/content'

const PATH = '/docs/routing/binding'

const DECL = `
import { Get, EventHandler } from '@stone-js/router'
import { IncomingHttpEvent } from '@stone-js/http-core'

@EventHandler('/tasks')
export class TaskController {
  // Resolve the :id param into a Task before the handler runs.
  @Get('/:id', {
    bindings: { id: (key, value, container) => container.resolve('tasks').find(value) }
  })
  show (event: IncomingHttpEvent) {
    return event.getParam<Task>('id')   // already the resolved Task, not the raw id
  }
}
`

const IMP = `
import { defineRoutes } from '@stone-js/router'
import { IncomingHttpEvent } from '@stone-js/http-core'

export const routes = defineRoutes([
  [(event: IncomingHttpEvent) => event.getParam<Task>('id'), {   // already the resolved Task, not the raw id
    path: '/tasks/:id',
    method: 'GET',
    bindings: { id: (key, value, container) => container.resolve('tasks').find(value) }
  }]
])
`

const RESOLVER = `// app/bindings.ts
// A resolver receives the parameter's name, its raw value, and the container.
export const bindTask = (key, value, container) => container.resolve('tasks').find(value)

// A task that does not exist: find() answers undefined, and a required parameter answers 404.
// Then, in the route options:  bindings: { id: bindTask }`

const MODEL = `// app/Task.ts
// A class that always resolves the same way carries its own resolver.
export class Task {
  static resolveRouteBinding (key, value, container) {
    return container.resolve('tasks').find(value)   // no 'this' in here: it is called without the class
  }
}

// Then, in the route options:  bindings: { id: Task }`

/**
 * Routing: model binding.
 */
@Page(PATH, { layout: 'docs' })
export class Binding implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'Model binding',
      description: 'Turn a path parameter into a resolved model before the handler runs, so handlers receive entities, not raw ids.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Routing' title='Model binding' />
        <Lead>
          A route parameter is usually an id, and the handler's first act is to look up the thing that
          id points to. Binding moves that lookup to the route, so the handler receives the resolved
          model directly and stays about behaviour, not plumbing.
        </Lead>

        <H2>Resolve at the boundary</H2>
        <Principle
          principle={
            <p>
              Every handler repeating "take the id, fetch the entity, handle the not-found case" is
              boilerplate at the boundary. Lift it to the route definition once, and each handler
              starts from a real object.
            </p>
          }
          incarnation={
            <p>
              The <code>bindings</code> option maps a parameter to a resolver: a function that
              receives the parameter's name, its raw value and the container, and returns the model.
              The resolved value replaces the raw parameter on the route, just before the handler
              runs, so <code>event.getParam('id')</code> answers the model there.
            </p>
          }
        />
        <CodeTabs file='app/Tasks.ts' decl={DECL} imp={IMP} />

        <H2>Reusable binding resolvers</H2>
        <p>
          A resolver is just a function, so factor common ones out and share them across routes. A
          binding can also be a model class that carries its own <code>resolveRouteBinding</code>{' '}
          static method, when a type always resolves the same way.
        </p>
        <Code file='app/bindings.ts'>{RESOLVER}</Code>
        <Code file='app/Task.ts'>{MODEL}</Code>

        <H2>What a resolver can answer</H2>
        <ul>
          <li><strong>The model</strong>: the handler receives it. A resolver can be asynchronous.</li>
          <li><strong><code>undefined</code> or <code>null</code></strong>: there is no such model. For a required parameter, the router answers 404 and the handler is not called: return nothing for a missing entity rather than throwing. An optional parameter (<code>:id?</code>) is not an error: the handler is called with <code>undefined</code> (or the parameter's default), even when the URL carried a value that matched no model, so it decides what a missing model means.</li>
          <li><strong>A thrown error</strong>: it ends the request with its own status. An HTTP error such as <code>NotFoundError</code> or <code>ForbiddenError</code> from <code>@stone-js/http-core</code> keeps its 404 or 403. A plain <code>RuntimeError</code> is a 500, not a 404.</li>
          <li><strong>An optional parameter the URL did not carry</strong>: the resolver is still called, with <code>undefined</code> as the value.</li>
        </ul>

        <Callout kind='important' title='Binding runs after the route middleware'>
          The route is resolved first, its middleware run with the raw parameter (a route middleware
          reads <code>'42'</code>, not the task), and the model is resolved last, once, just before the
          handler. A guard can therefore refuse a caller before any lookup is made, and the resolver
          never runs for a request a middleware refuses. A layer that runs before the router reads the
          raw value with <code>router.findParam(event, 'id')</code>, which looks nothing up: see{' '}
          <StoneLink to='/docs/routing/middleware'>Route middleware</StoneLink>.
        </Callout>

        <SeeAlso links={[
          { title: 'Parameters & constraints', path: '/docs/routing/parameters' },
          { title: 'Route middleware', path: '/docs/routing/middleware' },
          { title: 'Service container & DI', path: '/docs/foundations/container' }
        ]} />
        <Pager {...siblings(PATH)} />
      </>
    )
  }
}

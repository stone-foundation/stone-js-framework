import { JSX } from 'react'
import { CodeTabs } from '../../components/Code'
import { siblings } from '../../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent, StoneLink } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, H3, Callout, PropsTable, SeeAlso, Pager } from '../../components/content'

const PATH = '/docs/routing/parameters'

const DECL = `
import { Get, EventHandler } from '@stone-js/router'
import { IncomingHttpEvent } from '@stone-js/http-core'

@EventHandler('/tasks')
export class TaskController {
  // Required param, constrained to digits.
  @Get('/:id', { rules: { id: /\\d+/ } })
  show (event: IncomingHttpEvent) {
    return { id: event.getParam<string>('id') }
  }

  // Optional param with a default.
  @Get('/page/:n?', { defaults: { n: '1' } })
  page (event: IncomingHttpEvent) {
    return { page: Number(event.getParam<string>('n')) }
  }

  // Catch-all: matches the rest of the path.
  @Get('/files/:path*')
  file (event: IncomingHttpEvent) {
    return { path: event.getParam<string>('path') }
  }
}
`

const IMP = `
import { defineRoutes } from '@stone-js/router'
import { IncomingHttpEvent } from '@stone-js/http-core'

export const routes = defineRoutes([
  // Required param, constrained to digits.
  [(event: IncomingHttpEvent) => ({ id: event.getParam<string>('id') }),
    { path: '/tasks/:id', method: 'GET', rules: { id: /\\d+/ } }],
  // Optional param with a default.
  [(event: IncomingHttpEvent) => ({ page: Number(event.getParam<string>('n')) }),
    { path: '/tasks/page/:n?', method: 'GET', defaults: { n: '1' } }],
  // Catch-all: matches the rest of the path.
  [(event: IncomingHttpEvent) => ({ path: event.getParam<string>('path') }),
    { path: '/tasks/files/:path*', method: 'GET' }]
])
`

const RULES_DECL = `
import { Get, EventHandler } from '@stone-js/router'

@EventHandler('/tasks')
export class TaskController {
  @Get('/:id', { rules: { id: /\\d+/ } })          // digits only
  show (event) { return { id: event.getParam('id') } }

  @Get('/:slug', { rules: { slug: '[a-z-]+' } })  // a string pattern works too
  bySlug (event) { return { slug: event.getParam('slug') } }
}
`

const RULES_IMP = `
import { defineRoutes } from '@stone-js/router'

export const routes = defineRoutes([
  [(event) => ({ id: event.getParam('id') }),
    { path: '/tasks/:id', method: 'GET', rules: { id: /\\d+/ } }],          // digits only
  [(event) => ({ slug: event.getParam('slug') }),
    { path: '/tasks/:slug', method: 'GET', rules: { slug: '[a-z-]+' } }]   // a string pattern works too
])
`

/**
 * Routing: parameters & constraints.
 */
@Page(PATH, { layout: 'docs' })
export class Parameters implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'Parameters & constraints',
      description: 'Capture path segments as parameters, make them optional or catch-all, and constrain them with rules.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Routing' title='Parameters & constraints' />
        <Lead>
          A path can capture parts of the URL as named parameters. You read them off the event, and
          you can make them optional, greedy, or subject to a pattern, so a route only matches when
          the shape is right.
        </Lead>

        <H2>Declaring and reading parameters</H2>
        <p>
          Prefix a segment with <code>:</code> to capture it. Inside the handler, read it with
          <code> event.getParam(name)</code>: the string the URL carried, or the declared default.
        </p>
        <CodeTabs file='app/Tasks.ts' decl={DECL} imp={IMP} />

        <H3>Parameter syntax</H3>
        <PropsTable nameHeader='Pattern' rows={[
          { name: ':id', type: 'required', desc: 'Captures exactly one segment; the route fails to match if it is absent.' },
          { name: ':id?', type: 'optional', desc: 'Matches with or without the segment; pair with defaults for a fallback value. Without a default, an absent segment reads as undefined.' },
          { name: ':path*', type: 'catch-all (zero or more)', desc: 'Captures the rest of the path, slashes included (a/b/c.txt). With nothing after the prefix, the parameter is undefined.' },
          { name: ':path+', type: 'catch-all (one or more)', desc: 'Like *, but requires at least one segment: with none, the route does not match.' }
        ]} />

        <H3>getParam or get</H3>
        <p>
          <code>event.get(name)</code> finds a field named <code>name</code> wherever the request
          carries one: the route parameters first, then the body, then the query, then the metadata.
          For a parameter the route captured, both answer the same. They differ when it did not.
        </p>
        <Callout kind='important' title='get() keeps looking, getParam() does not'>
          For <code>/opt/:opt?</code> and the request <code>/opt?opt=x</code>, the URL carried no
          parameter. <code>event.getParam('opt')</code> is <code>undefined</code>, while
          {' '}<code>event.get('opt')</code> is <code>'x'</code>, the value of the query string, which
          the caller chose. Read a route parameter with <code>getParam</code>, and keep
          {' '}<code>get</code> for the values that may come from anywhere.
        </Callout>

        <H3>Where a parameter can be read</H3>
        <p>
          The router gives the route its parameters as soon as the route is resolved, before the
          route middleware run. What you read depends on where you read it:
        </p>
        <PropsTable nameHeader='Where' rows={[
          { name: 'In a handler', type: "event.getParam('id')", desc: 'The model, when the route binds the parameter (Model binding), the string otherwise.' },
          { name: 'In a route middleware', type: "event.getParam('id')", desc: 'The string the URL carried, even when the route binds the parameter: the model is resolved after the route middleware.' },
          { name: 'Before the router', type: "await router.findParam(event, 'id')", desc: 'A kernel middleware has no route yet, so event.getParam is undefined there. findParam answers the same string, from any layer.' }
        ]} />
        <p>
          The <StoneLink to='/docs/routing/middleware'>Route middleware</StoneLink> page shows each
          of the three.
        </p>

        <H2>Constraints with rules</H2>
        <p>
          The <code>rules</code> option maps a parameter to a pattern. The route matches only when the
          parameter satisfies it, so <code>/tasks/42</code> reaches the first handler below while
          <code> /tasks/abc</code> does not, and falls through to the next route that matches it.
          When none does, the router answers 404.
        </p>
        <CodeTabs file='app/Tasks.ts' decl={RULES_DECL} imp={RULES_IMP} />

        <Callout kind='note' title='Parameters are strings'>
          Captured parameters arrive as strings, and so do declared defaults. Convert at the edge of
          your handler (<code>Number(event.getParam('n'))</code>), or let model binding turn an id
          into a real entity, which is the next page.
        </Callout>

        <SeeAlso links={[
          { title: 'Model binding', path: '/docs/routing/binding' },
          { title: 'Route middleware', path: '/docs/routing/middleware' },
          { title: 'Query & body', path: '/docs/routing/query-body' },
          { title: 'Matching & precedence', path: '/docs/routing/matching' }
        ]} />
        <Pager {...siblings(PATH)} />
      </>
    )
  }
}

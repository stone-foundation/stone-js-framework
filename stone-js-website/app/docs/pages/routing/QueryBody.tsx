import { JSX } from 'react'
import { Code, CodeTabs } from '../../components/Code'
import { siblings } from '../../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, Callout, PropsTable, SeeAlso, Pager } from '../../components/content'

const PATH = '/docs/routing/query-body'

const FIELDS_DECL = `
import { EventHandler, Get, Post } from '@stone-js/router'
import { IncomingHttpEvent } from '@stone-js/http-core'

@EventHandler('/tasks')
export class TaskController {
  @Get('/')
  list (event: IncomingHttpEvent) {
    const status = event.get<string>('status', 'all')   // ?status=done
    const limit  = Number(event.get<string>('limit', '20'))
    return { status, limit }
  }

  @Post('/')
  create (event: IncomingHttpEvent) {
    const title = event.get<string>('title')            // a field of the body
    return { title }
  }
}
`

const FIELDS_IMP = `
import { defineRoutes } from '@stone-js/router'
import { IncomingHttpEvent } from '@stone-js/http-core'

export const routes = defineRoutes([
  [(event: IncomingHttpEvent) => ({
    status: event.get<string>('status', 'all'),   // ?status=done
    limit: Number(event.get<string>('limit', '20'))
  }), { path: '/tasks', method: 'GET' }],
  [(event: IncomingHttpEvent) => ({
    title: event.get<string>('title')             // a field of the body
  }), { path: '/tasks', method: 'POST' }]
])
`

const QUERY = `import { IncomingHttpEvent } from '@stone-js/http-core'

// What a test builds: a URL, and nothing else about the query.
const event = IncomingHttpEvent.create({
  ip: '127.0.0.1',
  url: new URL('http://localhost/tasks?status=done&tag=a&tag=b'),
  source: { rawEvent: {}, rawContext: {}, platform: 'test' }
})

event.query.get('status')       // 'done'
event.query.getAll('tag')       // ['a', 'b']
event.get('status')             // 'done'
event.getParam('status')        // undefined: a query value is not a route parameter
event.params                    // undefined: no route is resolved for this event
event.getBody()                 // {}: this event was built without a body`

/**
 * Routing: query & body.
 */
@Page(PATH, { layout: 'docs' })
export class QueryBody implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'Query & body',
      description: 'Read query strings and request bodies the same way you read path parameters: one field lookup, plus an accessor for each source.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Routing' title='Query & body' />
        <Lead>
          Path parameters, query strings and request bodies all arrive as values on the event. One
          lookup finds a field in any of them, so your handler never branches on where a value came
          from, only on what it means, and each source has its own accessor for when it does matter.
        </Lead>

        <H2>One lookup for a field</H2>
        <p>
          <code>event.get(key, default?)</code> looks for a field named <code>key</code> and answers
          the first one it finds, in this order: the route parameters, the body, the query string,
          the metadata. The typed overload <code>event.get&lt;T&gt;(key, default)</code> documents
          the shape you expect.
        </p>
        <CodeTabs file='app/Tasks.ts' decl={FIELDS_DECL} imp={FIELDS_IMP} />
        <p>
          <code>get</code> never reads the headers or the cookies. A caller controls those too, and a
          query string such as <code>?authorization=...</code> must not be able to stand in for a
          header. Read them with <code>event.getHeader(name)</code> and <code>event.getCookie(name)</code>.
        </p>

        <H2>Reading specific sources</H2>
        <PropsTable nameHeader='Accessor' rows={[
          { name: 'event.get(k, d?)', type: '(key, default?)', desc: 'A field named k: route parameters, then body, then query, then metadata. The first one found wins.' },
          { name: 'event.getParam(name, d?)', type: '(name, default?)', desc: 'A route parameter only. undefined until a route is resolved, so in a kernel middleware read it with router.findParam.' },
          { name: 'event.query', type: 'URLSearchParams', desc: 'The parsed query string: event.query.get(name), getAll(name), has(name).' },
          { name: 'event.getBody(d?)', type: '(default?) => unknown', desc: 'The parsed request body (JSON, form, ...), the whole payload. event.body is the same value. An event built without a body has an empty one, {}.' },
          { name: 'event.params', type: 'Record<string, unknown> | undefined', desc: 'The captured path parameters. undefined until a route is resolved.' }
        ]} />
        <p>
          To test that a field is present, compare the answer with <code>undefined</code>
          (<code>event.get('title') !== undefined</code>), or ask the source:
          {' '}<code>event.query.has('status')</code>. Read a whole payload with
          {' '}<code>event.getBody()</code>, not with <code>event.get('body')</code>, which looks for a
          field named <code>body</code>.
        </p>

        <H2>Where the query comes from</H2>
        <p>
          The query of an event is the one of its URL. A served request carries the query string its
          platform delivered, and the event reads it. An event built from a URL alone, which is what a
          test builds, reads it from the URL, so <code>event.query</code>, <code>event.get('status')</code>
          {' '}and the <code>path</code> of the event agree.
        </p>
        <Code file='app/query.ts'>{QUERY}</Code>
        <p>
          When an adapter hands over a <code>queryString</code> of its own, it wins, even an empty
          one, and a leading <code>?</code> is accepted. The <code>queryString</code> property keeps
          what it was given, <code>undefined</code> included. In a test,
          {' '}<code>makeIncomingHttpEvent({'{'} url: '/tasks?status=done' {'}'})</code> from
          {' '}<code>@stone-js/testing/http</code> builds the event for you.
        </p>

        <Callout kind='important' title='Validate before you trust'>
          Query and body values are user input. Do not trust their shape: put a
          <code> validate(...)</code> middleware on the route, so the handler only runs on well-formed
          data. See the Validation extension.
        </Callout>

        <Callout kind='future' title='Uploads and files'>
          File uploads arrive on the event too, exposed by the HTTP layer. The dedicated Essentials
          page on the incoming event covers bodies, files and headers in full; routing just hands you
          the event.
        </Callout>

        <SeeAlso links={[
          { title: 'Parameters & constraints', path: '/docs/routing/parameters' },
          { title: 'Incoming event', path: '/docs/essentials/incoming-event' },
          { title: 'Validation', path: '/docs/extensions/validation' }
        ]} />
        <Pager {...siblings(PATH)} />
      </>
    )
  }
}

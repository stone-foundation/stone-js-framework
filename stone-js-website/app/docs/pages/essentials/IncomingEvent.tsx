import { JSX } from 'react'
import { Code, CodeTabs } from '../../components/Code'
import { siblings } from '../../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, H3, Callout, Principle, PropsTable, SeeAlso, Pager } from '../../components/content'

const PATH = '/docs/essentials/incoming-event'

const FIELD = `create (event: IncomingHttpEvent) {
  const title = event.get<string>('title')          // body or query or param
  const notify = event.get<boolean>('notify', false)
  if (title === undefined) throw new BadRequestError('title is required')
  return { title, notify }
}`

const NESTED = `// A body of { user: { name: 'Ada' }, payload: { items: [{ id: 7 }] } }
event.get('user.name', 'Guest')                   // 'Ada': a nested body value, with a fallback
event.get<boolean>('permissions.admin', false)    // false: the branch is missing, the default answers
event.get('payload.items.0.id')                   // 7: arrays index by number`

const FILES_ENABLE_DECL = `
import { StoneApp } from '@stone-js/core'
import { Routing } from '@stone-js/router'
import { NodeHttp, MetaFilesEventMiddleware } from '@stone-js/node-http-adapter'

@NodeHttp({ default: true, middleware: [MetaFilesEventMiddleware] })   // parse multipart bodies
@Routing()
@StoneApp({ name: 'tasks' })
export class Application {}
`

const FILES_ENABLE_IMP = `
import { defineAdapterMiddleware, defineStoneApp } from '@stone-js/core'
import { routerBlueprint } from '@stone-js/router'
import { nodeHttpAdapterBlueprint, FilesEventMiddleware, NODE_HTTP_PLATFORM } from '@stone-js/node-http-adapter'

export const App = defineStoneApp({ name: 'tasks' }, [routerBlueprint, nodeHttpAdapterBlueprint])

// Parse multipart bodies. One export per module, next to the manifest.
export const parseUploads = defineAdapterMiddleware(FilesEventMiddleware, { isClass: true, platform: NODE_HTTP_PLATFORM })
`

const FILES_DECL = `
import { IncomingHttpEvent } from '@stone-js/http-core'
import { EventHandler, Post } from '@stone-js/router'

@EventHandler('/uploads')
export class Uploads {
  @Post('/import')
  import (event: IncomingHttpEvent) {
    const [file] = event.getFile('csv') ?? []        // the files of one field: UploadedFile[]
    const { photos = [] } = event.filterFiles(['photos'])  // several fields at once: { photos: UploadedFile[] }
    return { csv: file?.getClientOriginalName(), photos: photos.length }
  }
}
`

const FILES_IMP = `
import { IncomingHttpEvent } from '@stone-js/http-core'
import { defineRoutes } from '@stone-js/router'

const importFiles = (event: IncomingHttpEvent) => {
  const [file] = event.getFile('csv') ?? []        // the files of one field: UploadedFile[]
  const { photos = [] } = event.filterFiles(['photos'])  // several fields at once: { photos: UploadedFile[] }
  return { csv: file?.getClientOriginalName(), photos: photos.length }
}

export const routes = defineRoutes([[importFiles, { path: '/uploads/import', method: 'POST' }]])
`

/**
 * Essentials: the incoming event.
 */
@Page(PATH, { layout: 'docs' })
export class IncomingEvent implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'Incoming event',
      description: 'The normalised intention your handler reads. One lookup for a field, an accessor for each source, plus typed getters for the details of an HTTP request.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Essentials' title='Incoming event' />
        <Lead>
          The <code>IncomingEvent</code> is the intention, the clean, normalised form of whatever
          cause arrived. Your handler reads everything it needs from it, and never touches a raw
          platform request. That is what keeps a handler portable across every context.
        </Lead>

        <H2>One lookup for a field</H2>
        <Principle
          principle={
            <p>
              A handler that reaches into a platform request object is welded to that platform. A
              handler that reads named values from an intention is not. The event is that intention:
              a uniform surface over params, query and body.
            </p>
          }
          incarnation={
            <p>
              <code>event.get(key, default?)</code> looks for a <strong>field named</strong>
              {' '}<code>key</code>. On an HTTP event it searches the route parameters, then the body,
              then the query, then the metadata, and answers the first it finds. A browser event
              searches its parameters, query, cookies and metadata, and a message or a command event
              reads a path inside its metadata. The typed overload
              {' '}<code>event.get&lt;T&gt;(key, default)</code> states the shape you expect.
            </p>
          }
        />
        <Code file='app/Tasks.ts'>{FIELD}</Code>
        <p>
          To test that a field is there, compare the answer with <code>undefined</code>. There is no
          {' '}<code>has()</code> on the event: a header or a cookie has its own
          ({' '}<code>hasHeader</code>, <code>hasCookie</code>), and the query is a
          {' '}<code>URLSearchParams</code>, so <code>event.query.has('status')</code> asks it directly.
        </p>

        <H3>Nested keys</H3>
        <p>
          <code>get</code> reads dotted paths, so you reach into a nested body without unpacking it
          first. A default guards a missing branch, so deep access never throws on absence.
        </p>
        <Code file='app/Tasks.ts'>{NESTED}</Code>

        <H3>What to read, and where</H3>
        <p>
          <code>get</code> is a lookup by name, so it is the wrong tool whenever you know where the
          value lives. Each thing the event carries has an accessor of its own:
        </p>
        <PropsTable nameHeader='You want' rows={[
          { name: 'The payload', type: 'event.getBody()', desc: 'The whole parsed body. Not event.get(\'body\'), which looks for a field named body.' },
          { name: 'A route parameter', type: "event.getParam('id')", desc: 'Only the route parameters, so a value from the body or the query cannot stand in for it, as it can with get(). undefined until a route is resolved.' },
          { name: 'A query value', type: "event.query.get('status')", desc: 'The parsed query string, a URLSearchParams.' },
          { name: 'The principal', type: 'event.getUser()', desc: 'The authenticated user, once the auth module has authenticated the request. undefined when nobody is.' },
          { name: 'The raw event of the platform', type: 'event.metadata', desc: 'What the adapter kept of the raw cause. On a message adapter such as the generic Lambda adapter, it is the raw event itself. On an HTTP adapter it holds the raw body, and what middleware attach with setMetadataValue (auth, i18n).' },
          { name: 'A field, wherever it came from', type: "event.get('title')", desc: 'The lookup above: parameters, body, query, metadata. An HTTP event never reads headers or cookies here: use getHeader and getCookie.' }
        ]} />
        <p>
          <code>event.get('metadata')</code> is not <code>event.metadata</code>. It reads a path
          {' '}<em>inside</em> the metadata, so it looks for a field named <code>metadata</code> there,
          and finds none on an adapter that keeps the raw event as is.
        </p>

        <H2>HTTP details</H2>
        <p>
          When you are on an HTTP context, the event exposes typed getters for the request's details.
          Reach for these when you genuinely need transport specifics; read domain values with the
          accessors above.
        </p>
        <PropsTable nameHeader='Member' rows={[
          { name: 'event.body', type: 'unknown', desc: 'The parsed request body.' },
          { name: 'event.params', type: 'Record<string, unknown> | undefined', desc: 'Captured path parameters. undefined until a route is resolved.' },
          { name: 'event.query', type: 'query params', desc: 'The parsed query string.' },
          { name: 'event.headers', type: 'headers', desc: 'Request headers.' },
          { name: 'event.cookies', type: 'cookies', desc: 'Parsed cookies (see Cookies).' },
          { name: 'event.uri / path / pathname', type: 'string', desc: 'The request URL and its parts.' },
          { name: 'event.method', type: 'HttpMethod', desc: 'The HTTP verb.' },
          { name: 'event.getHeader(name, def?)', type: '(name) => string', desc: 'A single request header.' },
          { name: 'event.getCookie(name, def?)', type: '(name) => value', desc: 'A single cookie.' },
          { name: 'event.isSecure / isXhr / isAjax', type: 'boolean', desc: 'Common request predicates.' },
          { name: 'event.getFile(name)', type: '(name) => UploadedFile[] | undefined', desc: 'The files uploaded under one field name, when the body is multipart.' },
          { name: 'event.clone()', type: '() => IncomingHttpEvent', desc: 'A copy, for safe experimentation.' }
        ]} />

        <H3>Content negotiation</H3>
        <p>
          When a response should adapt to what the client accepts, ask the event. Each predicate reads
          the relevant <code>Accept</code> header for you.
        </p>
        <Code file='app/Reports.ts'>{`if (event.acceptsTypes('json', 'html') === 'json') return data
return renderHtml(data)

const lang = event.acceptsLanguages('en', 'fr') ?? 'en'`}</Code>

        <H3>Files and uploads</H3>
        <p>
          Files come from a multipart body, and an adapter does not parse one unless you register its
          files middleware: <code>MetaFilesEventMiddleware</code>, or the <code>FilesEventMiddleware</code>
          {' '}class behind it. Without it a multipart request
          reaches your handler with an empty body and no files: <code>getFile</code> answers
          {' '}<code>undefined</code>, <code>filterFiles</code> an empty object, the text fields of the
          form are gone too, and nothing reports it. With it, the fields are the body and the files
          are the ones <code>getFile</code> reads.
        </p>
        <CodeTabs file='app/Application.ts' decl={FILES_ENABLE_DECL} imp={FILES_ENABLE_IMP} />
        <p>
          The HTTP adapters of AWS Lambda, Google Cloud Functions and Tencent SCF export a middleware of
          the same name from their own package, registered the same way.
        </p>
        <CodeTabs file='app/Uploads.ts' decl={FILES_DECL} imp={FILES_IMP} />

        <H3>Fingerprinting</H3>
        <p>
          <code>event.fingerprint()</code> returns a stable hash of the request's identifying traits,
          handy as a cache key or a rate-limit bucket without inventing your own scheme.
        </p>

        <Callout kind='important' title='Never trust raw input'>
          Values on the event are user input until proven otherwise. Put a <code>validate(...)</code>
          middleware on the route so the handler only runs on well-formed data, and let model binding
          turn ids into entities.
        </Callout>

        <SeeAlso links={[
          { title: 'Outgoing response', path: '/docs/essentials/outgoing-response' },
          { title: 'Query & body', path: '/docs/routing/query-body' },
          { title: 'Validation', path: '/docs/extensions/validation' }
        ]} />
        <Pager {...siblings(PATH)} />
      </>
    )
  }
}

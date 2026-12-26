import { JSX } from 'react'
import { Code, CodeTabs } from '../../components/Code'
import { siblings } from '../../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, H3, Callout, SeeAlso, Pager } from '../../components/content'

const PATH = '/docs/middleware/defining'

const DECL = `
import { Middleware, NextMiddleware } from '@stone-js/core'
import { HttpError, IncomingHttpEvent, OutgoingHttpResponse } from '@stone-js/http-core'

// global: true puts the class on the kernel pipeline, which every event goes through.
@Middleware({ global: true })
export class EnsureJson {
  async handle (event: IncomingHttpEvent, next: NextMiddleware<IncomingHttpEvent, OutgoingHttpResponse>) {
    // A request that carries a body must say it is JSON.
    if (!event.isMethodSafe() && event.contentType !== 'application/json') {
      throw new HttpError('JSON required', 415)     // short-circuit: never calls next
    }
    return next(event)
  }
}
`

const IMP = `
import { defineMiddleware } from '@stone-js/core'
import { HttpError, IncomingHttpEvent, OutgoingHttpResponse } from '@stone-js/http-core'

// Functional: the simplest form. defineMiddleware registers it on the kernel pipeline.
export const ensureJson = defineMiddleware<IncomingHttpEvent, OutgoingHttpResponse>((event, next) => {
  if (!event.isMethodSafe() && event.contentType !== 'application/json') {
    throw new HttpError('JSON required', 415)
  }
  return next(event)
})
`

const RATE_LIMIT = `
import { NextMiddleware } from '@stone-js/core'
import { HttpError, IncomingHttpEvent, OutgoingHttpResponse } from '@stone-js/http-core'

// A function that takes the options and returns the pipe itself.
export const rateLimit = (perMinute: number) =>
  (event: IncomingHttpEvent, next: NextMiddleware<IncomingHttpEvent, OutgoingHttpResponse>) => {
    if (overLimit(event, perMinute)) throw new HttpError('Too many requests', 429)
    return next(event)
  }
`

const RATE_LIMIT_DECL = `
import { EventHandler, Post } from '@stone-js/router'
import { IncomingHttpEvent } from '@stone-js/http-core'
import { rateLimit } from './middleware/rateLimit'

@EventHandler('/tasks')
export class TaskController {
  @Post('/', { middleware: [rateLimit(60)] })
  create (event: IncomingHttpEvent) { /* at most 60 a minute */ }
}
`

const RATE_LIMIT_IMP = `
import { defineRoutes } from '@stone-js/router'
import { IncomingHttpEvent } from '@stone-js/http-core'
import { rateLimit } from './middleware/rateLimit'

const createTask = (event: IncomingHttpEvent) => { /* at most 60 a minute */ }

export const routes = defineRoutes([
  [createTask, { path: '/tasks', method: 'POST', middleware: [rateLimit(60)] }]
])
`

const ENVELOPE_DECL = `
import { Middleware, NextMiddleware } from '@stone-js/core'
import { IncomingHttpEvent, OutgoingHttpResponse } from '@stone-js/http-core'

@Middleware({ global: true })
export class Envelope {
  async handle (event: IncomingHttpEvent, next: NextMiddleware<IncomingHttpEvent, OutgoingHttpResponse>) {
    const response = await next(event)
    response
      .setContent({ data: response.originalContent, meta: { at: Date.now() } })
      .setContentType('json')
      .removeHeader(['content-length', 'etag'])     // they described the old body
    return response
  }
}
`

const ENVELOPE_IMP = `
import { defineMiddleware } from '@stone-js/core'
import { IncomingHttpEvent, OutgoingHttpResponse } from '@stone-js/http-core'

export const envelope = defineMiddleware<IncomingHttpEvent, OutgoingHttpResponse>(async (event, next) => {
  const response = await next(event)
  response
    .setContent({ data: response.originalContent, meta: { at: Date.now() } })
    .setContentType('json')
    .removeHeader(['content-length', 'etag'])       // they described the old body
  return response
})
`

/**
 * Middleware: defining.
 */
@Page(PATH, { layout: 'docs' })
export class Defining implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'Defining middleware',
      description: 'Write middleware as a class, a factory or a function. Configurable middleware is a factory that returns a pipe.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Middleware' title='Defining middleware' />
        <Lead>
          Middleware follows the three forms like everything else. A class carries its dependencies; a
          factory receives the container; a plain function is the bare pipe. Choose by what the
          middleware needs.
        </Lead>

        <H2>The three forms</H2>
        <p>
          A class implements <code>handle(event, next)</code>. A functional middleware is just that
          signature as a function. A factory receives the container and returns the pipe, which is how
          middleware gets its own dependencies.
        </p>
        <CodeTabs file='app/middleware/EnsureJson.ts' decl={DECL} imp={IMP} />
        <p>
          The two do the same thing, and the decorator needs <code>global: true</code> to say it:
          {' '}<code>defineMiddleware</code> always registers on the kernel pipeline, which every event
          goes through, while a bare <code>@Middleware()</code> does not put the class on any pipeline
          that runs. The check only concerns requests that carry a body, so
          {' '}<code>isMethodSafe()</code> lets GET, HEAD and OPTIONS through. The 415 comes from
          {' '}<code>HttpError</code>, which carries its own status; any other error answers 500.
        </p>

        <H3>Configurable middleware</H3>
        <p>
          Middleware that takes options is a function returning a pipe. This is exactly how the
          built-in guards work: <code>requireAuth()</code> and <code>validate(schema)</code> are
          factories that return the actual middleware.
        </p>
        <Code file='app/middleware/rateLimit.ts'>{RATE_LIMIT}</Code>
        <p>
          It returns the pipe, not the result of <code>defineMiddleware</code>: a route's
          {' '}<code>middleware</code> array takes pipes, while <code>defineMiddleware</code> builds a
          blueprint that registers one on the kernel. Pass the call where the array expects a pipe:
        </p>
        <CodeTabs file='app/Tasks.ts' decl={RATE_LIMIT_DECL} imp={RATE_LIMIT_IMP} />

        <H2>On the way out</H2>
        <p>
          Because a middleware wraps <code>next</code>, it can also transform the response after the
          handler runs: set a header, wrap a body, measure timing. Await <code>next(event)</code>,
          then work with what it returns.
        </p>
        <CodeTabs file='app/middleware/Envelope.ts' decl={ENVELOPE_DECL} imp={ENVELOPE_IMP} />
        <p>
          On a kernel middleware, in an application served by an HTTP adapter, what comes back is an
          {' '}<code>OutgoingHttpResponse</code>, whatever the handler returned. Its body is already
          prepared: <code>content</code> is the serialised text, and <code>Content-Length</code> and
          {' '}<code>ETag</code> were computed from it. That is why the example reads
          {' '}<code>originalContent</code>, the value the handler returned, and drops the two headers
          that no longer match the new body.
        </p>

        <Callout kind='note' title='Keep middleware single-purpose'>
          One middleware, one concern. Compose several small pipes rather than one that does auth,
          validation and logging at once; they are easier to reorder, reuse and reason about.
        </Callout>

        <SeeAlso links={[
          { title: 'Registering middleware', path: '/docs/middleware/registering' },
          { title: 'The three forms', path: '/docs/foundations/forms' }
        ]} />
        <Pager {...siblings(PATH)} />
      </>
    )
  }
}

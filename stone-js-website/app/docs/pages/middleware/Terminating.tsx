import { JSX } from 'react'
import { CodeTabs } from '../../components/Code'
import { siblings } from '../../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, Callout, Aphorism, SeeAlso, Pager } from '../../components/content'

const PATH = '/docs/middleware/terminating'

const HEADERS_DECL = `
import { Middleware, NextMiddleware } from '@stone-js/core'
import { IncomingHttpEvent, OutgoingHttpResponse } from '@stone-js/http-core'

@Middleware({ global: true })
export class SecurityHeaders {
  async handle (event: IncomingHttpEvent, next: NextMiddleware<IncomingHttpEvent, OutgoingHttpResponse>) {
    const response = await next(event)              // wait for the outcome
    response.setHeader('X-Content-Type-Options', 'nosniff')
    response.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
    return response                                 // hand the shaped response back out
  }
}
`

const HEADERS_IMP = `
import { defineMiddleware } from '@stone-js/core'
import { IncomingHttpEvent, OutgoingHttpResponse } from '@stone-js/http-core'

export const securityHeaders = defineMiddleware<IncomingHttpEvent, OutgoingHttpResponse>(async (event, next) => {
  const response = await next(event)                // wait for the outcome
  response.setHeader('X-Content-Type-Options', 'nosniff')
  response.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
  return response                                   // hand the shaped response back out
})
`

const TRACE_DECL = `
import { Middleware, NextMiddleware } from '@stone-js/core'
import { IncomingHttpEvent, OutgoingHttpResponse } from '@stone-js/http-core'

@Middleware({ global: true })
export class Trace {
  async handle (event: IncomingHttpEvent, next: NextMiddleware<IncomingHttpEvent, OutgoingHttpResponse>) {
    const span = startSpan(event.pathname)
    try {
      return await next(event)
    } finally {
      span.end()                                    // always runs, success or failure
    }
  }
}
`

const TRACE_IMP = `
import { defineMiddleware } from '@stone-js/core'
import { IncomingHttpEvent, OutgoingHttpResponse } from '@stone-js/http-core'

export const trace = defineMiddleware<IncomingHttpEvent, OutgoingHttpResponse>(async (event, next) => {
  const span = startSpan(event.pathname)
  try {
    return await next(event)
  } finally {
    span.end()                                      // always runs, success or failure
  }
})
`

/**
 * Middleware: terminating & response middleware.
 */
@Page(PATH, { layout: 'docs' })
export class Terminating implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'Terminating & response middleware',
      description: 'Do work after the response is ready: shape it, add headers, or run cleanup, all on the way out of the pipe.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Middleware' title='Terminating & response middleware' />
        <Lead>
          Because a middleware wraps <code>next</code>, it owns both sides of the request: before, on
          the way in, and after, on the way out. The way out is where you shape the response, add
          headers, and run work that should happen once the outcome is known.
        </Lead>

        <H2>Acting on the response</H2>
        <p>
          Await <code>next(event)</code> to get the response the handler (and inner middleware)
          produced, then modify or wrap it before returning. This is how envelopes, timing headers and
          response-wide transforms are done, in one place, for many routes.
        </p>
        <CodeTabs file='app/middleware/SecurityHeaders.ts' decl={HEADERS_DECL} imp={HEADERS_IMP} />
        <Aphorism>The way in guards the request. The way out finishes the response.</Aphorism>

        <H2>Cleanup after the response</H2>
        <p>
          Work that must run whether or not the handler threw belongs in a <code>finally</code> around
          <code> next</code>: close a span, release a lease, record a metric. It runs on success and on
          error alike.
        </p>
        <CodeTabs file='app/middleware/Trace.ts' decl={TRACE_DECL} imp={TRACE_IMP} />

        <Callout kind='note' title='Heavy after-work in serverless'>
          On serverless and edge runtimes the response may be sent before the function fully unwinds.
          For genuinely fire-and-forget work (analytics, webhooks), prefer an event and a listener over
          blocking the response path; keep the pipe's way-out fast.
        </Callout>

        <SeeAlso links={[
          { title: 'Registering middleware', path: '/docs/middleware/registering' },
          { title: 'Outgoing response', path: '/docs/essentials/outgoing-response' },
          { title: 'Events & listeners', path: '/docs/essentials/events' }
        ]} />
        <Pager {...siblings(PATH)} />
      </>
    )
  }
}

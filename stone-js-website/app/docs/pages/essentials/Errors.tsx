import { JSX } from 'react'
import { Code, CodeTabs } from '../../components/Code'
import { siblings } from '../../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent, StoneLink } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, H3, Callout, Principle, PropsTable, SeeAlso, Pager } from '../../components/content'

const PATH = '/docs/essentials/errors'

const DECL = `
import { ErrorHandler } from '@stone-js/core'
import { IncomingHttpEvent, jsonHttpResponse } from '@stone-js/http-core'

@ErrorHandler({ error: 'TaskNotFoundError' })
export class TaskNotFoundHandler {
  handle (error: TaskNotFoundError, event: IncomingHttpEvent) {
    return jsonHttpResponse({ error: 'not_found', id: error.id }, 404)
  }
}
`

const IMP = `
import { defineErrorHandler } from '@stone-js/core'
import { jsonHttpResponse } from '@stone-js/http-core'

const TaskNotFoundHandler = () => (error, event) =>
  jsonHttpResponse({ error: 'not_found', id: error.id }, 404)

// The options say what kind of module this is: isFactory for a function that builds the handler
// (as here), isClass for a class, nothing for a plain (error, event) => response function.
// Leave the flag out of a factory and nothing fails: the factory is called as if it were the
// handler, and the function it returns becomes the response.
// One export is one module: export each handler on its own, never inside an array.
export const taskNotFoundHandler = defineErrorHandler(TaskNotFoundHandler, { error: 'TaskNotFoundError', isFactory: true })
`

/**
 * Essentials: error handling.
 */
@Page(PATH, { layout: 'docs' })
export class Errors implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'Error handling',
      description: 'Throw meaningful errors from your domain; map them to responses at the edge. Statuses come from the error, not from scattered try/catch.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Essentials' title='Error handling' />
        <Lead>
          A handler should state the happy path and throw when the world disagrees. Turning those
          throws into the right response is the boundary's job, not something you scatter through your
          logic as try/catch. Errors carry their own meaning; the framework maps it.
        </Lead>

        <H2>Throw, do not branch</H2>
        <Principle
          principle={
            <p>
              Error handling tangled into business logic obscures both. Let the domain throw a
              meaningful error and stop; let a single place decide how each kind of error becomes a
              response. The happy path stays legible.
            </p>
          }
          incarnation={
            <p>
              <code>@stone-js/http-core</code> ships error types that carry a status
              (<code>BadRequestError</code>, <code>UnauthorizedError</code>, <code>ForbiddenError</code>,
              <code> NotFoundError</code>, <code>MethodNotAllowedError</code>, and{' '}
              <code>HttpError</code> for any other status). Throw one and the HTTP error handler
              answers with that status. Register an <code>@ErrorHandler</code> to customise how a
              specific error type is rendered.
            </p>
          }
        />
        <Code file='app/Tasks.ts'>{`import { NotFoundError } from '@stone-js/http-core'

show (event: IncomingHttpEvent) {
  const task = this.tasks.find(event.getParam('id'))
  if (task === undefined) throw new NotFoundError('Task not found')  // -> 404
  return task
}`}</Code>

        <H2>Custom error handlers</H2>
        <p>
          Map a specific error type to a specific response by registering a handler. It receives the
          error and the event and returns whatever the response should be.
        </p>
        <CodeTabs file='app/errors.ts' decl={DECL} imp={IMP} />
        <p>
          A handler owns the whole answer: what it returns is the response. A plain object answers{' '}
          <strong>200</strong>, an error included, so give the status yourself, as{' '}
          <code>jsonHttpResponse(body, 404)</code> does above.
        </p>

        <H3>Status from the error</H3>
        <p>
          On an HTTP application the status is read from the error. These errors come from{' '}
          <code>@stone-js/http-core</code> and carry theirs:
        </p>
        <PropsTable nameHeader='Error' rows={[
          { name: 'BadRequestError', type: '400', desc: 'The request cannot be understood.' },
          { name: 'UnauthorizedError', type: '401', desc: 'No valid credentials.' },
          { name: 'ForbiddenError', type: '403', desc: 'Credentials are valid, access is not.' },
          { name: 'NotFoundError', type: '404', desc: 'The thing asked for does not exist.' },
          { name: 'MethodNotAllowedError', type: '405', desc: 'The route exists, not for that method.' },
          { name: 'HttpError', type: 'any 4xx or 5xx', desc: 'new HttpError(message, statusCode, headers?): any other status.' }
        ]} />
        <p>
          The router raises two errors of its own, each with the status it stands for:{' '}
          <code>RouteNotFoundError</code> (<strong>404</strong>) when no route matches, and{' '}
          <code>MethodNotAllowedError</code> (<strong>405</strong>) when the path exists under another
          method. Register an <code>@ErrorHandler</code> for either name to answer differently; on a
          React context, an error page registered for the name does the same (see{' '}
          <StoneLink to='/docs/frontend/error-pages'>Error pages</StoneLink>).
        </p>
        <p>
          Your own errors can carry one too: any error with a numeric <code>statusCode</code> from 400
          to 599 answers with it (<code>class TaskNotFound extends RuntimeError {'{'} statusCode = 404 {'}'}</code>).
          The errors of the core, <code>RuntimeError</code>, <code>IntegrationError</code>,{' '}
          <code>SetupError</code> and <code>InitializationError</code>, carry a <code>code</code>, a{' '}
          <code>cause</code> and some <code>metadata</code> but no status, so one thrown as it is
          answers <strong>500</strong>. The core knows nothing of HTTP: the mapping from error to status
          belongs to the HTTP layer.
        </p>

        <Callout kind='future' title='Error pages, on the frontend'>
          On a React context, an unhandled error can render a dedicated error page instead of a JSON
          body: mark a component with <code>@ErrorPage</code>. Same mechanism, a view instead of a
          payload. See the Frontend section.
        </Callout>

        <SeeAlso links={[
          { title: 'Outgoing response', path: '/docs/essentials/outgoing-response' },
          { title: 'Logging', path: '/docs/essentials/logging' },
          { title: 'Testing', path: '/docs/extensions/testing' }
        ]} />
        <Pager {...siblings(PATH)} />
      </>
    )
  }
}

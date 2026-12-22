import { JSX } from 'react'
import { Code, CodeTabs } from '../../components/Code'
import { siblings } from '../../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, H3, Callout, Principle, PropsTable, SeeAlso, Pager } from '../../components/content'

const PATH = '/docs/essentials/outgoing-response'

const DATA_DECL = `
import { IncomingHttpEvent } from '@stone-js/http-core'
import { Get, EventHandler } from '@stone-js/router'

@EventHandler('/tasks')
export class TaskController {
  private readonly tasks: TaskService
  constructor ({ tasks }: { tasks: TaskService }) { this.tasks = tasks }

  @Get('/:id')
  show (event: IncomingHttpEvent) {
    return this.tasks.find(event.getParam('id'))   // -> 200 + JSON, on an HTTP context
  }
}
`

const DATA_IMP = `
import { IncomingHttpEvent } from '@stone-js/http-core'
import { defineRoutes } from '@stone-js/router'

const show = ({ tasks }) => (event: IncomingHttpEvent) =>
  tasks.find(event.getParam('id'))   // -> 200 + JSON, on an HTTP context

export const routes = defineRoutes([
  [show, { path: '/tasks/:id', method: 'GET', isFactory: true }]
])
`

const EXPLICIT_DECL = `
import { IncomingHttpEvent, jsonHttpResponse } from '@stone-js/http-core'
import { Post, EventHandler } from '@stone-js/router'

@EventHandler('/tasks')
export class TaskController {
  private readonly tasks: TaskService
  constructor ({ tasks }: { tasks: TaskService }) { this.tasks = tasks }

  @Post('/')
  create (event: IncomingHttpEvent) {
    const task = this.tasks.add(event.get<string>('title', 'Untitled'))
    const response = jsonHttpResponse(task, 201)   // explicit status
    response.setHeader('Location', \`/tasks/\${task.id}\`)
    return response
  }
}
`

const EXPLICIT_IMP = `
import { IncomingHttpEvent, jsonHttpResponse } from '@stone-js/http-core'
import { defineRoutes } from '@stone-js/router'

const create = ({ tasks }) => (event: IncomingHttpEvent) => {
  const task = tasks.add(event.get<string>('title', 'Untitled'))
  const response = jsonHttpResponse(task, 201)   // explicit status
  response.setHeader('Location', \`/tasks/\${task.id}\`)
  return response
}

export const routes = defineRoutes([
  [create, { path: '/tasks', method: 'POST', isFactory: true }]
])
`

const STATUS_DECL = `
import { IncomingHttpEvent } from '@stone-js/http-core'
import { Get, Post, EventHandler } from '@stone-js/router'

@EventHandler('/')
export class Endpoints {
  private readonly tasks: TaskService
  private readonly checks: Checks
  constructor ({ tasks, checks }: { tasks: TaskService, checks: Checks }) {
    this.tasks = tasks
    this.checks = checks
  }

  // on the route, when the status is a constant of the endpoint
  @Post('/tasks', { response: { type: 'json', status: 201 } })
  create (event: IncomingHttpEvent) { return this.tasks.add(event.get<string>('title', 'Untitled')) }

  // from the handler, when the status is decided at run time
  @Get('/health')
  async health () {
    const report = await this.checks.run()
    return { content: report, statusCode: report.ok ? 200 : 503 }
  }
}
`

const STATUS_IMP = `
import { IncomingHttpEvent } from '@stone-js/http-core'
import { defineRoutes } from '@stone-js/router'

const create = ({ tasks }) => (event: IncomingHttpEvent) =>
  tasks.add(event.get<string>('title', 'Untitled'))

const health = ({ checks }) => async () => {
  const report = await checks.run()
  return { content: report, statusCode: report.ok ? 200 : 503 }
}

export const routes = defineRoutes([
  // on the route, when the status is a constant of the endpoint
  [create, { path: '/tasks', method: 'POST', isFactory: true, response: { type: 'json', status: 201 } }],
  // from the handler, when the status is decided at run time
  [health, { path: '/health', method: 'GET', isFactory: true }]
])
`

/**
 * Essentials: the outgoing response.
 */
@Page(PATH, { layout: 'docs' })
export class OutgoingResponse implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'Outgoing response',
      description: 'What a handler returns becomes the response. Return plain data by default; build an explicit response when you need status, headers or cookies.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Essentials' title='Outgoing response' />
        <Lead>
          The mirror of the incoming event: what your handler returns is turned into a response by
          the active context. Return plain data and let the context shape it, or take control with an
          explicit response when the situation calls for it.
        </Lead>

        <H2>Return data, stay portable</H2>
        <Principle
          principle={
            <p>
              A handler that builds a platform response is tied to that platform. A handler that
              returns a value leaves the shaping to the boundary, so the same handler yields JSON on
              an API and a rendered view in the browser.
            </p>
          }
          incarnation={
            <p>
              Return an object or array and it becomes the body, serialised by the context. Throw an
              error that carries a status, a <code>NotFoundError</code> for one, and the error
              handler answers with it. Most handlers never build a response at all.
            </p>
          }
        />
        <CodeTabs file='app/Tasks.ts' decl={DATA_DECL} imp={DATA_IMP} />

        <H2>Taking control</H2>
        <p>
          When you need a specific status, headers, or cookies, build a response with the HTTP layer's
          helpers and set what you need.
        </p>
        <CodeTabs file='app/Tasks.ts' decl={EXPLICIT_DECL} imp={EXPLICIT_IMP} />

        <H3>A status without naming a platform</H3>
        <p>
          Those helpers are HTTP, which is right in a handler that knows it serves HTTP and wrong in a
          module meant to run anywhere. There are two portable ways to answer with a status, and both
          leave the shaping to the boundary:
        </p>
        <CodeTabs file='app/Tasks.ts' decl={STATUS_DECL} imp={STATUS_IMP} />
        <p>
          The second form is the kernel's own: an object carrying a <code>statusCode</code> is handed to
          the platform's resolver, which turns it into an HTTP response here and into an exit code on a
          CLI. Building the agnostic <code>OutgoingResponse</code> works too and takes the same road.
          Nothing in either form names a platform, which is what lets a module serve every context.
        </p>

        <H2>Response helpers</H2>
        <PropsTable nameHeader='Helper' rows={[
          { name: 'jsonHttpResponse(data, status?)', type: '(data, status) => Response', desc: 'A JSON body with an optional status.' },
          { name: 'htmlHttpResponse(html, status?)', type: '(html, status) => Response', desc: 'An HTML body.' },
          { name: 'noContentHttpResponse()', type: '() => Response', desc: 'A 204 with no body.' },
          { name: 'jsonpHttpResponse(data, cb)', type: '(data, callback) => Response', desc: 'A JSONP body for a named callback.' },
          { name: 'redirectHttpResponse(url, status?)', type: '(url, status) => Response', desc: 'A redirect (default 302).' },
          { name: 'fileHttpResponse(file)', type: '(file) => Response', desc: 'Stream or download a file.' },
          { name: 'emptyHttpResponse(status?)', type: '(status) => Response', desc: 'An empty body (defaults to 204).' }
        ]} />
        <p>
          For the common failures there are status shortcuts, so you can be explicit when throwing a
          domain error is not the right fit: <code>badRequestHttpResponse</code>,
          <code> unauthorizedHttpResponse</code>, <code>forbiddenHttpResponse</code>,
          <code> notFoundHttpResponse</code>, <code>serverErrorHttpResponse</code>.
        </p>

        <H2>Shaping a response</H2>
        <p>
          Any response is fluent: set the status, headers, cookies and caching hints before returning
          it. The caching setters (<code>setEtag</code>, <code>setLastModified</code>) let a handler
          participate in conditional requests without touching the platform.
        </p>
        <Code file='app/Reports.ts'>{`return jsonHttpResponse(report)
  .setStatus(200)
  .setHeader('Cache-Control', 'public, max-age=60')
  .setEtag(report.hash)            // enables 304 on re-request
  .setLastModified(report.updatedAt)`}</Code>
        <PropsTable nameHeader='Setter' rows={[
          { name: 'setStatus(code)', type: '(number) => this', desc: 'The HTTP status.' },
          { name: 'setHeader(name, value)', type: '(name, value) => this', desc: 'A response header.' },
          { name: 'setCookie(name, value, opts?)', type: '(name, value, opts) => this', desc: 'A cookie (see Cookies).' },
          { name: 'setContent(data)', type: '(data) => this', desc: 'Replace the body.' },
          { name: 'setEtag(tag) / setLastModified(date)', type: 'caching', desc: 'Conditional-request hints for 304 handling.' }
        ]} />

        <Callout kind='note' title='Errors are responses too'>
          You rarely return error responses by hand. Throw an error that carries a status and the
          error handler answers with it (a <code>NotFoundError</code> to 404). An error that carries
          none, a <code>ValidationError</code> among them, is answered <code>500</code> until your
          application maps it with an error handler: say once what a validation failure means for
          your API. See Error handling.
        </Callout>

        <SeeAlso links={[
          { title: 'Incoming event', path: '/docs/essentials/incoming-event' },
          { title: 'Cookies', path: '/docs/essentials/cookies' },
          { title: 'Error handling', path: '/docs/essentials/errors' }
        ]} />
        <Pager {...siblings(PATH)} />
      </>
    )
  }
}

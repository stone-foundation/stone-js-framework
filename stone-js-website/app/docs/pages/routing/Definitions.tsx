import { JSX } from 'react'
import { CodeTabs } from '../../components/Code'
import { siblings } from '../../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent, StoneLink } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, H3, Callout, PropsTable, SeeAlso, Pager } from '../../components/content'

const PATH = '/docs/routing/definitions'

const DECL = `
import { EventHandler, Get, Post, Put, Patch, Delete, Any, Match } from '@stone-js/router'
import { IncomingHttpEvent } from '@stone-js/http-core'

@EventHandler('/tasks')
export class TaskController {
  @Get('/')            list ()            { /* GET /tasks */ }
  @Get('/:id')         show (e: IncomingHttpEvent) { /* GET /tasks/:id */ }
  @Post('/')           create (e: IncomingHttpEvent) { /* POST /tasks */ }
  @Put('/:id')         replace (e: IncomingHttpEvent) { /* PUT /tasks/:id */ }
  @Patch('/:id')       update (e: IncomingHttpEvent) { /* PATCH /tasks/:id */ }
  @Delete('/:id')      remove (e: IncomingHttpEvent) { /* DELETE /tasks/:id */ }
  @Any('/search')      search (e: IncomingHttpEvent) { /* any method */ }
  @Match('/health', { methods: ['GET', 'HEAD'] }) health () { /* specific methods */ }
}
`

const IMP = `
import { defineRoutes } from '@stone-js/router'

// TaskController: a plain class, no decorators, with one method per action.
// A route is a pair: the module, then its options. A class names its method in action.
export const routes = defineRoutes([
  [TaskController, { path: '/tasks',     method: 'GET',    action: 'list',    isClass: true }],
  [TaskController, { path: '/tasks/:id', method: 'GET',    action: 'show',    isClass: true }],
  [TaskController, { path: '/tasks',     method: 'POST',   action: 'create',  isClass: true }],
  [TaskController, { path: '/tasks/:id', method: 'PUT',    action: 'replace', isClass: true }],
  [TaskController, { path: '/tasks/:id', method: 'PATCH',  action: 'update',  isClass: true }],
  [TaskController, { path: '/tasks/:id', method: 'DELETE', action: 'remove',  isClass: true }],
  // @Any: every method.
  [TaskController, {
    path: '/tasks/search',
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    action: 'search',
    isClass: true
  }],
  // @Match: the methods you name.
  [TaskController, { path: '/tasks/health', methods: ['GET', 'HEAD'], action: 'health', isClass: true }]
])
`

const DEFINITION_DECL = `
import { EventHandler, Get } from '@stone-js/router'

@EventHandler('/tasks')
export class TaskController {
  @Get('/')
  list () { /* GET /tasks */ }
}
`

const DEFINITION_IMP = `
import { defineEventHandler, defineRoutes } from '@stone-js/router'

// The same route as a definition object: the handler is defineEventHandler(module, options).
export const routes = defineRoutes([
  {
    path: '/tasks',
    method: 'GET',
    handler: defineEventHandler(TaskController, { isClass: true, action: 'list' })
  }
])
`

const RESPONSE_DECL = `
import { EventHandler, Post, Delete } from '@stone-js/router'
import { IncomingHttpEvent } from '@stone-js/http-core'

@EventHandler('/tasks')
export class TasksController {
  private readonly tasks: TaskService

  constructor ({ tasks }: { tasks: TaskService }) { this.tasks = tasks }

  @Post('/', { response: { type: 'json', status: 201 } })
  create (event: IncomingHttpEvent): Task {
    return this.tasks.add(event.getBody())   // the payload, nothing else
  }

  @Delete('/:id', { response: { type: 'no-content' } })
  remove (event: IncomingHttpEvent): void { this.tasks.remove(event.getParam('id')) }
}
`

const RESPONSE_IMP = `
import { defineRoutes } from '@stone-js/router'

// A factory: it receives the container and returns the handler.
const createTask = ({ tasks }) => (event) => tasks.add(event.getBody())   // the payload, nothing else
const removeTask = ({ tasks }) => (event) => { tasks.remove(event.getParam('id')) }

export const routes = defineRoutes([
  [createTask, { isFactory: true, path: '/tasks', method: 'POST', response: { type: 'json', status: 201 } }],
  [removeTask, { isFactory: true, path: '/tasks/:id', method: 'DELETE', response: { type: 'no-content' } }]
])
`

/**
 * Routing: route definitions.
 */
@Page(PATH, { layout: 'docs' })
export class Definitions implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'Route definitions',
      description: 'Bind handlers to HTTP verbs and paths with method decorators or defineRoutes: the full set of ways to declare a route.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Routing' title='Route definitions' />
        <Lead>
          A route definition ties a method and a path to a handler. Stone.js gives you a decorator per
          HTTP verb, a controller decorator for grouping, and an imperative equivalent for each, all
          producing the same route table.
        </Lead>

        <H2>Verb decorators</H2>
        <p>
          Inside a controller (a class marked with <code>@EventHandler(basePath)</code>), each method
          binds to a verb and a sub-path. Paths combine: the controller's base path plus the method's
          path.
        </p>
        <CodeTabs file='app/Tasks.ts' decl={DECL} imp={IMP} />

        <H3>The available decorators</H3>
        <PropsTable nameHeader='Decorator' rows={[
          { name: '@Get', type: '(path, options?)', desc: 'Bind a GET route.' },
          { name: '@Post', type: '(path, options?)', desc: 'Bind a POST route.' },
          { name: '@Put', type: '(path, options?)', desc: 'Bind a PUT route.' },
          { name: '@Patch', type: '(path, options?)', desc: 'Bind a PATCH route.' },
          { name: '@Delete', type: '(path, options?)', desc: 'Bind a DELETE route.' },
          { name: '@Options', type: '(path, options?)', desc: 'Bind an OPTIONS route.' },
          { name: '@Any', type: '(path, options?)', desc: 'Match every HTTP method.' },
          { name: '@Match', type: '(path, options?)', desc: 'Match a specific set of methods: name them in options.methods.' },
          { name: '@EventHandler', type: '(basePath, options?)', desc: 'Mark a class as a controller with a shared base path.' }
        ]} />

        <H2>Route options</H2>
        <p>
          Every verb decorator (and every entry of <code>defineRoutes</code>) accepts the same option
          object. The most common are below; later pages cover the rest in context.
        </p>
        <PropsTable rows={[
          { name: 'name', type: 'string', desc: 'A stable name for URL generation and links.' },
          { name: 'path', type: 'string | string[]', required: true, desc: 'The path pattern (imperative form; the decorator takes it as its first argument).' },
          { name: 'method / methods', type: "HttpMethod | HttpMethod[]", desc: 'The verb(s) matched.' },
          { name: 'middleware', type: 'MixedPipe[]', desc: 'Middleware run on the way to this handler.' },
          { name: 'rules', type: 'Record<string, RegExp | string>', desc: 'Constraints on path parameters.' },
          { name: 'bindings', type: 'Record<string, BindingResolver | IBoundModel | string>', desc: "Resolve a path parameter into a model. A function (key, value, container) => model; a class with a static resolveRouteBinding; or a string naming a service, 'alias' (its resolveRouteBinding method) or 'alias@method'." },
          { name: 'defaults', type: 'Record<string, unknown>', desc: 'Default values for optional parameters.' },
          { name: 'isClass / isFactory', type: 'boolean', desc: 'The kind of the handler module (imperative form). A class needs isClass, a factory needs isFactory, a function needs neither.' },
          { name: 'action', type: 'string', desc: "The method to call on a class handler (imperative form). 'handle' when omitted." },
          { name: 'handler', type: 'MetaEventHandler', desc: 'The handler of a definition object (imperative form): defineEventHandler(module, options). A pair has no handler option, its first element is the module.' },
          { name: 'redirect', type: 'string | object', desc: 'Redirect instead of handling.' },
          { name: 'prefix', type: 'string | false', desc: "This route's relation to the router's global prefix: unset inherits it, false escapes it, a string replaces it. Per-route wins, like strict." },
          { name: 'response', type: '{ type?, status?, headers? }', desc: 'What the route answers with. The handler returns the payload; the framework builds the response.' }
        ]} />

        <H2>Declaring what a route answers with</H2>
        <p>
          A route already says what it is: its path, its verb, what it accepts, whether it is protected.
          <code> response</code> is the other half of that sentence, so the handler can stay about the
          domain and there is one place to read when you want to know what an endpoint returns.
        </p>
        <CodeTabs file='app/TasksController.ts' decl={RESPONSE_DECL} imp={RESPONSE_IMP} />
        <PropsTable nameHeader='key' rows={[
          { name: 'type', type: "'json' | 'jsonp' | 'html' | 'text' | 'file' | 'redirect' | 'no-content'", default: "'json'", desc: 'What kind of answer it is.' },
          { name: 'status', type: 'number', default: '200', desc: 'The status a successful answer carries. 302 for a redirect, 204 for no content.' },
          { name: 'headers', type: 'Record<string, string>', desc: 'Headers to send with it.' }
        ]} />
        <Callout kind='note' title='A method decorator still wins'>
          <code>@JsonHttpResponse(201)</code> produces the response itself, so when a handler has
          already answered, the route option steps aside: the more specific statement is the one that
          holds. The two forms are a choice, not a conflict. The published contract reads the same
          declaration, so a route answering <code>201</code> is documented as answering{' '}
          <code>201</code> without saying it twice.
        </Callout>

        <H2>Two shapes of a route, three forms of a handler</H2>
        <p>
          Declaratively, a route is a method under a verb decorator, so the handler is a class.
          Imperatively, a handler can be a class, a factory or a plain function, and each entry of
          {' '}<code>defineRoutes</code> comes in one of two shapes. A <strong>pair</strong>,
          {' '}<code>[module, options]</code>, is the short one: its first element is the handler
          module itself, and the options are the route definition plus the kind of the module. A
          {' '}<strong>definition object</strong> carries a <code>handler</code>, which is
          {' '}<code>defineEventHandler(module, options)</code>. It is the shape a{' '}
          <StoneLink to='/docs/routing/groups'>group</StoneLink> needs, because its children are
          definitions too.
        </p>
        <CodeTabs file='app/Tasks.ts' decl={DEFINITION_DECL} imp={DEFINITION_IMP} />
        <PropsTable nameHeader='Handler module' rows={[
          { name: 'function', type: '(event) => response', desc: "A plain function: it receives the event and nothing else, and needs no flag. [listTasks, { path: '/tasks', method: 'GET' }]" },
          { name: 'factory', type: '(container) => (event) => response', desc: "Receives the container, returns the handler. Needs isFactory: true. [makeListTasks, { path: '/tasks', method: 'GET', isFactory: true }]" },
          { name: 'class', type: 'new (container) => object', desc: "Built by the container, so its constructor receives it. Needs isClass: true, and action names the method to call ('handle' when omitted). [TaskController, { path: '/tasks', method: 'GET', action: 'list', isClass: true }]" }
        ]} />
        <Callout kind='important' title='The kind of the module is never inferred'>
          <code>defineRoutes</code> does not look at what the module is, and nothing fails at boot when
          the flag is missing. A class without <code>isClass: true</code> answers <code>500</code> at
          the first request. A factory without <code>isFactory: true</code> is called as if it were
          the handler, and answers an empty <code>200</code>. Pick the form that fits; the route
          table is identical.
        </Callout>

        <SeeAlso links={[
          { title: 'Parameters & constraints', path: '/docs/routing/parameters' },
          { title: 'Groups & prefixes', path: '/docs/routing/groups' },
          { title: 'Event handlers', path: '/docs/foundations/forms' }
        ]} />
        <Pager {...siblings(PATH)} />
      </>
    )
  }
}

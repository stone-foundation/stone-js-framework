import { JSX } from 'react'
import { Code, CodeTabs } from '../../components/Code'
import { siblings } from '../../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, H3, Callout, Principle, Aphorism, SeeAlso, Pager } from '../../components/content'

const PATH = '/docs/extensions/validation'

const DECL = `
import { z } from 'zod'
import { validate } from '@stone-js/validation'
import { EventHandler, Post } from '@stone-js/router'

export const NewTask = z.object({ title: z.string().min(1).max(120) })

@EventHandler('/tasks')
export class TaskController {
  @Post('/', { middleware: [validate({ body: NewTask })] })
  create (event) {
    return this.tasks.add(event.getBody())   // reaches here only if body matched NewTask
  }
}
`

const IMP = `
import { z } from 'zod'
import { validateEvent } from '@stone-js/validation'

export const NewTask = z.object({ title: z.string().min(1).max(120) })

const create = ({ tasks }) => (event) => {
  const { body } = validateEvent(event, { body: NewTask })   // throws ValidationError on mismatch, answers what the schema parsed
  return tasks.add(body)
}
`

const ERR_DECL = `
import { ErrorHandler } from '@stone-js/core'
import { jsonHttpResponse } from '@stone-js/http-core'
import type { ValidationError } from '@stone-js/validation'

@ErrorHandler({ error: 'ValidationError' })
export class ValidationErrorHandler {
  handle (error: ValidationError) {
    return jsonHttpResponse({ errors: error.toIssuesRecord() }, 422)   // { "body.title": ["..."] }
  }
}
`

const ERR_IMP = `
import { defineErrorHandler } from '@stone-js/core'
import { jsonHttpResponse } from '@stone-js/http-core'

export const validationErrorHandler = defineErrorHandler(
  (error) => jsonHttpResponse({ errors: error.toIssuesRecord() }, 422),   // { "body.title": ["..."] }
  { error: 'ValidationError' }
)
`

/**
 * Extensions: validation.
 */
@Page(PATH, { layout: 'docs' })
export class Validation implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'Validation',
      description: 'One schema, enforced on the API and the frontend form. Standard Schema and Zod supported out of the box.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Extensions' title='Validation' />
        <Lead>
          Validation is where backend and frontend stop duplicating work. Write the shape of the data
          once; enforce it on the route that accepts it and on the form that produces it. Drift becomes
          impossible because there is only one schema.
        </Lead>

        <H2>Install</H2>
        <Code file='terminal' lang='bash'>{`npm i @stone-js/validation`}</Code>

        <H2>Enabling it</H2>
        <p>
          Enabled the way every Stone.js module is, with its decorator or with its blueprint. Either
          one registers the validation provider, so the validator is injectable and the route decorators have something to resolve.
        </p>
        <CodeTabs
          file='app/Application.ts'
          decl={`import { Validation } from '@stone-js/validation'
import { StoneApp } from '@stone-js/core'

@Validation()
@StoneApp({ name: 'my-app' })
export class Application {}`}
          imp={`import { defineStoneApp } from '@stone-js/core'
import { validationBlueprint } from '@stone-js/validation'

export const Application = defineStoneApp({ name: 'my-app' }, [validationBlueprint])`}
        />

        <H2>Validate at the boundary</H2>
        <Principle
          principle={
            <p>
              A boundary should reject malformed input before it reaches the domain, so the domain can
              assume its inputs are well-formed. Validation belongs at the edge, as a gate, not
              scattered through business logic.
            </p>
          }
          incarnation={
            <p>
              <code>validate(rules)</code> is middleware: it checks the event against a schema and
              throws a <code>ValidationError</code> before your handler runs. <code>validateEvent(event,
              rules)</code> does the same inline, and answers what the schemas parsed. Both accept any
              Standard Schema or Zod-like schema.
            </p>
          }
        />
        <CodeTabs file='app/Tasks.ts' decl={DECL} imp={IMP} />

        <H2>The same schema on the frontend</H2>
        <p>
          Because the schema is a plain value, the form that creates a task validates against the exact
          object the API enforces.
        </p>
        <Code file='app/pages/NewTaskPage.tsx' lang='tsx'>{`import { NewTask } from '../Tasks'

const result = NewTask.safeParse(formValues)
if (!result.success) setErrors(result.error.issues)`}</Code>
        <Aphorism>One schema. It guards the route and shapes the form. They can never disagree.</Aphorism>

        <H2>Declaring it where the route is</H2>
        <p>
          A route can say what it accepts, once, next to itself. The middleware reads that, validates
          before the handler runs, and publishes each <strong>parsed</strong> source in the event's
          metadata under a predictable name.
        </p>
        <CodeTabs
          file='app/TasksController.ts'
          decl={`import { EventHandler, Post } from '@stone-js/router'

@EventHandler('/')
export class TasksController {
  @Post('/tasks', { validation: CreateTaskSchema })   // one schema means the body
  create (event: IncomingHttpEvent): Task {
    // The parsed value, not the raw one: a schema coerces and strips, and re-reading the raw body is
    // how an application validates one thing and uses another.
    const task = event.getMetadataValue<CreateTask>('validatedBody')
    return this.tasks.create(task)
  }
}`}
          imp={`import { defineRoutes } from '@stone-js/router'

const create = ({ tasks }) => (event: IncomingHttpEvent): Task => {
  // The parsed value, not the raw one: a schema coerces and strips, and re-reading the raw body is
  // how an application validates one thing and uses another.
  const task = event.getMetadataValue<CreateTask>('validatedBody')
  return tasks.create(task)
}

export const routes = defineRoutes([
  [create, { path: '/tasks', method: 'POST', isFactory: true, validation: CreateTaskSchema }]   // one schema means the body
])`}
        />
        <p>
          <code>validatedBody</code>, <code>validatedQuery</code>, <code>validatedParams</code>: the
          name follows the source, so a handler needs no import and nothing to remember.
        </p>
        <p>
          Read the published value with <code>getMetadataValue</code>, not with <code>get</code>.
          {' '}<code>get</code> looks a field up in the request first (route parameters, then the body,
          then the query string) and the metadata last, so a field a client sends under the same name
          would be read in its place, and no schema looked at it. A request that carries such a field
          (<code>validatedBody</code> in the body, <code>validatedQuery</code> in the query string) is
          refused with a <code>ValidationError</code> that names it.
        </p>

        <H3>On the handler, and where there is no router</H3>
        <p>
          The same thing said on the handler instead of on the route, for an application that writes
          its declarations on the method. The validation middleware the <strong>router</strong> runs
          reads it, so it applies wherever a router dispatches: a controller method decorated with
          {' '}<code>@Validate</code> is refused before it runs, and the parsed query is published as
          {' '}<code>validatedQuery</code>.
        </p>
        <CodeTabs
          file='app/TasksController.ts'
          decl={`import { Validate } from '@stone-js/validation'
import { EventHandler, Get } from '@stone-js/router'

@EventHandler('/')
export class TasksController {
  @Get('/')
  @Validate({ query: z.object({ page: z.coerce.number().default(1) }) })
  list (event: IncomingHttpEvent): Task[] {
    return this.tasks.page(event.getMetadataValue<{ page: number }>('validatedQuery').page)
  }
}`}
          imp={`import { defineRoutes } from '@stone-js/router'

const list = ({ tasks }) => (event: IncomingHttpEvent): Task[] =>
  tasks.page(event.getMetadataValue<{ page: number }>('validatedQuery').page)

export const routes = defineRoutes([
  // a function handler says it on the route
  [list, { path: '/', method: 'GET', isFactory: true, validation: { query: z.object({ page: z.coerce.number().default(1) }) } }]
])`}
        />
        <p>
          Where no router is in play (a single-handler service, a CLI command, a message handler)
          nothing reads that declaration: <code>@Validate</code> has no effect there and the handler is
          reached with whatever it was given. Validate inline, which works on any event. A key that is
          not <code>body</code>, <code>query</code> or <code>params</code> is one input of the event,
          which is what a command argument or a message attribute is:
        </p>
        <Code file='app/ListTasks.ts'>{`handle (event: IncomingEvent) {
  const { page } = validateEvent(event, { page: z.coerce.number() })   // event.get('page'), coerced
  return this.tasks.page(page)
}`}</Code>

        <H3>Schemas as classes, registered by name</H3>
        <p>
          A schema that needs services (translated messages, a repository to check uniqueness against)
          is a class the container resolves, so its <code>rules()</code> can use what it was given.
          Register it once and refer to it by name from anywhere: the route stops importing schemas,
          and a shared query filter is declared in exactly one place.
        </p>
        <CodeTabs
          file='app/schemas/ListQuerySchema.ts'
          decl={`@ValidationSchema('listQuery')
export class ListQuerySchema implements IValidationSchema {
  constructor ({ i18n }) { this.i18n = i18n }

  rules () {
    return { query: z.object({ page: z.coerce.number().default(1) }) }
  }
}

// Anywhere: @Get('/tasks', { validation: 'listQuery' }) or @Validate('listQuery')`}
          imp={`export class ListQuerySchema implements IValidationSchema {
  constructor ({ i18n }) { this.i18n = i18n }

  rules () {
    return { query: z.object({ page: z.coerce.number().default(1) }) }
  }
}

export const AppConfig = defineConfig((blueprint) => {
  blueprint.set('stone.validation.schemas', { listQuery: ListQuerySchema })   // registered by hand, resolved like any class
})

// Anywhere: [list, { path: '/tasks', method: 'GET', isFactory: true, validation: 'listQuery' }]`}
        />
        <Callout kind='note' title='Why rules() and not messages()'>
          A schema declares its rules, and its messages come from the schema library it already uses.
          One method keeps the contract discoverable: <code>@stone-js/openapi</code> reads
          {' '}<code>rules()</code> to publish the request shape, so the route stays the single
          description of itself and nothing is said twice.
        </Callout>

        <H3>Rules and sources</H3>
        <p>
          Rules are a map from a key to a schema, so one middleware can validate several parts of an
          event at once. Three keys are the <strong>whole sources</strong> of a request:
          {' '}<code>body</code> is the payload, <code>query</code> is the query string as an object (so
          a schema can coerce <code>?page=2</code> into a number) and <code>params</code> are the
          route's parameters. A schema validates the payload, not one field of it:
          {' '}<code>{'{ body: NewTask }'}</code> validates the body, it does not look for a field
          {' '}<em>named</em> <code>body</code> inside it. Any other key is one input of the event, read
          with <code>event.get(key)</code>. Every issue comes back under the key it failed on
          (<code>body.title</code>), all at once.
        </p>
        <Code file='app/Tasks.ts'>{`validate({
  params: z.object({ id: z.string().uuid() }),
  query: z.object({ page: z.coerce.number().default(1) }),
  body: NewTask
})`}</Code>
        <p>
          <code>validate()</code> checks, it does not replace what the event holds: the handler still
          reads <code>event.getBody()</code>, and the query as the caller sent it (<code>?page=2</code>{' '}
          is the string <code>'2'</code>). When a schema coerces or strips and the handler must use the
          result, take the parsed value: <code>validateEvent</code> answers it, and so does the route's
          {' '}<code>validation</code> option, which publishes it as <code>validatedBody</code>,
          {' '}<code>validatedQuery</code> and <code>validatedParams</code>.
        </p>

        <H3>Route parameters, and the query of an event</H3>
        <p>
          As a middleware of the route, <code>params</code> are those of the request being served: the
          router gives the route its parameters before its middleware run. As a kernel middleware,
          which runs before any route is resolved, there are no route parameters yet: <code>params</code>
          {' '}is <code>{'{}'}</code> and a schema that requires an <code>id</code> refuses the request.
          A field of the body that happens to be named <code>params</code> never stands in for them.
        </p>
        <p>
          The <code>query</code> is the one the adapter handed over with the request. An event built by
          hand from a URL that carries a query (<code>new URL('http://localhost/tasks?page=2')</code>)
          reads that query too, so an event built for a test gives the answer a request gives.
        </p>

        <H3>Bring any schema</H3>
        <p>
          Validation speaks the Standard Schema interface, so Zod, Valibot, ArkType and others work as
          is. For a library that is not yet Standard Schema, adapt it explicitly with
          <code> fromZod</code> or <code>fromStandard</code>; the rest of your code stays the same.
        </p>
        <Code file='app/schemas.ts'>{`import { fromZod, fromStandard } from '@stone-js/validation'

const NewTask = fromZod(zodSchema)          // wrap a Zod schema
const Filter = fromStandard(anyStandard)    // wrap any Standard Schema`}</Code>

        <H3>The failure shape</H3>
        <p>
          A failed check throws a <code>ValidationError</code> carrying every issue at once, each
          under the key it failed on. Need it inline instead of as middleware?
          {' '}<code>validateEvent</code> throws the same error; or resolve the <code>Validator</code>
          {' '}service to validate arbitrary values: <code>assert(schema, value)</code> answers the
          parsed value or throws, <code>validate(schema, value)</code> never throws and answers a
          result to inspect.
        </p>
        <Code file='app/Tasks.ts'>{`constructor ({ validator }) { this.validator = validator }

parse (input: unknown) {
  return this.validator.assert(NewTask, input)     // the parsed value, or throws ValidationError
}

check (input: unknown) {
  return this.validator.validate(NewTask, input)   // { success: true, value } or { success: false, issues }
}`}</Code>
        <Callout kind='important' title='The kernel does not give it a status'>
          The error knows nothing about HTTP, so no status comes with it: a request that fails
          validation, and meets no handler for <code>ValidationError</code>, is answered
          {' '}<code>500</code>. Say once what a validation failure means for your API, and map it:
          {' '}<code>error.toIssuesRecord()</code> gives the issues keyed by path.
        </Callout>
        <CodeTabs file='app/ValidationErrorHandler.ts' decl={ERR_DECL} imp={ERR_IMP} />

        <Callout kind='note' title='Standard Schema, not a lock-in'>
          Validation speaks the Standard Schema interface, so Zod is one option, not a requirement.
          Bring the schema library you already use; the middleware does not care which.
        </Callout>

        <SeeAlso links={[
          { title: 'Route middleware', path: '/docs/routing/middleware' },
          { title: 'Incoming event', path: '/docs/essentials/incoming-event' },
          { title: 'Resources', path: '/docs/extensions/resources' }
        ]} />
        <Pager {...siblings(PATH)} />
      </>
    )
  }
}

import { JSX } from 'react'
import { Code } from '../../docs/components/Code'
import { Diagram } from '../components/Diagram'
import { ArticleLayout, articleHead } from '../ArticleLayout'
import { HeadContext, IPage, Page, ReactIncomingEvent, StoneLink } from '@stone-js/use-react'

const SLUG = 'isomorphic-validation'

/**
 * Blog: One schema, validated on the backend and the form (@stone-js/validation).
 */
@Page(`/blog/${SLUG}`, { layout: 'site' })
export class IsomorphicValidation implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return articleHead(SLUG)
  }

  render (): JSX.Element {
    return (
      <ArticleLayout slug={SLUG}>
        <p className='doc-lead'>
          Almost every app validates the same data twice: once in the form, so the user gets fast
          feedback, and once in the API, because the form cannot be trusted. Two copies of the same
          rules, kept up by two habits. They drift, and the drift is where the bugs live. Here is how
          to keep one copy and use it on both sides, with a task form and the route behind it.
        </p>

        <h2>The two rulesets always diverge</h2>
        <p>
          Someone tightens the title to 120 characters on the server for a database column, and forgets
          the form. Someone adds a client-side check for a new field, and the API never learns about it.
          Each divergence is either a confusing rejection the user cannot see coming, or a bad row the
          API let through. The root cause is not carelessness: it is that there are two sources of truth
          for one fact.
        </p>

        <h2>Write the shape once</h2>
        <p>
          Stone.js runs JavaScript and TypeScript on the backend and on the frontend, so the schema can
          be a plain value that both sides import. <code>@stone-js/validation</code> accepts any
          Standard Schema (Zod, Valibot and the others that implement it). The route checks the request
          body against it before your handler runs, and the <code>validator</code> service runs the
          same schema on the values in the form. There is only one description of the data, so there is
          nothing to keep in sync.
        </p>

        <Diagram
          layout='hub'
          height={360}
          caption='One schema, two consumers: the route that accepts the data and the form that produces it. They cannot drift because there is only one definition.'
          nodes={[
            { label: 'One schema', sub: 'Zod / Standard Schema', kind: 'core' },
            { label: 'API route', sub: 'validation, then 422', kind: 'context' },
            { label: 'Form', sub: 'validator.validate()', kind: 'client' }
          ]}
        />

        <p>
          Put the schema in a file of its own. The form imports the schema, not the controller, so no
          backend code travels to the browser with it.
        </p>
        <Code file='app/schemas.ts'>{`import { z } from 'zod'

export const NewTask = z.object({ title: z.string().min(1).max(120), done: z.boolean().optional() })
export type NewTaskInput = z.infer<typeof NewTask>

// What the API answers with: the input, completed.
export interface Task { id: number, title: string, done: boolean }`}</Code>

        <h2>Guard the route</h2>
        <p>
          Enable the module once, on the application. After that a route states what it accepts in its
          own options, next to the path it belongs to.
        </p>
        <Code file='app/Application.ts'>{`import { Routing } from '@stone-js/router'
import { Validation } from '@stone-js/validation'
import { NodeHttp } from '@stone-js/node-http-adapter'
import { LogLevel, StoneApp } from '@stone-js/core'

@Validation()
@Routing()
@NodeHttp({ default: true })
@StoneApp({ name: 'IsomorphicValidation', logger: { level: LogLevel.INFO } })
export class Application {}`}</Code>
        <Code file='app/TaskController.ts'>{`import { TaskStore } from './TaskStore'
import { EventHandler, Get, Post } from '@stone-js/router'
import { NewTask, NewTaskInput, Task } from './schemas'
import { IncomingHttpEvent, JsonHttpResponse } from '@stone-js/http-core'

@EventHandler('/tasks')
export class TaskController {
  private readonly taskStore: TaskStore

  constructor ({ taskStore }: { taskStore: TaskStore }) {
    this.taskStore = taskStore
  }

  @Get('/')
  @JsonHttpResponse(200)
  list (): Task[] {
    return this.taskStore.all()
  }

  @Post('/', { validation: NewTask })         // one schema means the body
  @JsonHttpResponse(201)
  create (event: IncomingHttpEvent): Task {
    // Reached only if the body matched NewTask. This is the parsed value, not the raw body.
    return this.taskStore.add(event.getMetadataValue<NewTaskInput>('validatedBody') as NewTaskInput)
  }
}`}</Code>
        <p>
          The module reads the route&apos;s <code>validation</code> option and checks the body before
          your handler runs, so the handler can assume its input is well-formed. A map such as
          {' '}<code>{'{ body: NewTask, query: ListQuery }'}</code> validates both sources at once, and each
          parsed source is published under <code>validatedBody</code> or <code>validatedQuery</code>.
          If you would rather keep the route line short, put <code>@Validate(NewTask)</code> on the
          method instead: the same module reads it.
        </p>
        <p>
          Read the parsed value, not the raw body. A schema strips the keys you did not declare and
          applies its coercions, so a body that also carries an <code>admin</code> field reaches your
          handler with only a <code>title</code>. Use <code>getMetadataValue</code> for it:
          {' '}<code>event.get()</code> is a lookup over the request data (route parameters, body, query)
          before it looks at metadata, which makes it the wrong accessor for a value the framework
          computed.
        </p>

        <p>
          The controller hands the checked input to <code>TaskStore</code>. Stone.js keeps nothing
          between two events, so a task cannot live in a field of the controller or of a service: it
          lives in a store the application chooses. The starter backs this one with an array, so there
          is nothing to provision. It is lost on restart and not shared between instances: replace the
          body of <code>add</code> and <code>all</code> with your database, and the controller and the
          schema do not change.
        </p>
        <Code file='app/TaskStore.ts'>{`import { Service } from '@stone-js/core'
import { NewTaskInput, Task } from './schemas'

// In the memory of this process, outside the class on purpose: a field on a service would be
// empty on the next request.
const rows: Task[] = []

@Service({ alias: 'taskStore' })
export class TaskStore {
  add (input: NewTaskInput): Task {
    const task: Task = { id: rows.length + 1, title: input.title, done: input.done ?? false }
    rows.push(task)
    return task
  }

  all (): Task[] {
    return [...rows]
  }
}`}</Code>

        <h2>Reuse it in the form</h2>
        <p>
          Enabling the module also registers the <code>validator</code> service, so a component resolves
          it with <code>useService</code> and hands it the exact same <code>NewTask</code>. A value the
          form accepts is a value the API accepts, because the same object decides both. The component
          imports the schema file, never the controller.
        </p>
        <Code file='frontend/NewTaskForm.tsx' lang='tsx'>{`import { JSX, FormEvent, useState } from 'react'
import { useService } from '@stone-js/use-react'
import { Validator } from '@stone-js/validation'
import { NewTask, Task } from '../app/schemas'

export function NewTaskForm ({ onCreated }: { onCreated?: (task: Task) => void }): JSX.Element {
  const validator = useService<Validator>('validator')
  const [errors, setErrors] = useState<Record<string, string>>({})

  const submit = async (values: unknown): Promise<boolean> => {
    const result = validator.validate(NewTask, values)   // never throws: inspect result.success

    if (!result.success) {
      // On the form an issue's path is the field name (title); the API prefixes it with its source (body.title).
      setErrors(Object.fromEntries(result.issues.map(({ path, message }) => [path.join('.'), message])))
      return false
    }

    setErrors({})

    try {
      const response = await fetch('/tasks', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(result.value)
      })

      if (!response.ok) {
        setErrors({ form: 'The server refused the task.' })
        return false
      }

      onCreated?.(await response.json() as Task)
      return true
    } catch {
      setErrors({ form: 'The server could not be reached.' })
      return false
    }
  }

  const onSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    const form = event.currentTarget
    void submit(Object.fromEntries(new FormData(form))).then((created) => { if (created) form.reset() })
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <label htmlFor='title'>New task</label>
      <input id='title' name='title' aria-invalid={errors.title !== undefined} />
      {errors.title !== undefined && <p role='alert'>{errors.title}</p>}
      {errors.form !== undefined && <p role='alert'>{errors.form}</p>}
      <button type='submit'>Add task</button>
    </form>
  )
}`}</Code>
        <p>
          The result is <code>{'{ success: true, value }'}</code> or
          {' '}<code>{'{ success: false, issues }'}</code>, where each issue is a <code>path</code> and a
          {' '}<code>message</code>. That shape is the same whichever schema library you use, so the form
          code does not change if the schema does. A schema that is only used in the browser can call
          its own library directly (<code>NewTask.safeParse(values)</code> for Zod), but going through
          the service gives you one result shape on both sides.
        </p>
        <p>
          The form sits in <code>frontend/</code>, outside <code>app/</code> on purpose: it is not part
          of the API build, and it reaches the schema only through the file that holds it. The starter
          ships the component and not a page around it, because on 0.8.20 an application that also
          enables <code>@UseReact()</code> answers every error response, this <code>422</code>{' '}
          included, with the HTML error page instead of the JSON. So the API stays a service, and the
          form is a component you mount in your React application, which calls it: add{' '}
          <code>@Validation()</code> to that application so <code>useService(&apos;validator&apos;)</code>{' '}
          resolves, share <code>app/schemas.ts</code> with it (a copy or a workspace package: it is a
          plain value), and serve both from one origin or put a proxy in front.
        </p>

        <h2>A precise failure, in one handler</h2>
        <p>
          A failed check throws a <code>ValidationError</code> that lists every issue at once, not just
          the first. The error knows nothing about HTTP, so the application decides what it means. One
          error handler turns it into a <code>422</code> with the issues keyed by field:
        </p>
        <Code file='app/ValidationErrorHandler.ts'>{`import { ValidationError } from '@stone-js/validation'
import { ErrorHandler, IErrorHandler, Promiseable } from '@stone-js/core'
import { HTTP_UNPROCESSABLE_ENTITY, IncomingHttpEvent } from '@stone-js/http-core'

@ErrorHandler({ error: ['ValidationError'] })
export class ValidationErrorHandler implements IErrorHandler<IncomingHttpEvent> {
  handle (error: ValidationError, _event: IncomingHttpEvent): Promiseable<unknown> {
    return {
      statusCode: HTTP_UNPROCESSABLE_ENTITY,
      content: {
        message: 'The given data failed validation.',
        errors: error.toIssuesRecord()
      }
    }
  }
}`}</Code>
        <p>
          Now <code>POST /tasks</code> with <code>{'{ "title": 5, "done": "yes" }'}</code> answers
          {' '}<code>422</code> and tells the client everything that is wrong in one response:
        </p>
        <Code file='response' lang='json'>{`{
  "message": "The given data failed validation.",
  "errors": {
    "body.title": ["Invalid input: expected string, received number"],
    "body.done": ["Invalid input: expected boolean, received string"]
  }
}`}</Code>
        <p>
          The messages come from the schema library, so they read as that library words them. The API
          prefixes each key with the source it came from (<code>body.title</code>); on the form the
          same issue has the path <code>title</code>, because the form validates the values directly.
        </p>

        <h2>What this does not do</h2>
        <ul>
          <li><strong>The form check is a convenience, the route is the guard.</strong> Anyone can send a request without going through your form, so the API never relies on the client having validated.</li>
          <li><strong>Validation is synchronous.</strong> A schema with an async rule is refused with a <code>ValidationError</code>. A check that needs a lookup, such as whether a title is already taken, belongs in your service.</li>
          <li><strong>It checks shape, not meaning.</strong> The schema says a title is a string of 1 to 120 characters; whether the user may create the task is a different question for a different layer.</li>
          <li><strong>It renders nothing.</strong> You decide how issues appear in the form; the module gives you the paths and the messages.</li>
        </ul>

        <h2>Why it matters</h2>
        <ul>
          <li><strong>Drift has nowhere to start.</strong> There is one schema, not two, so the form and the API cannot disagree about what is valid.</li>
          <li><strong>No lock-in.</strong> Validation speaks the Standard Schema interface, so Zod and Valibot work as they are, and the code around them does not change.</li>
          <li><strong>The boundary stays a boundary.</strong> Malformed input is rejected at the edge, and the domain keeps its assumption that inputs are clean.</li>
        </ul>

        <p>
          The takeaway: write the shape once in a file both sides import, put it on the route, register
          one handler for <code>ValidationError</code>, and call the same schema from the form. The{' '}
          <code>isomorphic-validation</code> starter below is this article as a running app: the API in{' '}
          <code>app/</code>, the form in <code>frontend/</code>, and tests that send real events to the
          real application and render the form in a DOM wired to it. The full
          API, including schema classes registered by name and the other places a schema can be
          declared, is in
          {' '}<StoneLink to='/docs/extensions/validation'>Validation</StoneLink>; turning an error into a
          response is covered in
          {' '}<StoneLink to='/docs/essentials/errors'>Error handling</StoneLink>. The same schemas also
          feed <StoneLink to='/docs/extensions/openapi'>OpenAPI</StoneLink>, so the public contract
          cannot drift from what you validate either.
        </p>
      </ArticleLayout>
    )
  }
}

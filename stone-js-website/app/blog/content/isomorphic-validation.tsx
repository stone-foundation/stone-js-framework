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
export type NewTaskInput = z.infer<typeof NewTask>`}</Code>

        <h2>Guard the route</h2>
        <p>
          Enable the module once, on the application. After that a route states what it accepts in its
          own options, next to the path it belongs to.
        </p>
        <Code file='app/Application.ts'>{`import { StoneApp } from '@stone-js/core'
import { Routing } from '@stone-js/router'
import { Validation } from '@stone-js/validation'
import { NodeHttp } from '@stone-js/node-http-adapter'

@Validation()
@Routing()
@NodeHttp({ default: true })
@StoneApp({ name: 'Tasks' })
export class Application {}`}</Code>
        <Code file='app/TaskController.ts'>{`import { NewTask, NewTaskInput } from './schemas'
import { EventHandler, Post } from '@stone-js/router'
import { IncomingHttpEvent, JsonHttpResponse } from '@stone-js/http-core'

@EventHandler('/tasks')
export class TaskController {
  @Post('/', { validation: NewTask })         // one schema means the body
  @JsonHttpResponse(201)
  create (event: IncomingHttpEvent) {
    // Reached only if the body matched NewTask. This is the parsed value, not the raw body.
    const task = event.getMetadataValue<NewTaskInput>('validatedBody') as NewTaskInput
    return { id: crypto.randomUUID(), ...task }   // store it with a service of your own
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

        <h2>Reuse it in the form</h2>
        <p>
          Enabling the module also registers the <code>validator</code> service, so a component resolves
          it with <code>useService</code> and hands it the exact same <code>NewTask</code>. A value the
          form accepts is a value the API accepts, because the same object decides both.
        </p>
        <Code file='app/pages/NewTaskForm.tsx' lang='tsx'>{`import { useState } from 'react'
import { useService } from '@stone-js/use-react'
import { Validator } from '@stone-js/validation'
import { NewTask } from '../schemas'

export function NewTaskForm () {
  const validator = useService<Validator>('validator')
  const [errors, setErrors] = useState<Record<string, string>>({})

  const submit = async (values: unknown): Promise<void> => {
    const result = validator.validate(NewTask, values)   // never throws: inspect result.success

    if (!result.success) {
      setErrors(Object.fromEntries(result.issues.map(({ path, message }) => [path.join('.'), message])))
      return
    }

    setErrors({})
    await fetch('/tasks', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(result.value) })
  }

  return (
    <form onSubmit={(event) => { event.preventDefault(); void submit(Object.fromEntries(new FormData(event.currentTarget))) }}>
      <input name='title' />
      {errors.title !== undefined && <p role='alert'>{errors.title}</p>}
      <button>Add task</button>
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

        <h2>A precise failure, in one handler</h2>
        <p>
          A failed check throws a <code>ValidationError</code> that lists every issue at once, not just
          the first. The error knows nothing about HTTP, so the application decides what it means. One
          error handler turns it into a <code>422</code> with the issues keyed by field:
        </p>
        <Code file='app/ValidationErrorHandler.ts'>{`import { ValidationError } from '@stone-js/validation'
import { ErrorHandler, IErrorHandler } from '@stone-js/core'
import { IncomingHttpEvent } from '@stone-js/http-core'

@ErrorHandler({ error: ['ValidationError'] })
export class ValidationErrorHandler implements IErrorHandler<IncomingHttpEvent> {
  handle (error: ValidationError) {
    return {
      statusCode: 422,
      content: { message: error.message, errors: error.toIssuesRecord() }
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
          one handler for <code>ValidationError</code>, and call the same schema from the form. The full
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

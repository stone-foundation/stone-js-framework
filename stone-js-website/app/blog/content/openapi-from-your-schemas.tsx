import { JSX } from 'react'
import { Code } from '../../docs/components/Code'
import { Diagram } from '../components/Diagram'
import { ArticleLayout, articleHead } from '../ArticleLayout'
import { HeadContext, IPage, Page, ReactIncomingEvent, StoneLink } from '@stone-js/use-react'

const SLUG = 'openapi-from-your-schemas'

/**
 * Blog: A public API contract, generated from the schemas you already write (@stone-js/openapi).
 */
@Page(`/blog/${SLUG}`, { layout: 'site' })
export class OpenApiFromYourSchemas implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return articleHead(SLUG)
  }

  render (): JSX.Element {
    return (
      <ArticleLayout slug={SLUG}>
        <p className='doc-lead'>
          A public API deserves a public contract. So a team writes an OpenAPI document, and the day
          after, the code moves and the document does not. In Stone.js you do not write it. Each route
          already says what it accepts and what it answers, and the contract is read off those
          declarations.
        </p>

        <h2>Two descriptions cannot stay in sync</h2>
        <p>
          A spec kept next to the code is a second description of the same API, and a standing job to
          keep the two equal. Nobody does that job forever: the spec goes stale, consumers trust it
          less, and it ends up describing an API that no longer exists. The fix is to keep one
          description, the code, and generate the other. You have already written most of it: a route
          declares its path, a validation schema what it accepts, a resource what leaves.
        </p>

        <Diagram
          caption='What each route declares is read when the document is requested. One source, generated, never a second copy to maintain.'
          nodes={[
            { label: 'Routes and schemas', sub: 'what you declared', kind: 'domain' },
            { label: 'OpenApiGenerator', sub: 'read per request', kind: 'context' },
            { label: '/openapi.json', sub: 'and /docs', kind: 'store' }
          ]}
        />

        <h2>Declare the route once</h2>
        <p>
          One endpoint of a Tasks API, with nothing OpenAPI-specific in it. The route names the schema
          that guards its body and the resource that shapes its answer, and the handler says it answers{' '}
          <code>201</code>. The schemas live in one file, because the code and the contract both read
          them.
        </p>
        <Code file='app/schemas.ts'>{`import { z } from 'zod'

export const NewTask = z.object({ title: z.string().min(1).max(120) })
export type NewTaskInput = z.infer<typeof NewTask>

// What a rejected request answers: sent by the error handler, documented as the 422.
export const ValidationFailure = z.object({
  message: z.string(),
  errors: z.record(z.string(), z.array(z.string()))
})
export type ValidationFailureBody = z.infer<typeof ValidationFailure>`}</Code>
        <Code file='app/TaskResource.ts'>{`import { z } from 'zod'
import { ApiResource, Resource, ResourceSchema } from '@stone-js/resources'

@ApiResource('task')
export class TaskResource extends Resource {
  schema (): ResourceSchema {
    return z.object({ id: z.string(), title: z.string(), done: z.boolean() })
  }
}`}</Code>
        <Code file='app/Task.ts'>{`import { randomUUID } from 'node:crypto'
import { NewTaskInput } from './schemas'

export interface Task { id: string, title: string, done: boolean, createdAt: string }

export function createTask ({ title }: NewTaskInput): Task {
  return { id: randomUUID(), title, done: false, createdAt: new Date().toISOString() }
}`}</Code>
        <Code file='app/TaskController.ts'>{`import { Task, createTask } from './Task'
import { EventHandler, Post } from '@stone-js/router'
import { IncomingHttpEvent, JsonHttpResponse } from '@stone-js/http-core'
import { NewTask, NewTaskInput, ValidationFailure } from './schemas'

@EventHandler('/tasks')
export class TaskController {
  @Post('/', {
    name: 'tasks.create',
    validation: { body: NewTask },
    resource: 'task',
    contract: {
      summary: 'Create a task',
      tags: ['tasks'],
      responses: { 422: { description: 'The body failed validation.', schema: ValidationFailure } }
    }
  })
  @JsonHttpResponse(201)
  create (event: IncomingHttpEvent): Task {
    const input = event.getMetadataValue<NewTaskInput>('validatedBody') as NewTaskInput
    return createTask(input) // persist it in your own store here
  }
}`}</Code>
        <p>
          <code>validation</code> maps a source (<code>body</code>, <code>query</code>,{' '}
          <code>params</code>) to a schema. The validation module enforces it before the handler runs,
          sets <code>validatedBody</code> once it passed, and the contract reads the same declaration.{' '}
          <code>@Validate()</code> on the handler is the equivalent form. <code>createTask</code> is
          pure, and the domain task it builds carries a <code>createdAt</code> that the resource does
          not describe, so it never leaves the API.
        </p>
        <p>
          A failed check throws a <code>ValidationError</code>, and the validation module says nothing
          about HTTP: the status is your application's call, stated once in an error handler. Without
          one, 0.8.20 answers <code>500</code>. This handler sends the <code>422</code> that the
          contract above advertises (see{' '}
          <StoneLink to='/docs/extensions/validation'>Validation</StoneLink>).
        </p>
        <Code file='app/ValidationErrorHandler.ts'>{`import { ValidationError } from '@stone-js/validation'
import { ErrorHandler, IErrorHandler, Promiseable } from '@stone-js/core'
import { HTTP_UNPROCESSABLE_ENTITY, IncomingHttpEvent } from '@stone-js/http-core'
import { ValidationFailureBody } from './schemas'

@ErrorHandler({ error: ['ValidationError'] })
export class ValidationErrorHandler implements IErrorHandler<IncomingHttpEvent> {
  handle (error: ValidationError, _event: IncomingHttpEvent): Promiseable<unknown> {
    const content: ValidationFailureBody = {
      message: 'The given data failed validation.',
      errors: error.toIssuesRecord()
    }
    return { statusCode: HTTP_UNPROCESSABLE_ENTITY, content }
  }
}`}</Code>

        <h2>Turn the contract on</h2>
        <p>
          <code>@OpenApi()</code> publishes it. It reads the routing table, so it needs{' '}
          <code>@Routing()</code>. <code>@Validation()</code> is what makes <code>validation</code>{' '}
          run: without it the contract would list the schema and nothing would enforce it.{' '}
          <code>@NodeConsole()</code> is only there for the export command further down.
        </p>
        <Code file='app/Application.ts'>{`import { OpenApi } from '@stone-js/openapi'
import { Routing } from '@stone-js/router'
import { StoneApp, LogLevel } from '@stone-js/core'
import { Validation } from '@stone-js/validation'
import { NodeConsole } from '@stone-js/node-cli-adapter'
import { NodeHttp } from '@stone-js/node-http-adapter'

@OpenApi({
  info: {
    title: 'Tasks API',
    version: '1.0.0',
    description: 'A tiny task API whose contract is generated from the declarations its routes already carry.'
  }
})
@Validation()
@Routing()
@NodeConsole()
@NodeHttp({ default: true })
@StoneApp({ name: 'OpenApiContract', logger: { level: LogLevel.INFO } })
export class Application {}`}</Code>
        <p>
          Run it (<code>stone dev</code>, on port 8080 or <code>PORT</code>). <code>/docs</code> is a
          Swagger UI page, and <code>/openapi.json</code> is the document it loads, the same one a tool
          or an agent can fetch. For <code>POST /tasks</code> it says this (abridged):
        </p>
        <Code file='GET /openapi.json' lang='json'>{`{
  "openapi": "3.0.3",
  "info": { "title": "Tasks API", "version": "1.0.0" },
  "paths": {
    "/tasks": {
      "post": {
        "summary": "Create a task",
        "tags": ["tasks"],
        "operationId": "tasks.create",
        "requestBody": {
          "required": true,
          "content": { "application/json": { "schema": {
            "type": "object",
            "properties": { "title": { "type": "string", "minLength": 1, "maxLength": 120 } },
            "required": ["title"]
          } } }
        },
        "responses": {
          "201": {
            "description": "The resource, as published by its schema.",
            "content": { "application/json": { "schema": {
              "type": "object",
              "properties": { "id": { "type": "string" }, "title": { "type": "string" }, "done": { "type": "boolean" } },
              "required": ["id", "title", "done"],
              "additionalProperties": false
            } } }
          },
          "422": {
            "description": "The body failed validation.",
            "content": { "application/json": { "schema": {
              "type": "object",
              "properties": {
                "message": { "type": "string" },
                "errors": { "type": "object", "additionalProperties": { "type": "array", "items": { "type": "string" } } }
              },
              "required": ["message", "errors"],
              "additionalProperties": false
            } } }
          }
        }
      }
    }
  }
}`}</Code>

        <h2>What is derived, and what you still say</h2>
        <ul>
          <li><strong>From the router:</strong> paths, methods, path parameters (<code>:id</code> is published as <code>{'{id}'}</code>) and the route <code>name</code> as operation id.</li>
          <li><strong>From the declarations:</strong> the request from <code>validation</code> (a <code>query</code> schema becomes query parameters), the response and its status from <code>resource</code> (or <code>@Returns()</code>) and the response decorator, protection from <code>auth</code> or <code>@Protect()</code>. A route with no resource is published as a plain <code>200</code>.</li>
          <li><strong>What it cannot know</strong> goes under <code>contract</code> on the route: a summary, tags, extra responses. What you write there wins, and <code>contract: false</code> keeps an endpoint out.</li>
        </ul>

        <h2>Serve it your way</h2>
        <p>
          The defaults are <code>/openapi.json</code> and <code>/docs</code>. Under{' '}
          <code>stone.openapi</code>, <code>specPath</code> and <code>docsPath</code> move them, and{' '}
          <code>docsPath: false</code> serves the JSON alone. To assemble the document yourself, build it
          with <code>OpenApiGenerator</code> and hand it to <code>stone.openapi.document</code>.
        </p>
        <p>
          The server URL in the document is the host that answered, and on a local run that is{' '}
          <code>http://localhost</code> without the port. Declare <code>servers</code> when clients
          should call another address (a proxy, a gateway stage, a local port). The starter does it from
          the environment: <code>PUBLIC_URL</code> when set, else <code>localhost</code> on{' '}
          <code>PORT</code> (8080 by default).
        </p>
        <Code file='app/configurations/OpenApiConfiguration.ts'>{`import { getString } from '@stone-js/env'
import { Configuration, IBlueprint, IConfiguration } from '@stone-js/core'

@Configuration()
export class OpenApiConfiguration implements IConfiguration {
  configure (blueprint: IBlueprint): void {
    const url = getString('PUBLIC_URL', \`http://localhost:\${getString('PORT', '8080')}\`)

    blueprint.set('stone.openapi.servers', [{ url, description: 'Where clients call this API' }])
  }
}`}</Code>
        <p>
          To review contract changes in a pull request, <code>npm run openapi</code> (that is,{' '}
          <code>stone openapi export -o openapi.json</code>) writes the document to a file, with the
          Node console adapter on the app (see{' '}
          <StoneLink to='/docs/adapters/node-cli'>Node CLI</StoneLink>). The starter commits that file,
          and a test fails until it is regenerated, so a change to the public contract shows up as a
          diff.
        </p>

        <h2>What this does not do</h2>
        <ul>
          <li><strong>It does not derive error responses.</strong> State them under <code>contract.responses</code>. A resource describes one item, so state a list as an array there too.</li>
          <li><strong>Not every validator converts.</strong> Zod 3 and 4, and any schema exposing <code>toJSONSchema()</code>, are converted, and a plain JSON Schema passes through. Valibot is not converted, and its schema object would be embedded as is: describe its payload as JSON Schema under <code>contract.request</code>, which wins over what <code>validation</code> says.</li>
          <li><strong>It publishes OpenAPI 3.0.3.</strong> A protected route names a <code>bearerAuth</code> scheme (<code>securityScheme</code> renames it) that the document does not define.</li>
          <li><strong>It lists its own routes.</strong> <code>/openapi.json</code> and <code>/docs</code> appear in <code>paths</code>, and every <code>GET</code> is also published as <code>HEAD</code> with the same <code>operationId</code>, which the OpenAPI specification does not allow (an operation id must be unique).</li>
          <li><strong>The explorer comes from a CDN.</strong> <code>/docs</code> loads Swagger UI from unpkg, so it needs outbound network access.</li>
        </ul>

        <h2>Why it matters</h2>
        <ul>
          <li><strong>What the router knows cannot drift.</strong> It is read from the declarations that run, so it is true by construction. Only the lines under <code>contract</code> can go stale.</li>
          <li><strong>You maintain declarations, not a spec.</strong> Add a route or tighten a schema and the document follows on the next request.</li>
          <li><strong>One contract, two readers.</strong> People get Swagger UI, machines and agents get the JSON.</li>
        </ul>

        <p>
          Everything here is detailed in <StoneLink to='/docs/extensions/openapi'>OpenAPI</StoneLink>,
          with the schemas in <StoneLink to='/docs/extensions/validation'>Validation</StoneLink> and the
          responses in <StoneLink to='/docs/extensions/resources'>Resources</StoneLink>. The{' '}
          <code>openapi-contract</code> starter below is this article as a running app: the code above,
          tests that boot it and check the document against the answers it gives, and a committed{' '}
          <code>openapi.json</code> to review.
        </p>
      </ArticleLayout>
    )
  }
}

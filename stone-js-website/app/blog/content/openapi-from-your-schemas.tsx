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
          <code>201</code>.
        </p>
        <Code file='app/TaskResource.ts'>{`import { z } from 'zod'
import { ApiResource, Resource } from '@stone-js/resources'

@ApiResource('task')
export class TaskResource extends Resource {
  schema () {
    return z.object({ id: z.string(), title: z.string(), done: z.boolean() })
  }
}`}</Code>
        <Code file='app/TaskController.ts'>{`import { z } from 'zod'
import { randomUUID } from 'node:crypto'
import { EventHandler, Post } from '@stone-js/router'
import { IncomingHttpEvent, JsonHttpResponse } from '@stone-js/http-core'

export const NewTask = z.object({ title: z.string().min(1).max(120) })

@EventHandler('/tasks')
export class TaskController {
  @Post('/', {
    name: 'tasks.create',
    validation: { body: NewTask },
    resource: 'task',
    contract: { summary: 'Create a task', tags: ['tasks'] }
  })
  @JsonHttpResponse(201)
  create (event: IncomingHttpEvent) {
    const { title } = event.getMetadataValue<{ title: string }>('validatedBody')!
    return { id: randomUUID(), title, done: false }   // persist it in your own store
  }
}`}</Code>
        <p>
          <code>validation</code> maps a source (<code>body</code>, <code>query</code>,{' '}
          <code>params</code>) to a schema. The validation module enforces it before the handler runs,
          and the contract reads the same declaration. <code>@Validate()</code> on the handler is the
          equivalent form. A failed check throws a <code>ValidationError</code>, and the status it
          answers is your error handler's call (see{' '}
          <StoneLink to='/docs/extensions/validation'>Validation</StoneLink>).
        </p>

        <h2>Turn the contract on</h2>
        <p>
          <code>@OpenApi()</code> publishes it. It reads the routing table, so it needs{' '}
          <code>@Routing()</code>. <code>@Validation()</code> is what makes <code>validation</code>{' '}
          run: without it the contract would list the schema and nothing would enforce it.
        </p>
        <Code file='app/Application.ts'>{`import { StoneApp } from '@stone-js/core'
import { Routing } from '@stone-js/router'
import { OpenApi } from '@stone-js/openapi'
import { Validation } from '@stone-js/validation'
import { NodeHttp } from '@stone-js/node-http-adapter'

@OpenApi({ info: { title: 'Tasks API', version: '1.0.0' } })
@Validation()
@Routing()
@NodeHttp({ default: true })
@StoneApp({ name: 'tasks' })
export class Application {}`}</Code>
        <p>
          Run it. <code>/docs</code> is a Swagger UI page, and <code>/openapi.json</code> is the
          document it loads, the same one a tool or an agent can fetch. For <code>POST /tasks</code> it
          says this (abridged):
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
          <code>docsPath: false</code> serves the JSON alone. The server URL in the document is the host
          that answered, so declare <code>servers</code> when clients should call another address (a
          proxy, a gateway stage, a local port). To assemble the document yourself, build it with{' '}
          <code>OpenApiGenerator</code> and hand it to <code>stone.openapi.document</code>. To review
          contract changes in a pull request, <code>stone openapi export -o openapi.json</code> writes
          it to a file, with the Node console adapter on the app (see{' '}
          <StoneLink to='/docs/adapters/node-cli'>Node CLI</StoneLink>).
        </p>

        <h2>What this does not do</h2>
        <ul>
          <li><strong>It does not derive error responses.</strong> State them under <code>contract.responses</code>. A resource describes one item, so state a list as an array there too.</li>
          <li><strong>Not every validator converts.</strong> Zod 3 and 4, and any schema exposing <code>toJSONSchema()</code>, are converted, and a plain JSON Schema passes through. Valibot is not: describe its payload as JSON Schema under <code>contract.request</code>.</li>
          <li><strong>It publishes OpenAPI 3.0.3.</strong> A protected route names a <code>bearerAuth</code> scheme (<code>securityScheme</code> renames it) that the document does not define.</li>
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
          <code>openapi-contract</code> starter below shows the explicit form: it builds the document
          with <code>OpenApiGenerator</code> and serves it itself.
        </p>
      </ArticleLayout>
    )
  }
}

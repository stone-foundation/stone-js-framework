# The code of the example

The application of `stone-js-spec-driven`: `specs/001-create-task.md` implemented. The schema and the
acceptance tests are in the skill; this is the rest. Each comment says which part of the spec a line
serves.

The application class activates the modules the feature needs: `@Validation()` (without it the route
option `validation` is ignored without a word), `@Routing()`, an adapter, and `@OpenApi()` to serve the
contract at `/openapi.json`.

```ts recipe=spec-driven-app file=app/Application.ts
import { StoneApp } from '@stone-js/core'
import { OpenApi } from '@stone-js/openapi'
import { Routing } from '@stone-js/router'
import { Validation } from '@stone-js/validation'
import { NodeHttp } from '@stone-js/node-http-adapter'

@NodeHttp()
@OpenApi({ info: { title: 'Tasks', version: '1.0.0' } })
@Validation()
@Routing()
@StoneApp({ name: 'tasks' })
export class Application {}
```

The service keeps nothing between two events. The container is rebuilt for each one, so a field here
would be lost on the next request.

```ts recipe=spec-driven-app file=app/TaskService.ts
import { randomUUID } from 'node:crypto'
import { Service } from '@stone-js/core'
import { NewTaskInput } from './schemas/NewTask'

@Service({ alias: 'tasks' })
export class TaskService {
  // The id is the only thing the system adds (AC-3), and a new task is never done (AC-1).
  create (input: NewTaskInput): { id: string, title: string, done: boolean } {
    return { id: randomUUID(), title: input.title, done: false }
  }
}
```

The error handler is the "refused" row of the spec, written down instead of left to a default.

```ts recipe=spec-driven-app file=app/ValidationErrorHandler.ts
import { ErrorHandler } from '@stone-js/core'
import { jsonHttpResponse } from '@stone-js/http-core'
import { ValidationError } from '@stone-js/validation'

// 422, with the reasons keyed by place (`body.title`): AC-4.
@ErrorHandler({ error: 'ValidationError' })
export class ValidationErrorHandler {
  handle (error: ValidationError) {
    return jsonHttpResponse({ message: error.message, errors: error.toIssuesRecord() }, 422)
  }
}
```

The controller destructures the container, declares validation with the route option, and reads the
parsed value, not the raw body.

```ts recipe=spec-driven-app file=app/TaskController.ts
import { IncomingHttpEvent } from '@stone-js/http-core'
import { EventHandler, Post } from '@stone-js/router'
import { Task } from './schemas/Task'
import { NewTask, NewTaskInput } from './schemas/NewTask'
import { TaskService } from './TaskService'

@EventHandler('/tasks')
export class TaskController {
  private readonly tasks: TaskService

  constructor ({ tasks }: { tasks: TaskService }) {
    this.tasks = tasks
  }

  // `contract` adds what the code cannot derive: the summary and the two answers of the spec.
  @Post('/', {
    name: 'tasks.create',
    validation: NewTask,
    response: { status: 201 },
    contract: {
      summary: 'Create a task',
      responses: {
        201: { description: 'The task, as the system will remember it.', schema: Task },
        422: { description: 'The request was refused. The reasons are listed per place.' }
      }
    }
  })
  create (event: IncomingHttpEvent) {
    // The parsed value, not the raw body: the keys the schema does not know are already gone (AC-3).
    return this.tasks.create(event.getMetadataValue<NewTaskInput>('validatedBody') as NewTaskInput)
  }
}
```

## The contract test

`specs/openapi.json` is generated on purpose and committed (`npm run contract:update`). This test
compares it with the contract the running application derives from its routes, schemas and `contract`
options, and never rewrites it.

```ts recipe=spec-driven-app file=tests/contract.spec.ts
import { readFileSync } from 'node:fs'
import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'

// `servers` is the host that answered the request: it differs between a test and a deployment.
const withoutServers = ({ servers, ...contract }: Record<string, unknown>): Record<string, unknown> => contract

it('the contract derived from the code equals the committed specs/openapi.json', async () => {
  const app = await createTestApp()
  const response = await app.send(makeIncomingHttpEvent({ url: '/openapi.json' }))
  const committed = JSON.parse(readFileSync('specs/openapi.json', 'utf8'))

  expect(
    withoutServers(response.json()),
    'The code and specs/openapi.json disagree. If the change is intended, run `npm run contract:update`, read the diff and commit it with the spec.'
  ).toEqual(withoutServers(committed))
})
```

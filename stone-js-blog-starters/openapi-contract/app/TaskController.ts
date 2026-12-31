import { Task, createTask } from './Task'
import { EventHandler, Post } from '@stone-js/router'
import { IncomingHttpEvent, JsonHttpResponse } from '@stone-js/http-core'
import { NewTask, NewTaskInput, ValidationFailure } from './schemas'

/**
 * TaskController
 *
 * One route, and everything the contract needs is declared on it, nothing OpenAPI-specific:
 *
 * - `validation` says what the body must be. The validation module enforces it before the handler
 *   runs, and the contract reads the same declaration.
 * - `resource` says what comes back (see TaskResource), and `@JsonHttpResponse(201)` the status.
 * - `contract` carries what the router cannot know: a summary, tags and the error response.
 */
@EventHandler('/tasks')
export class TaskController {
  @Post('/', {
    name: 'tasks.create',
    validation: { body: NewTask },
    resource: 'task',
    contract: {
      summary: 'Create a task',
      tags: ['tasks'],
      responses: {
        422: { description: 'The body failed validation.', schema: ValidationFailure }
      }
    }
  })
  @JsonHttpResponse(201)
  create (event: IncomingHttpEvent): Task {
    // The checked body, which the validation module sets once the schema passed. `event.get('body')`
    // would read the raw one, and a caller can also forge a key there through the query string.
    const input = event.getMetadataValue<NewTaskInput>('validatedBody') as NewTaskInput

    return createTask(input) // persist it in your own store here
  }
}

import { BadRequestError, IncomingHttpEvent, JsonHttpResponse } from '@stone-js/http-core'
import { EventHandler, Get, Post } from '@stone-js/router'
import { BlankTitleError, createTask, Task, TaskStatus, taskStatus } from './domain/task'

/**
 * TaskController
 *
 * The only code between the HTTP event and the domain, and it names no runtime: it imports the router
 * and the HTTP event type, never Node's `IncomingMessage`, a Lambda event or a Web `Request`. Each
 * adapter hands it the same `IncomingHttpEvent` and turns what it returns into its platform's
 * response, the `201` included.
 */
@EventHandler('/tasks')
export class TaskController {
  @Get('/:id')
  show (event: IncomingHttpEvent): TaskStatus {
    return taskStatus(event.getParam<string>('id', ''))
  }

  @Post('/')
  @JsonHttpResponse(201)
  create (event: IncomingHttpEvent): Task {
    const { title } = event.getBody<{ title?: unknown }>({})

    try {
      return createTask(typeof title === 'string' ? title : '')
    } catch (error) {
      // The domain says what is wrong in its own words, and this is where they become a 400.
      if (error instanceof BlankTitleError) { throw new BadRequestError(error.message) }
      throw error
    }
  }
}

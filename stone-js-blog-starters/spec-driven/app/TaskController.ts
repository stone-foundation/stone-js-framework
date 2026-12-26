import { TaskService } from './TaskService'
import { Task } from './schemas/Task'
import { NewTask, NewTaskInput } from './schemas/NewTask'
import { ValidationProblem } from './schemas/ValidationProblem'
import { EventHandler, Post } from '@stone-js/router'
import { IncomingHttpEvent, JsonHttpResponse } from '@stone-js/http-core'

export interface TaskControllerOptions {
  taskService: TaskService
}

/**
 * TaskController
 *
 * `specs/001-create-task.md`, as a route. The `validation` option runs `NewTask` before the handler,
 * so the handler only runs for a body the spec accepts. The `contract` option adds what the code
 * cannot derive on its own: the summary and the two answers of the spec (`201` and `422`).
 */
@EventHandler('/tasks')
export class TaskController {
  private readonly taskService: TaskService

  constructor ({ taskService }: TaskControllerOptions) {
    this.taskService = taskService
  }

  @Post('/', {
    name: 'tasks.create',
    validation: NewTask,
    contract: {
      summary: 'Create a task',
      tags: ['tasks'],
      responses: {
        201: { description: 'The task, as the system will remember it.', schema: Task },
        422: { description: 'The request was refused. The reasons are listed per place.', schema: ValidationProblem }
      }
    }
  })
  @JsonHttpResponse(201)
  create (event: IncomingHttpEvent): unknown {
    // The parsed value, not the raw body: unknown keys are already gone.
    const input = event.getMetadataValue<NewTaskInput>('validatedBody') as NewTaskInput
    return this.taskService.create(input)
  }
}

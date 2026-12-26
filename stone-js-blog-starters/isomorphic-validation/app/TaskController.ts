import { TaskStore } from './TaskStore'
import { EventHandler, Get, Post } from '@stone-js/router'
import { IncomingHttpEvent, JsonHttpResponse } from '@stone-js/http-core'
import { NewTask, NewTaskInput, Task } from './schemas'

export interface TaskControllerOptions {
  taskStore: TaskStore
}

/**
 * TaskController
 *
 * The create route states what it accepts in its own options: `{ validation: NewTask }`. The
 * `@Validation()` module on the application checks the body against that schema before `create`
 * runs, so a malformed body is refused (see ValidationErrorHandler) and the handler can trust its
 * input.
 */
@EventHandler('/tasks')
export class TaskController {
  private readonly taskStore: TaskStore

  constructor ({ taskStore }: TaskControllerOptions) {
    this.taskStore = taskStore
  }

  @Get('/')
  @JsonHttpResponse(200)
  list (): Task[] {
    return this.taskStore.all()
  }

  @Post('/', { validation: NewTask })
  @JsonHttpResponse(201)
  create (event: IncomingHttpEvent): Task {
    // The parsed value the module computed: keys the schema does not declare are already stripped.
    // Never `event.get('validatedBody')`: `get` looks at the request data first, which a client controls.
    return this.taskStore.add(event.getMetadataValue<NewTaskInput>('validatedBody') as NewTaskInput)
  }
}

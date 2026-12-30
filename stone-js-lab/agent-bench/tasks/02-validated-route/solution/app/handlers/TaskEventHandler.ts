import { z } from 'zod'
import { EventHandler, Get, Post } from '@stone-js/router'
import { IncomingHttpEvent, JsonHttpResponse } from '@stone-js/http-core'
import { NewTaskInput, Task, TaskService } from '../services/TaskService'

export interface TaskEventHandlerOptions {
  taskService: TaskService
}

const NewTask = z.object({
  title: z.string().min(1).max(80),
  priority: z.number().int().min(1).max(5).default(3)
})

@EventHandler('/tasks')
export class TaskEventHandler {
  private readonly taskService: TaskService

  constructor ({ taskService }: TaskEventHandlerOptions) {
    this.taskService = taskService
  }

  @Get('/')
  list (): Task[] {
    return this.taskService.list()
  }

  @Post('/', { validation: NewTask })
  @JsonHttpResponse(201)
  create (event: IncomingHttpEvent): Task {
    // What the schema accepted, with its default applied, never the raw request data.
    return this.taskService.create(event.getMetadataValue<NewTaskInput>('validatedBody') as NewTaskInput)
  }
}

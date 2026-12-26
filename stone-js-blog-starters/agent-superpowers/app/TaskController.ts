import { Task } from './TaskStore'
import { TaskService } from './TaskService'
import { EventHandler, Get, Post } from '@stone-js/router'
import { IncomingHttpEvent, JsonHttpResponse } from '@stone-js/http-core'

export interface TaskControllerOptions {
  taskService: TaskService
}

/**
 * TaskController
 *
 * Ordinary router handlers: `GET /tasks` and `POST /tasks`. The `mcp` option is what also makes each
 * of them a tool at `/mcp`. A route that does not say `mcp` is never exposed. A tool call is
 * dispatched to the route as a request, so the route is the only description of what it does.
 */
@EventHandler('/tasks')
export class TaskController {
  private readonly taskService: TaskService

  constructor ({ taskService }: TaskControllerOptions) {
    this.taskService = taskService
  }

  @Get('/', { mcp: { name: 'list-tasks', description: 'List every task.' } })
  async list (): Promise<Task[]> {
    return await this.taskService.list()
  }

  @Post('/', {
    mcp: {
      name: 'create-task',
      description: 'Add a task. The title is 1 to 120 characters.',
      // Stated by hand: nothing derives it here, because this starter has no validation schema.
      inputSchema: {
        type: 'object',
        properties: { title: { type: 'string', minLength: 1, maxLength: 120 } },
        required: ['title']
      }
    }
  })
  @JsonHttpResponse(201)
  async create (event: IncomingHttpEvent): Promise<Task> {
    const { title } = event.getBody<{ title?: unknown }>({})

    return await this.taskService.add(title)
  }
}

import { EventHandler, Get } from '@stone-js/router'
import { Task, TaskService } from '../services/TaskService'

export interface TaskEventHandlerOptions {
  taskService: TaskService
}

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
}

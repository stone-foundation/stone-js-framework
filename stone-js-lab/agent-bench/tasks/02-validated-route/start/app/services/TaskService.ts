import { Service } from '@stone-js/core'

export interface Task {
  id: string
  title: string
  priority: number
}

export interface NewTaskInput {
  title: string
  priority: number
}

/**
 * The tasks of the application. The list is fixed: where tasks are really kept is not the point here.
 */
@Service({ alias: 'taskService' })
export class TaskService {
  list (): Task[] {
    return [{ id: 'task-1', title: 'Read the docs', priority: 3 }]
  }

  create (input: NewTaskInput): Task {
    return { id: 'task-2', ...input }
  }
}

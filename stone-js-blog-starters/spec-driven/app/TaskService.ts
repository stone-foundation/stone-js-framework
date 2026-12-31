import { randomUUID } from 'node:crypto'
import { Service } from '@stone-js/core'
import { createTask } from './domain/task'
import { NewTaskInput } from './schemas/NewTask'
import { TaskView } from './schemas/Task'

/**
 * TaskService
 *
 * The only thing this service adds to the pure domain is where the identifier comes from (AC-8).
 * It keeps nothing between two events: Stone.js rebuilds the container for every event, so a field
 * here would be lost on the next request. Anything that must outlive a request (the tasks
 * themselves, one day) belongs to a store the application chooses.
 */
@Service({ alias: 'taskService' })
export class TaskService {
  create (input: NewTaskInput): TaskView {
    return createTask(input, randomUUID())
  }
}

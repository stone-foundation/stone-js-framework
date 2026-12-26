import { Service } from '@stone-js/core'
import { NewTaskInput, Task } from './schemas'

/**
 * The tasks, kept in the memory of this Node process so the starter runs with nothing to provision.
 *
 * They live here, outside the class, on purpose. Stone.js keeps nothing between two events: the
 * container is rebuilt for each one, so a field on a service or a controller would be empty on the
 * next request. Whatever has to outlive an event belongs to a store the application chooses, and this
 * is that choice for a demo. It is lost when the process restarts and it is not shared between
 * instances. To keep tasks for real, replace the body of `add` and `all` with calls to your database;
 * the controller, the schema and the tests do not change.
 */
const rows: Task[] = []

/**
 * TaskStore
 *
 * The one place that knows where tasks are kept. Its `add` can assume its input is well-formed: the
 * route already refused anything that did not match `NewTask`.
 */
@Service({ alias: 'taskStore' })
export class TaskStore {
  add (input: NewTaskInput): Task {
    const task: Task = { id: rows.length + 1, title: input.title, done: input.done ?? false }
    rows.push(task)
    return task
  }

  all (): Task[] {
    return [...rows]
  }
}

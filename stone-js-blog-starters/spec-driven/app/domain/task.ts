import { NewTaskInput } from '../schemas/NewTask'
import { TaskView } from '../schemas/Task'

/**
 * The domain of "create a task": a pure function. The same input and the same id always give the
 * same task, it reads no clock, no store and no request, so it is called the same way from a route,
 * a test, a command or an agent tool.
 *
 * Validation already happened (the schema ran before the handler), so the input is trusted here.
 *
 * @param input - The parsed input.
 * @param id - The identifier the system assigned.
 * @returns The task. A new task is never done (AC-1, AC-3).
 */
export function createTask (input: NewTaskInput, id: string): TaskView {
  return { id, title: input.title, done: false }
}

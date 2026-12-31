import { Service } from '@stone-js/core'
import { Task, TaskStore } from './TaskStore'

/** The longest title a task may have. */
export const MAX_TITLE_LENGTH = 120

/**
 * A task was given a title the domain refuses.
 *
 * It declares `statusCode = 422`: a refusal written for a client. The MCP endpoint shows an agent
 * the words of an error that declares a client status, and answers any other failure with a generic
 * `The tool failed.` (what an unplanned error says can name a host or a credential).
 */
export class InvalidTaskTitleError extends Error {
  readonly statusCode = 422

  constructor () {
    super(`A task needs a title of 1 to ${MAX_TITLE_LENGTH} characters.`)
    this.name = 'InvalidTaskTitleError'
  }
}

export interface TaskServiceOptions {
  taskStore: TaskStore
}

/**
 * TaskService
 *
 * The domain: what a task is and which titles are acceptable. It knows nothing about HTTP, MCP or
 * where tasks are kept. It holds no state of its own, because the container builds a new one for
 * every event. The context (a REST call or an agent's tool call) reaches it, never the other way.
 */
@Service({ alias: 'taskService' })
export class TaskService {
  private readonly store: TaskStore

  constructor ({ taskStore }: TaskServiceOptions) {
    this.store = taskStore
  }

  async list (): Promise<Task[]> {
    return await this.store.all()
  }

  /**
   * @param title - What the caller sent. It is not trusted to be a string.
   * @throws {InvalidTaskTitleError} When the title is missing, blank or too long.
   */
  async add (title: unknown): Promise<Task> {
    const clean = typeof title === 'string' ? title.trim() : ''

    if (clean.length === 0 || clean.length > MAX_TITLE_LENGTH) {
      throw new InvalidTaskTitleError()
    }

    return await this.store.add(clean)
  }
}

import { randomUUID } from 'node:crypto'
import { NewTaskInput } from './schemas'

/** A task, as the domain knows it. */
export interface Task {
  id: string
  title: string
  done: boolean
  /** Internal: TaskResource does not publish it, so it never leaves the API. */
  createdAt: string
}

/**
 * Build a task from a validated input.
 *
 * Pure on purpose. This starter keeps nothing between requests: the framework does not hold state
 * between events, so where tasks are kept is a decision for your own store (a database, a cache
 * driver), not something a service could remember. Persist the result there, in the handler.
 *
 * @param input - The validated request body.
 * @returns The new task.
 */
export function createTask ({ title }: NewTaskInput): Task {
  return { id: randomUUID(), title, done: false, createdAt: new Date().toISOString() }
}

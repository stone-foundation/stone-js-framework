/**
 * The domain of the task API.
 *
 * Plain values in, plain values out. This file imports nothing, so it names no platform, no protocol
 * and no framework: a Node server, a Lambda function, an edge worker and a unit test all make the
 * same calls. A rule fixed here is fixed in every runtime, because no runtime has a copy of it.
 */

/** A task. */
export interface Task {
  id: string
  title: string
  done: boolean
}

/** What is known about a task from its id alone. */
export interface TaskStatus {
  id: string
  done: boolean
}

/** A task was asked for with no title to name it by. */
export class BlankTitleError extends Error {
  constructor () {
    super('A task needs a title.')
    this.name = 'BlankTitleError'
  }
}

/**
 * The id of a task: its title in lower case, the words joined by a dash.
 *
 * Any run of blanks between two words is one separator, and blanks at either end are dropped, so
 * `'  Write   the docs '` and `'Write the docs'` name the same task.
 *
 * @param title - The title, not blank.
 * @returns The id.
 */
export function idFromTitle (title: string): string {
  return title.trim().toLowerCase().split(/\s+/).join('-')
}

/**
 * A new task. It is never done.
 *
 * @param title - What the task is about.
 * @returns The task, named by its title.
 * @throws {BlankTitleError} When the title has nothing in it but blanks.
 */
export function createTask (title: string): Task {
  if (title.trim() === '') { throw new BlankTitleError() }

  return { id: idFromTitle(title), title: title.trim(), done: false }
}

/**
 * The status of the task with this id.
 *
 * Nothing is kept between two events, so there is no table to look in: a task is open until a store
 * you choose says otherwise. This stands in for that lookup.
 *
 * @param id - The id of the task.
 * @returns Its status.
 */
export function taskStatus (id: string): TaskStatus {
  return { id, done: false }
}

import { Service } from '@stone-js/core'

/** A stored task. */
export interface Task {
  id: number
  title: string
}

/**
 * TaskStore
 *
 * Where tasks live. The domain asks for this and never for a database, so the store is a choice the
 * application makes: bind your own under the `taskStore` alias and nothing else changes.
 */
export interface TaskStore {
  all: () => Promise<Task[]>
  add: (title: string) => Promise<Task>
}

/**
 * The tasks of this process.
 *
 * They live here, in the module, and not in the class below: the container is rebuilt for every
 * event, so a field on a service starts empty each time. Stone.js keeps nothing between events,
 * anything that must outlive one belongs to a store the application chooses.
 */
const rows: Task[] = []

/**
 * MemoryTaskStore
 *
 * The store this starter chooses: one array per process, lost on restart. It is enough to run the
 * example on a long-lived Node server. It is NOT shared between instances, and on a function
 * platform each warm container would have its own. Replace it with a database before you depend on
 * the data.
 */
@Service({ alias: 'taskStore' })
export class MemoryTaskStore implements TaskStore {
  async all (): Promise<Task[]> {
    return rows.map((task) => ({ ...task }))
  }

  async add (title: string): Promise<Task> {
    const task: Task = { id: rows.length + 1, title }
    rows.push(task)
    return { ...task }
  }
}

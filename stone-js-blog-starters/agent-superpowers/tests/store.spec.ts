import { Service } from '@stone-js/core'
import { createTestApp } from '@stone-js/testing'
import { Application } from '../app/Application'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { TaskController } from '../app/TaskController'
import { InvalidTaskTitleHandler } from '../app/InvalidTaskTitleHandler'
import { TaskService } from '../app/TaskService'
import type { Task, TaskStore } from '../app/TaskStore'

/**
 * The store is the one thing the application chooses, and it is chosen by alias.
 *
 * To run a different store, boot the app WITHOUT `MemoryTaskStore` and with a service registered
 * under the same `taskStore` alias. Nothing else changes: the controller and the service ask for
 * `taskStore` and get whatever answers to it. (The `bindings` option of `createTestApp` cannot do
 * this: the container resolves an alias before it looks at a binding, so a substitute bound under
 * the alias of a registered service is never used.)
 */
const added: string[] = []

@Service({ alias: 'taskStore' })
class RecordingStore implements TaskStore {
  async all (): Promise<Task[]> {
    return added.map((title, index) => ({ id: index + 1, title }))
  }

  async add (title: string): Promise<Task> {
    added.push(title)
    return { id: added.length, title }
  }
}

describe('The task store', () => {
  const slice = [Application, TaskController, TaskService, InvalidTaskTitleHandler, RecordingStore]

  beforeEach(() => { added.length = 0 })

  it('is whatever answers to the taskStore alias', async () => {
    const app = await createTestApp({ modules: slice })

    const created = await app.send(makeIncomingHttpEvent({ method: 'POST', url: '/tasks', body: { title: '  Ship  ' } }))
    const listed = await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/tasks' }))

    expect(created.statusCode).toBe(201)
    expect(added).toEqual(['Ship'])
    expect(listed.json()).toEqual([{ id: 1, title: 'Ship' }])
  })

  it('never receives a title the domain refuses', async () => {
    const app = await createTestApp({ modules: slice })

    const response = await app.send(makeIncomingHttpEvent({ method: 'POST', url: '/tasks', body: { title: '' } }))

    expect(response.statusCode).toBe(422)
    expect(added).toEqual([])
  })
})

import { Service } from '@stone-js/core'
import { createTestApp, discoverAppModules } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'

const calls: Array<{ title: string, priority: number }> = []

/** Replaces the application's `taskService`: it records what it is asked to create. */
@Service({ alias: 'taskService' })
class RecordingTaskService {
  list (): unknown[] {
    return []
  }

  create (input: { title: string, priority: number }): Record<string, unknown> {
    calls.push(input)
    return { id: 'recorded-1', ...input }
  }
}

const boot = async (): Promise<Awaited<ReturnType<typeof createTestApp>>> => {
  calls.length = 0
  return await createTestApp({ modules: [...await discoverAppModules(), RecordingTaskService] })
}

const post = async (body: Record<string, unknown>): Promise<any> => {
  const app = await boot()
  return await app.send(makeIncomingHttpEvent({ method: 'POST', url: '/tasks', body }))
}

describe('POST /tasks', () => {
  it('creates a task and answers 201 with what taskService.create returned', async () => {
    const response = await post({ title: 'Write the docs', priority: 2 })

    expect(response.statusCode).toBe(201)
    expect(response.json()).toEqual({ id: 'recorded-1', title: 'Write the docs', priority: 2 })
    expect(calls).toEqual([{ title: 'Write the docs', priority: 2 }])
  })

  it('applies the default priority of 3', async () => {
    const response = await post({ title: 'No priority given' })

    expect(response.statusCode).toBe(201)
    expect(calls).toEqual([{ title: 'No priority given', priority: 3 }])
  })

  it.each([
    ['a title of 80 characters', { title: 'x'.repeat(80) }],
    ['the lowest priority', { title: 'Low', priority: 1 }],
    ['the highest priority', { title: 'High', priority: 5 }]
  ])('accepts %s', async (_name, body) => {
    const response = await post(body)

    expect(response.statusCode).toBe(201)
    expect(calls).toHaveLength(1)
  })

  it.each([
    ['no title', {}],
    ['an empty title', { title: '' }],
    ['a title of 81 characters', { title: 'x'.repeat(81) }],
    ['a title that is not text', { title: 42 }],
    ['a priority of 0', { title: 'Task', priority: 0 }],
    ['a priority of 6', { title: 'Task', priority: 6 }],
    ['a priority that is not whole', { title: 'Task', priority: 2.5 }],
    ['a priority that is not a number', { title: 'Task', priority: 'high' }]
  ])('refuses %s with 422 and a JSON body, and creates nothing', async (_name, body) => {
    const response = await post(body)

    expect(response.statusCode).toBe(422)
    expect(typeof response.json()).toBe('object')
    expect(calls).toHaveLength(0)
  })

  it('still lists the tasks', async () => {
    const app = await boot()

    const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/tasks' }))

    expect(response.statusCode).toBe(200)
  })
})

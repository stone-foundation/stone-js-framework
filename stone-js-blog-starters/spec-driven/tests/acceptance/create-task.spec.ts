import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { Task } from '../../app/schemas/Task'
import { ValidationProblem } from '../../app/schemas/ValidationProblem'

/**
 * One test per acceptance criterion of `specs/001-create-task.md`, in the same order.
 *
 * The title of each test starts with the id of the criterion it proves, and `npm run spec:check`
 * relies on that. Nothing is mocked: `createTestApp()` boots the application the way the build finds
 * it (everything under `app/`), and `send` runs a real event through the real kernel, route
 * matching, validation, handler and error handling included.
 */
type App = Awaited<ReturnType<typeof createTestApp>>
type Answer = Awaited<ReturnType<App['send']>>

describe('Create a task (specs/001-create-task.md)', () => {
  let app: App

  beforeAll(async () => {
    app = await createTestApp()
  })

  const create = async (body: Record<string, unknown>): Promise<Answer> => {
    const answer = await app.send(makeIncomingHttpEvent({ method: 'POST', url: '/tasks', body }))
    return answer
  }

  /** The spec answers a refusal with 422 and the reasons per place, `body.title` for the title. */
  const expectRefusedOnTitle = (response: Answer): void => {
    expect(response.statusCode).toBe(422)
    const problem = ValidationProblem.parse(response.json())
    expect(Object.keys(problem.errors)).toEqual(['body.title'])
    expect(response.json()).not.toHaveProperty('id')
  }

  it('AC-1: a valid title creates a task', async () => {
    const response = await create({ title: 'Write the spec' })

    expect(response.statusCode).toBe(201)
    const task = Task.parse(response.json())
    expect(task.title).toBe('Write the spec')
    expect(task.done).toBe(false)
    expect(task.id.length).toBeGreaterThan(0)
  })

  it('AC-2: surrounding spaces are removed from the title', async () => {
    const response = await create({ title: '  Write the spec  ' })

    expect(response.statusCode).toBe(201)
    expect(Task.parse(response.json()).title).toBe('Write the spec')
  })

  it('AC-3: the caller cannot choose the id or the done flag', async () => {
    const response = await create({ title: 'Write the spec', id: 'chosen-by-caller', done: true })

    expect(response.statusCode).toBe(201)
    const task = Task.parse(response.json())
    expect(task.id).not.toBe('chosen-by-caller')
    expect(task.done).toBe(false)
  })

  it('AC-4: a blank title is refused', async () => {
    expectRefusedOnTitle(await create({ title: '' }))
    expectRefusedOnTitle(await create({ title: '   ' }))
  })

  it('AC-5: a missing or non-text title is refused', async () => {
    expectRefusedOnTitle(await create({}))
    expectRefusedOnTitle(await create({ title: 42 }))
  })

  it('AC-6: a title of exactly 120 characters is accepted', async () => {
    const title = 'x'.repeat(120)
    const response = await create({ title })

    expect(response.statusCode).toBe(201)
    expect(Task.parse(response.json()).title).toBe(title)
  })

  it('AC-7: a title longer than 120 characters is refused', async () => {
    expectRefusedOnTitle(await create({ title: 'x'.repeat(121) }))
  })

  it('AC-8: two tasks never share an id', async () => {
    const first = Task.parse((await create({ title: 'Same title' })).json())
    const second = Task.parse((await create({ title: 'Same title' })).json())

    expect(first.id).not.toBe(second.id)
  })
})

import { CONTEXTS, Answer, Runtime } from './support'
import { createTask, taskStatus } from '../app/domain/task'

/**
 * One domain, three runtimes, each asked with the event it really receives.
 *
 * Nothing is mocked. Each runtime boots the real application on its own adapter and is called the way
 * its platform calls it (see tests/support.ts): an HTTP request over a socket on Node, an API Gateway
 * v2 event into the Lambda handler, a Web `Request` into the fetch handler. The operations below are
 * written once and run on all three, and the last test compares the three answers with each other.
 * A rule fixed in the domain is therefore fixed in all three, and a rule broken there fails three times.
 */
interface Operation {
  title: string
  method: string
  path: string
  body?: unknown
  status: number
  json: unknown
}

const OPERATIONS: Operation[] = [
  { title: 'shows a task', method: 'GET', path: '/tasks/42', status: 200, json: { id: '42', done: false } },
  { title: 'creates a task, answering 201', method: 'POST', path: '/tasks', body: { title: 'Write the docs' }, status: 201, json: { id: 'write-the-docs', title: 'Write the docs', done: false } },
  { title: 'names a task the same whatever blanks surround its words', method: 'POST', path: '/tasks', body: { title: '  Write   the docs ' }, status: 201, json: { id: 'write-the-docs', title: 'Write   the docs', done: false } },
  { title: 'refuses a blank title with a 400', method: 'POST', path: '/tasks', body: { title: '   ' }, status: 400, json: { error: 'Bad Request' } },
  { title: 'refuses a title that is not text with a 400', method: 'POST', path: '/tasks', body: { title: 42 }, status: 400, json: { error: 'Bad Request' } },
  { title: 'refuses a body with no title with a 400', method: 'POST', path: '/tasks', body: {}, status: 400, json: { error: 'Bad Request' } },
  { title: 'answers 404 for a route that is not there', method: 'GET', path: '/nothing-here', status: 404, json: { error: 'Not Found' } }
]

describe.each(CONTEXTS)('on $name', ({ start }) => {
  let runtime: Runtime

  beforeAll(async () => { runtime = await start() })
  afterAll(async () => { await runtime.stop() })

  it.each(OPERATIONS)('$title', async ({ method, path, body, status, json }) => {
    const answer = await runtime.send(method, path, body)

    expect(answer.status).toBe(status)
    expect(answer.contentType).toContain('application/json')
    expect(answer.json).toEqual(json)
  })

  it('refuses a body that is not JSON with a 400 before the domain runs', async () => {
    // The adapter reads the body, so each adapter refuses it in its own words: the status is the
    // same, the text of the refusal is not compared.
    expect((await runtime.send('POST', '/tasks', '{"title":')).status).toBe(400)
  })

  it('answers what the domain computes, for the same input', async () => {
    expect((await runtime.send('GET', '/tasks/7')).json).toEqual(taskStatus('7'))
    expect((await runtime.send('POST', '/tasks', { title: 'Ship  it' })).json).toEqual(createTask('Ship  it'))
  })
})

describe('the three contexts together', () => {
  const runtimes: Runtime[] = []

  beforeAll(async () => {
    for (const { start } of CONTEXTS) { runtimes.push(await start()) }
  })
  afterAll(async () => { await Promise.all(runtimes.map(async (runtime) => await runtime.stop())) })

  it.each(OPERATIONS)('answers the same thing in all three: $title', async ({ method, path, body }) => {
    const [node, lambda, edge]: Answer[] = await Promise.all(runtimes.map(async (runtime) => await runtime.send(method, path, body)))

    expect(lambda).toEqual(node)
    expect(edge).toEqual(node)
  })
})

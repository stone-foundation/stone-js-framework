import { z } from 'zod'
import { readFileSync } from 'node:fs'
import { clearCache } from '@stone-js/env'
import { createTestApp, TestResponse } from '@stone-js/testing'
import { OutgoingHttpResponse } from '@stone-js/http-core'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'

/**
 * The contract, read the way a consumer reads it, and held against what the API really does.
 *
 * The strongest check is the last group: the request schema the document publishes is turned back
 * into a validator, and its verdict on a set of bodies must be the API's answer to the same bodies.
 * If somebody changes a schema, a route option or a resource without the document following, one of
 * these fails. That is the drift the generated contract exists to rule out, tested.
 */
const request = async (url: string, init: { method?: string, body?: Record<string, unknown> } = {}): Promise<TestResponse<OutgoingHttpResponse>> => {
  const app = await createTestApp()
  return await app.send<OutgoingHttpResponse>(makeIncomingHttpEvent({ url, ...init }))
}

const document = async (): Promise<any> => (await request('/openapi.json')).json()

// The declared server comes from the environment, so a shell that already sets these would change
// what the document says. Each test starts from a clean slate and puts the shell's values back.
const ENV = ['PUBLIC_URL', 'PORT'] as const
const saved: Partial<Record<typeof ENV[number], string>> = {}

beforeEach(() => {
  for (const key of ENV) { saved[key] = process.env[key]; Reflect.deleteProperty(process.env, key) }
  clearCache()
})

afterEach(() => {
  for (const key of ENV) {
    if (saved[key] === undefined) { Reflect.deleteProperty(process.env, key) } else { process.env[key] = saved[key] }
  }
  clearCache()
})

describe('GET /openapi.json', () => {
  it('serves the contract as JSON', async () => {
    const response = await request('/openapi.json')

    expect(response.statusCode).toBe(200)
    expect(response.getHeader('content-type')).toContain('application/json')
    expect(response.json()).toMatchObject({
      openapi: expect.stringMatching(/^3\./),
      info: { title: 'Tasks API', version: '1.0.0' }
    })
  })

  it('describes POST /tasks from the route declarations', async () => {
    const operation = (await document()).paths['/tasks'].post

    expect(operation).toMatchObject({ operationId: 'tasks.create', summary: 'Create a task', tags: ['tasks'] })
    expect(operation.requestBody.content['application/json'].schema).toMatchObject({
      required: ['title'],
      properties: { title: { type: 'string', minLength: 1, maxLength: 120 } }
    })
    expect(Object.keys(operation.responses).sort()).toEqual(['201', '422'])
  })

  it('keeps an endpoint out when its route says contract: false', async () => {
    const paths = Object.keys((await document()).paths)

    expect(paths).toContain('/tasks')
    expect(paths).not.toContain('/health')
  })

  it('advertises the declared server, with the port the process listens on', async () => {
    expect((await document()).servers).toEqual([
      { url: 'http://localhost:8080', description: 'Where clients call this API' }
    ])
  })

  it('follows PORT when the process listens somewhere else', async () => {
    process.env.PORT = '3000'
    clearCache()

    expect((await document()).servers[0].url).toBe('http://localhost:3000')
  })

  it('advertises PUBLIC_URL when clients call another address', async () => {
    process.env.PUBLIC_URL = 'https://api.example.com'
    clearCache()

    expect((await document()).servers[0].url).toBe('https://api.example.com')
  })
})

describe('GET /docs', () => {
  it('serves a Swagger UI page pointed at the document', async () => {
    const response = await request('/docs')

    expect(response.statusCode).toBe(200)
    expect(response.getHeader('content-type')).toContain('text/html')
    expect(response.html()).toContain('SwaggerUIBundle')
    expect(response.html()).toContain('url: "/openapi.json"')
  })
})

describe('the contract and the API agree', () => {
  const bodies: Array<Record<string, unknown>> = [
    { title: 'Ship it' },
    { title: 'x' },
    { title: 'x'.repeat(120) },
    { title: '' },
    { title: 'x'.repeat(121) },
    { title: 5 },
    { title: null },
    {}
  ]

  it.each(bodies.map((body) => [JSON.stringify(body).slice(0, 36), body] as const))(
    'the published request schema predicts the answer to %s',
    async (_label, body) => {
      const published = (await document()).paths['/tasks'].post.requestBody.content['application/json'].schema
      const verdict = z.fromJSONSchema(published).safeParse(body).success

      const response = await request('/tasks', { method: 'POST', body })

      expect(response.statusCode).toBe(verdict ? 201 : 422)
    }
  )

  it('the 201 answer matches the published response schema', async () => {
    const published = (await document()).paths['/tasks'].post.responses['201'].content['application/json'].schema
    const response = await request('/tasks', { method: 'POST', body: { title: 'Ship it' } })

    expect(z.fromJSONSchema(published).safeParse(response.json()).success).toBe(true)
  })

  it('the 422 answer matches the published error schema', async () => {
    const published = (await document()).paths['/tasks'].post.responses['422'].content['application/json'].schema
    const response = await request('/tasks', { method: 'POST', body: { title: '' } })

    expect(response.statusCode).toBe(422)
    expect(z.fromJSONSchema(published).safeParse(response.json()).success).toBe(true)
  })
})

describe('the committed contract', () => {
  it('is the contract the app serves: run `npm run openapi` when an API change is on purpose', async () => {
    const committed = JSON.parse(readFileSync(new URL('../openapi.json', import.meta.url), 'utf8'))

    expect(await document()).toEqual(committed)
  })
})

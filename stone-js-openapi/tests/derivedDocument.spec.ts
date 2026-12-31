import { z } from 'zod'
import { createTestApp } from '@stone-js/testing'
import { httpCoreBlueprint } from '@stone-js/http-core'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { defineRoutes, routerBlueprint } from '@stone-js/router'
import { openApiBlueprint } from '../src/options/OpenApiBlueprint'
import { Resource, resourcesBlueprint } from '@stone-js/resources'
import { defineConfig, defineStoneApp, IBlueprint } from '@stone-js/core'
import { openApi30Problems } from './support/openApi30'

/**
 * The document a real application derives from its own routes.
 *
 * Nothing here is stubbed: the kernel, the router (which adds its own `HEAD` for every `GET`), the
 * resources module, and this module's own routes all run, and the document is read the way a client
 * reads it, by sending `GET /openapi.json`. Each test below is one way the derived document used to
 * disagree with the application it describes.
 */

const Task = z.object({ id: z.string(), title: z.string(), done: z.boolean(), owner: z.string().nullable() })
const NewTask = z.object({ title: z.string().min(1), done: z.boolean().optional() })

/** What leaves the API for a task: whatever this schema does not describe is not sent. */
class TaskResource extends Resource {
  schema (): any { return Task }
}

/** The domain model, whole: `internal` is what the resource exists to keep from leaving. */
const tasks = [{ id: '1', title: 'write the contract', done: false, owner: null, internal: 'never leaves' }]

const Application = defineStoneApp({ name: 'DerivedDocument' }, [
  httpCoreBlueprint, routerBlueprint, resourcesBlueprint, openApiBlueprint
])

const Routes = defineRoutes([
  [() => tasks, { path: '/tasks', method: 'GET', name: 'tasks.list', resource: 'task', validation: { query: z.object({ done: z.enum(['true', 'false']).optional() }) } }],
  [() => tasks[0], { path: '/tasks/:id', method: 'GET', name: 'tasks.show', resource: 'task', auth: true }],
  [() => tasks[0], { path: '/tasks', method: 'POST', name: 'tasks.create', resource: 'task', validation: { body: NewTask }, statusCode: 201 }],
  [() => tasks[0], { path: '/tasks/:id', method: 'PUT', name: 'tasks.update', validation: { body: NewTask }, auth: true }],
  [() => undefined, { path: '/tasks/:id', method: 'DELETE', name: 'tasks.remove', statusCode: 204, auth: true }],
  [() => 'pong', { path: '/ping', method: 'GET', name: 'ping' }],
  [() => '', { path: '/ping', method: 'HEAD', name: 'ping.head' }],
  [() => 'echo', { path: '/echo', methods: ['GET', 'POST'], name: 'echo' }],
  [() => 'about', { path: '/:lang?/about', method: 'GET', name: 'about' }],
  [() => 'private', { path: '/internal', method: 'GET', contract: false }]
])

const Configuration = defineConfig((blueprint: IBlueprint) => {
  blueprint.set('stone.resources.registry', { task: new TaskResource() })
  blueprint.set('stone.openapi.info', { title: 'Tasks', version: '1.0.0' })
  // The routes declare `auth` and `validation` so that the document describes them, and nothing here
  // enforces them: this suite reads the derived document, it never calls a guarded route. The
  // application says so, the way a real one that is guarded by a gateway would, or the startup
  // refuses routes that declare what no enabled module enforces.
  blueprint.add('stone.router.enforcedOptions', ['auth', 'validation'])
})

const boot = async (extra: Array<(blueprint: IBlueprint) => void> = []): Promise<(method: string, url: string) => Promise<any>> => {
  const configure = defineConfig((blueprint: IBlueprint) => extra.forEach((apply) => apply(blueprint)))
  const app = await createTestApp({ modules: [Application, Routes, Configuration, configure], envFile: false })
  return async (method, url) => await app.send(makeIncomingHttpEvent({ method, url }))
}

const documentOf = async (send: (method: string, url: string) => Promise<any>, url = 'http://localhost:8080/openapi.json'): Promise<any> => {
  return (await send('GET', url)).json()
}

describe('the document a real application derives from its routes', () => {
  let document: any
  let send: (method: string, url: string) => Promise<any>

  beforeAll(async () => {
    send = await boot()
    document = await documentOf(send)
  })

  it('documents the application routes, and the application routes only', () => {
    // The module serves itself from two routes, and a contract that lists them describes the tool
    // instead of the API: a spec written from the code would carry `/docs` forever.
    expect(Object.keys(document.paths)).not.toContain('/openapi.json')
    expect(Object.keys(document.paths)).not.toContain('/docs')
    expect(Object.keys(document.paths).sort()).toEqual(
      ['/about', '/echo', '/ping', '/tasks', '/tasks/{id}', '/{lang}/about'].sort()
    )
  })

  it('keeps `contract: false` as the way to leave an endpoint out', () => {
    expect(Object.keys(document.paths)).not.toContain('/internal')
  })

  it('does not document the HEAD the router adds to every GET, but documents one that was declared', () => {
    // The router answers HEAD for every GET without anyone writing it. Documenting those gave every
    // GET a twin with the same operationId, and a client generated from it could not compile.
    expect(Object.keys(document.paths['/tasks'])).toEqual(['get', 'post'])
    expect(Object.keys(document.paths['/tasks/{id}'])).toEqual(['get', 'put', 'delete'])
    expect(Object.keys(document.paths['/ping'])).toEqual(['get', 'head'])
    expect(document.paths['/ping'].head.operationId).toBe('ping.head')
  })

  it('gives every operation an id of its own, whichever way two operations came to share a name', () => {
    // One definition answering two methods, and one route answering two paths, both used to repeat
    // their name. The first keeps it, the next is told apart by its method.
    const ids = Object.values<any>(document.paths).flatMap((item) => Object.values<any>(item).map((operation) => operation.operationId))

    expect(new Set(ids).size).toBe(ids.length)
    expect(document.paths['/echo'].get.operationId).toBe('echo')
    expect(document.paths['/echo'].post.operationId).toBe('echo.post')
    expect(document.paths['/{lang}/about'].get.operationId).toBe('about')
    expect(document.paths['/about'].get.operationId).toBe('about.get')
  })

  it('defines the security scheme every protected operation names', () => {
    expect(document.paths['/tasks/{id}'].get.security).toEqual([{ bearerAuth: [] }])
    expect(document.components.securitySchemes).toEqual({ bearerAuth: { type: 'http', scheme: 'bearer' } })
  })

  it('documents a list as the array the resource really answers, and a single item as one object', async () => {
    const list = document.paths['/tasks'].get.responses['200'].content['application/json'].schema
    const item = document.paths['/tasks/{id}'].get.responses['200'].content['application/json'].schema

    expect(item.type).toBe('object')
    expect(list).toEqual({ type: 'array', items: item })

    // And that is what the application sends, projected by the resource: the contract predicts the
    // answer, instead of describing a shape the answer never has.
    const answer = (await send('GET', 'http://localhost:8080/tasks')).json()
    expect(Array.isArray(answer)).toBe(true)
    expect(answer[0]).toEqual({ id: '1', title: 'write the contract', done: false, owner: null })
    expect(Object.keys(answer[0]).sort()).toEqual(Object.keys(item.properties).sort())
  })

  it('advertises the origin that answered', () => {
    expect(document.servers).toEqual([{ url: 'http://localhost:8080' }])
  })

  it('is an OpenAPI 3.0.3 document a tool can read: nothing dangling, nothing repeated, nothing from 3.1', () => {
    expect(document.openapi).toBe('3.0.3')
    expect(openApi30Problems(document)).toEqual([])
  })

  it('describes the request the route validates', () => {
    expect(document.paths['/tasks'].post.requestBody.content['application/json'].schema).toMatchObject({
      type: 'object', required: ['title']
    })
    expect(document.paths['/tasks'].get.parameters).toEqual([
      { name: 'done', in: 'query', required: false, schema: { type: 'string', enum: ['true', 'false'] } }
    ])
    expect(document.paths['/tasks/{id}'].get.parameters).toEqual([
      { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
    ])
  })

  it('answers with the port the caller used when the adapter drops it from the url', async () => {
    // The Node adapter builds `event.url` from the hostname alone, so the origin read from it names no
    // port, while the `Host` header the caller sent still carries it.
    const withHost = async (host: string): Promise<any> => {
      const app = await createTestApp({ modules: [Application, Routes, Configuration], envFile: false })
      const event = makeIncomingHttpEvent({ method: 'GET', url: 'http://localhost/openapi.json', headers: { host } })
      return (await app.send(event)).json()
    }

    expect((await withHost('localhost:3000')).servers).toEqual([{ url: 'http://localhost:3000' }])
    expect((await withHost('localhost')).servers).toEqual([{ url: 'http://localhost' }])
  })
})

describe('what an application can say about its own document', () => {
  it('keeps the module routes out under custom paths, and with the explorer off', async () => {
    const send = await boot([
      (blueprint) => blueprint.set('stone.openapi.specPath', '/v1/contract.json'),
      (blueprint) => blueprint.set('stone.openapi.docsPath', false)
    ])

    const document = await documentOf(send, 'http://localhost:8080/v1/contract.json')

    expect(Object.keys(document.paths)).not.toContain('/v1/contract.json')
  })

  it('names the scheme the application configured, and defines that one', async () => {
    const send = await boot([(blueprint) => blueprint.set('stone.openapi.securityScheme', 'sessionToken')])

    const document = await documentOf(send)

    expect(document.paths['/tasks/{id}'].get.security).toEqual([{ sessionToken: [] }])
    expect(Object.keys(document.components.securitySchemes)).toEqual(['sessionToken'])
    expect(openApi30Problems(document)).toEqual([])
  })

  it('lets an author state what the derivation cannot know, here that a literal path is one thing', async () => {
    // A list is read from the shape of the path. `/me` is one user at a literal path, which is the
    // exception the author states: what is written under `contract` wins.
    const Me = defineRoutes([
      [() => tasks[0], {
        path: '/me',
        method: 'GET',
        name: 'me',
        resource: 'task',
        contract: { responses: { 200: { description: 'The current task', schema: Task } } }
      }]
    ])
    const app = await createTestApp({ modules: [Application, Routes, Me, Configuration], envFile: false })

    const document = (await app.send(makeIncomingHttpEvent({ method: 'GET', url: 'http://localhost:8080/openapi.json' }))).json<any>()

    expect(document.paths['/me'].get.responses['200'].content['application/json'].schema.type).toBe('object')
  })
})

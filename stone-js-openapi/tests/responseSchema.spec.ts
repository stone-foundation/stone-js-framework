import { z } from 'zod'
import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { httpCoreBlueprint } from '@stone-js/http-core'
import { validationBlueprint, Validate } from '@stone-js/validation'
import { defineConfig, defineStoneApp, IBlueprint } from '@stone-js/core'
import { defineResource, Resource, resourcesBlueprint, Returns } from '@stone-js/resources'
import { defineRoutes, routerBlueprint } from '@stone-js/router'
import { openApiBlueprint } from '../src/options/OpenApiBlueprint'

/**
 * What an application documents about its answers, read from the document a real application serves.
 *
 * Nothing here is a fake: a real kernel, a real router, the real resources and validation modules and
 * the real `/openapi.json` route. The document is fetched the way a tool fetches it.
 */

const task = z.object({
  id: z.number(),
  title: z.string(),
  note: z.string().optional(),
  status: z.enum(['open', 'done']),
  tags: z.array(z.string()),
  owner: z.object({ name: z.string(), email: z.string().optional() }),
  subtasks: z.array(z.object({ title: z.string(), done: z.boolean() }))
})

const summary = z.object({ id: z.number(), title: z.string() })

/** What `task` must come out as, whichever way the route declared it. */
const taskDocument = {
  type: 'object',
  required: ['id', 'title', 'status', 'tags', 'owner', 'subtasks'],
  properties: {
    id: { type: 'number' },
    title: { type: 'string' },
    note: { type: 'string' },
    status: { type: 'string', enum: ['open', 'done'] },
    tags: { type: 'array', items: { type: 'string' } },
    owner: {
      type: 'object',
      required: ['name'],
      properties: { name: { type: 'string' }, email: { type: 'string' } }
    },
    subtasks: {
      type: 'array',
      items: { type: 'object', required: ['title', 'done'], properties: { title: { type: 'string' }, done: { type: 'boolean' } } }
    }
  }
}

/** The imperative form, with a schema written once and not built from anything. */
const staticResource = defineResource({ schema: task, fragments: { summary } })
/** The same, with the schema given as a function of the context. */
const functionResource = defineResource({ schema: () => task })

/** A class: the declarative form of the same thing, with a plain method. */
class ClassResource extends Resource {
  schema (): any { return task }
}

/** A class whose schema genuinely needs to be awaited. */
class LateResource extends Resource {
  async schema (): Promise<any> { return await Promise.resolve(task) }
}

/** Its schema is there to read, only its fragments have to be waited for. */
const lateFragments = defineResource({ schema: task, fragments: async () => ({ summary }) })

/** A class whose schema is awaited and then refuses to exist. */
class BrokenResource extends Resource {
  async schema (): Promise<any> { throw new Error('the schema could not be built') }
}

/** What a handler declares with the decorators, no route involved. */
class TaskHandlers {
  // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
  @Returns(staticResource)
  show (): any { return {} }

  // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
  @Validate({ body: task, query: z.object({ page: z.number().optional(), q: z.string() }) })
  // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
  @Returns(summary as any)
  create (): any { return {} }
}

const respond = (): any => ({})

/** Boots a real application, serves its contract, and reports what it said and what it complained about. */
const contractOf = async (routes: any[]): Promise<{ paths: Record<string, any>, warnings: string[] }> => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

  try {
    const Application = defineStoneApp({ name: 'Tasks' }, [
      httpCoreBlueprint, routerBlueprint, resourcesBlueprint, validationBlueprint, openApiBlueprint
    ])
    const Configuration = defineConfig((blueprint: IBlueprint) => {
      blueprint.set('stone.resources.registry', { task: staticResource })
    })
    const app = await createTestApp({
      modules: [Application, defineRoutes(routes as any), Configuration],
      envFile: false
    })

    const response: any = await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/openapi.json' }))

    // Over the wire, as a tool receives it: a value JSON cannot carry does not survive the trip, and
    // that is how an unresolved promise became an empty schema in the document people read.
    const served = JSON.parse(JSON.stringify(response.json()))

    return {
      paths: served.paths,
      warnings: warn.mock.calls.map((call) => String(call[0]))
    }
  } finally {
    warn.mockRestore()
  }
}

/** The JSON Schema a `GET` operation publishes for its `200`. */
const answerOf = (paths: Record<string, any>, path: string): any =>
  paths[path].get.responses['200'].content?.['application/json']?.schema

describe('the response schema a route publishes', () => {
  it('documents what a resource built with defineResource and a static schema answers', async () => {
    const { paths } = await contractOf([
      [respond, { path: '/by-route', method: 'GET', name: 'byRoute', resource: staticResource }]
    ])

    expect(answerOf(paths, '/by-route')).toMatchObject(taskDocument)
    expect(answerOf(paths, '/by-route').required).not.toContain('note')
  })

  it('documents it when the schema is given as a function of the context', async () => {
    const { paths } = await contractOf([
      [respond, { path: '/by-function', method: 'GET', name: 'byFunction', resource: functionResource }]
    ])

    expect(answerOf(paths, '/by-function')).toMatchObject(taskDocument)
  })

  it('documents it when the route names a registered resource', async () => {
    const { paths } = await contractOf([
      [respond, { path: '/by-name', method: 'GET', name: 'byName', resource: 'task' }]
    ])

    expect(answerOf(paths, '/by-name')).toMatchObject(taskDocument)
  })

  it('documents it when the handler declares it with @Returns', async () => {
    const { paths } = await contractOf([
      [TaskHandlers, { path: '/by-decorator', method: 'GET', name: 'byDecorator', isClass: true, action: 'show' }]
    ])

    expect(answerOf(paths, '/by-decorator')).toMatchObject(taskDocument)
  })

  it('still documents a class resource, whose schema() has always been read', async () => {
    const { paths } = await contractOf([
      [respond, { path: '/by-class', method: 'GET', name: 'byClass', resource: new ClassResource() }]
    ])

    expect(answerOf(paths, '/by-class')).toMatchObject(taskDocument)
  })

  it('offers the fragments a defineResource resource exposes as the parameter that selects them', async () => {
    const { paths } = await contractOf([
      [respond, { path: '/fragments', method: 'GET', name: 'fragments', resource: staticResource }]
    ])

    const selector = paths['/fragments'].get.parameters.find((parameter: any) => parameter.name === 'view')

    expect(selector).toMatchObject({ in: 'query', required: false, schema: { type: 'string', enum: ['summary'] } })
  })

  it('says so, and publishes no payload, when a schema can only be had by waiting for it', async () => {
    // Not documenting it is honest. Documenting it as `{}` claimed that anything at all was the answer.
    const { paths, warnings } = await contractOf([
      [respond, { path: '/late', method: 'GET', name: 'late', resource: new LateResource() }]
    ])

    expect(paths['/late'].get.responses['200'].content).toBeUndefined()
    expect(warnings.filter((line) => line.includes('GET /late')))
      .toEqual([expect.stringMatching(/resource not documented.*asynchronous/)])
  })

  it('keeps the response schema when only the fragments have to be waited for, and says what is missing', async () => {
    const { paths, warnings } = await contractOf([
      [respond, { path: '/late-fragments', method: 'GET', name: 'lateFragments', resource: lateFragments }]
    ])

    expect(answerOf(paths, '/late-fragments')).toMatchObject(taskDocument)
    expect(paths['/late-fragments'].get.parameters).toBeUndefined()
    expect(warnings.filter((line) => line.includes('GET /late-fragments')))
      .toEqual([expect.stringMatching(/resource not documented.*fragments\(\) is asynchronous/)])
  })

  it('survives a schema that can only be had by waiting, and then fails to arrive', async () => {
    // The promise is dropped, not abandoned: a rejection nobody listens to ends the process.
    const { paths, warnings } = await contractOf([
      [respond, { path: '/broken', method: 'GET', name: 'broken', resource: new BrokenResource() }],
      [respond, { path: '/fine', method: 'GET', name: 'fine', resource: staticResource }]
    ])

    expect(paths['/broken'].get.responses['200'].content).toBeUndefined()
    expect(warnings.filter((line) => line.includes('GET /broken'))).toHaveLength(1)
    expect(answerOf(paths, '/fine')).toMatchObject(taskDocument)
    // Unhandled rejections surface on a later turn of the loop, and that is where the runner looks.
    await new Promise((resolve) => setImmediate(resolve))
  })

  it('never publishes an empty schema, whichever way the routes declared their answers', async () => {
    const { paths } = await contractOf([
      [respond, { path: '/a', method: 'GET', name: 'a', resource: staticResource }],
      [respond, { path: '/b', method: 'GET', name: 'b', resource: functionResource }],
      [respond, { path: '/c', method: 'GET', name: 'c', resource: 'task' }],
      [respond, { path: '/d', method: 'GET', name: 'd', resource: new ClassResource() }],
      [respond, { path: '/e', method: 'GET', name: 'e', resource: new LateResource() }],
      [TaskHandlers, { path: '/f', method: 'GET', name: 'f', isClass: true, action: 'show' }]
    ])

    const published = Object.entries(paths)
      .flatMap(([path, operations]) => Object.values<any>(operations).map((operation) => ({ path, operation })))
      .flatMap(({ path, operation }) => Object.entries<any>(operation.responses ?? {}).map(([status, response]) => ({
        where: `${path} ${status}`,
        schema: response.content?.['application/json']?.schema
      })))
      .filter(({ schema }) => schema !== undefined)

    expect(published.filter(({ schema }) => Object.keys(schema).length === 0).map(({ where }) => where)).toEqual([])
  })
})

describe('the request schema a route publishes', () => {
  it('documents the body and the query a handler validates, nested, optional and enumerated', async () => {
    const { paths } = await contractOf([
      [TaskHandlers, { path: '/tasks', method: 'POST', name: 'create', isClass: true, action: 'create' }]
    ])

    const operation = paths['/tasks'].post

    expect(operation.requestBody.content['application/json'].schema).toMatchObject(taskDocument)
    expect(operation.requestBody.content['application/json'].schema.required).not.toContain('note')
    expect(operation.parameters).toEqual([
      { name: 'page', in: 'query', required: false, schema: { type: 'number' } },
      { name: 'q', in: 'query', required: true, schema: { type: 'string' } }
    ])
  })
})

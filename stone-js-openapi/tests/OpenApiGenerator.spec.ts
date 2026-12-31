import { z } from 'zod'
import { OpenApiGenerator } from '../src/OpenApiGenerator'

const info = { title: 'Lab API', version: '0.8.0' }

describe('OpenApiGenerator', () => {
  it('builds a minimal document', () => {
    const doc = OpenApiGenerator.create(info).build()
    expect(doc.openapi).toBe('3.0.3')
    expect(doc.info).toEqual(info)
    expect(doc.paths).toEqual({})
    expect(doc.servers).toBeUndefined()
    expect(doc.tags).toBeUndefined()
    expect(doc.components).toBeUndefined()
  })

  it('adds servers, tags and component schemas', () => {
    const doc = OpenApiGenerator.create(info)
      .addServer('https://api.test', 'prod')
      .addServer('http://localhost:8080')
      .addTag('tasks', 'Task ops')
      .addTag('health')
      .addSchema('Task', z.object({ id: z.number(), title: z.string() }))
      .build()

    expect(doc.servers).toEqual([{ url: 'https://api.test', description: 'prod' }, { url: 'http://localhost:8080' }])
    expect(doc.tags).toEqual([{ name: 'tasks', description: 'Task ops' }, { name: 'health' }])
    expect(doc.components?.schemas.Task.type).toBe('object')
  })

  it('builds an operation with params, query, body and responses', () => {
    const doc = OpenApiGenerator.create(info)
      .addPath('post', '/tasks/{id}', {
        summary: 'Create',
        description: 'Creates a task',
        tags: ['tasks'],
        operationId: 'createTask',
        request: {
          params: z.object({ id: z.string() }),
          query: z.object({ dryRun: z.string().optional() }),
          headers: z.object({ 'x-trace': z.string().optional() }),
          body: z.object({ title: z.string() })
        },
        responses: {
          201: { description: 'Created', schema: z.object({ id: z.number() }) },
          400: { description: 'Bad Request' }
        }
      })
      .build()

    const op: any = doc.paths['/tasks/{id}'].post
    expect(op.summary).toBe('Create')
    expect(op.description).toBe('Creates a task')
    expect(op.tags).toEqual(['tasks'])
    expect(op.operationId).toBe('createTask')

    const pathParam = op.parameters.find((p: any) => p.in === 'path')
    expect(pathParam).toMatchObject({ name: 'id', in: 'path', required: true })
    const queryParam = op.parameters.find((p: any) => p.name === 'dryRun')
    expect(queryParam).toMatchObject({ in: 'query', required: false })
    expect(op.parameters.find((p: any) => p.in === 'header').name).toBe('x-trace')

    expect(op.requestBody.required).toBe(true)
    expect(op.requestBody.content['application/json'].schema.type).toBe('object')
    expect(op.responses['201'].content['application/json'].schema.type).toBe('object')
    expect(op.responses['400']).toEqual({ description: 'Bad Request' })
  })

  it('defaults responses to a 200 OK when none are given', () => {
    const doc = OpenApiGenerator.create(info).addPath('get', '/health', { summary: 'Health' }).build()
    expect((doc.paths['/health'].get as any).responses['200'].description).toBe('OK')
  })

  it('tolerates a parameter schema without properties (raw JSON Schema)', () => {
    const doc = OpenApiGenerator.create(info)
      .addPath('get', '/x', { request: { query: { type: 'object' } } })
      .build()
    const op: any = doc.paths['/x'].get
    expect(op.parameters).toBeUndefined()
  })

  it('derives operations from routes, ignoring un-annotated ones', () => {
    const doc = OpenApiGenerator.create(info)
      .addRoutes([
        { method: 'get', path: '/tasks', openapi: { summary: 'List' } },
        { method: 'get', path: '/internal' }
      ])
      .build()
    expect(doc.paths['/tasks'].get).toBeDefined()
    expect(doc.paths['/internal']).toBeUndefined()
  })
})

describe('one schema that cannot be described', () => {
  const unconvertible = { toJSONSchema: () => { throw new Error('Transforms cannot be represented in JSON Schema') } }
  const fine = { toJSONSchema: () => ({ type: 'object' }) }

  it('leaves the document standing, instead of taking it down', () => {
    // What happened before: the conversion threw out of the whole generation, and the endpoint serving
    // the contract answered 500. An API documented nothing because one of its bodies had a transform.
    const generator = OpenApiGenerator.create({ title: 'API', version: '1' })
      .addPath('post', '/broken', { request: { body: unconvertible as any } })
      .addPath('get', '/fine', { responses: { 200: { description: 'ok', schema: fine as any } } })

    const document: any = generator.build()

    expect(Object.keys(document.paths)).toEqual(['/broken', '/fine'])
    expect(document.paths['/fine'].get.responses[200].content).toBeDefined()
  })

  it('leaves the payload out rather than publishing an empty one', () => {
    // A schema meaning "anything" would be a lie a caller cannot detect. A missing one is a gap.
    const document: any = OpenApiGenerator.create({ title: 'API', version: '1' })
      .addPath('post', '/broken', { request: { body: unconvertible as any } })
      .build()

    expect(document.paths['/broken'].post.requestBody).toBeUndefined()
  })

  it('says which one it could not describe, and why', () => {
    const skipped: Array<{ what: string, reason: string }> = []

    OpenApiGenerator.create({ title: 'API', version: '1' }, (entry) => skipped.push(entry))
      .addPath('post', '/broken', { request: { body: unconvertible as any } })
      .build()

    expect(skipped[0].what).toBe('the request body')
    expect(skipped[0].reason).toMatch(/Transforms/)
  })

  it('reports a failure that is not an Error as what it is', () => {
    const skipped: Array<{ what: string, reason: string }> = []
    const throwsText = { toJSONSchema: () => { throw 'no shape for you' } } // eslint-disable-line no-throw-literal

    OpenApiGenerator.create({ title: 'API', version: '1' }, (entry) => skipped.push(entry))
      .addPath('post', '/broken', { request: { body: throwsText as any } })

    expect(skipped[0].reason).toBe('no shape for you')
  })

  it('declares no parameters from a parameter schema it could not describe, and says so', () => {
    const skipped: Array<{ what: string, reason: string }> = []

    const document: any = OpenApiGenerator.create({ title: 'API', version: '1' }, (entry) => skipped.push(entry))
      .addPath('get', '/x', { request: { query: unconvertible as any } })
      .build()

    expect(document.paths['/x'].get.parameters).toBeUndefined()
    expect(skipped[0].what).toBe('the query parameters')
  })

  it('reads a parameter schema that names no required property', () => {
    const document: any = OpenApiGenerator.create({ title: 'API', version: '1' })
      .addPath('get', '/x', { request: { query: { type: 'object', properties: { page: { type: 'string' } } } } })
      .build()

    expect(document.paths['/x'].get.parameters).toEqual([{ name: 'page', in: 'query', required: false, schema: { type: 'string' } }])
  })

  it('omits an operationId nobody named', () => {
    const document: any = OpenApiGenerator.create({ title: 'API', version: '1' })
      .addPath('get', '/anonymous', { operationId: '' })
      .build()

    expect(document.paths['/anonymous'].get).not.toHaveProperty('operationId')
  })
})

describe('an operationId belongs to one operation', () => {
  const operation = (operationId?: string): any => ({ operationId, responses: { 200: { description: 'ok' } } })
  const idsOf = (document: any): string[] => Object.values<any>(document.paths).flatMap((item) => Object.values<any>(item).map((o) => o.operationId))

  it('keeps the name of the first operation, and tells a later one apart by its method', () => {
    // A generated client has one function per operationId: two operations with one name are one
    // function the generator cannot write.
    const document: any = OpenApiGenerator.create(info)
      .addPath('get', '/tasks', operation('tasks'))
      .addPath('head', '/tasks', operation('tasks'))
      .build()

    expect(idsOf(document)).toEqual(['tasks', 'tasks.head'])
  })

  it('goes on with a counter when the method suffix is taken too', () => {
    const document: any = OpenApiGenerator.create(info)
      .addPath('get', '/a', operation('x'))
      .addPath('get', '/b', operation('x'))
      .addPath('get', '/c', operation('x'))
      .addPath('get', '/d', operation('x.get'))
      .build()

    expect(idsOf(document)).toEqual(['x', 'x.get', 'x.get.2', 'x.get.get'])
    expect(new Set(idsOf(document)).size).toBe(4)
  })

  it('leaves an operation without a name without one, and a unique one as the very object it was', () => {
    const generator = OpenApiGenerator.create(info).addPath('get', '/anonymous', operation()).addPath('get', '/named', operation('named'))
    const document: any = generator.build()

    expect(document.paths['/anonymous'].get).not.toHaveProperty('operationId')
    expect(document.paths['/named'].get.operationId).toBe('named')
  })

  it('does not rename what it was given: building twice says the same thing', () => {
    const generator = OpenApiGenerator.create(info).addPath('get', '/a', operation('x')).addPath('post', '/a', operation('x'))

    expect(idsOf(generator.build())).toEqual(['x', 'x.post'])
    expect(idsOf(generator.build())).toEqual(['x', 'x.post'])
  })
})

describe('a security requirement is a scheme the document defines', () => {
  const protectedOperation = (name: string): any => ({ security: [{ [name]: [] }], responses: { 200: { description: 'ok' } } })

  it('defines the bearer scheme the derivation requires, once, whoever requires it', () => {
    const document: any = OpenApiGenerator.create(info)
      .addPath('get', '/a', protectedOperation('bearerAuth'))
      .addPath('get', '/b', protectedOperation('bearerAuth'))
      .build()

    expect(document.components.securitySchemes).toEqual({ bearerAuth: { type: 'http', scheme: 'bearer' } })
  })

  it('defines only what an operation requires', () => {
    const document: any = OpenApiGenerator.create(info).addPath('get', '/open', { responses: { 200: { description: 'ok' } } }).build()

    expect(document.components).toBeUndefined()
  })

  it('keeps the component schemas it had, next to the schemes', () => {
    const document: any = OpenApiGenerator.create(info)
      .addSchema('Task', z.object({ id: z.string() }))
      .addPath('get', '/a', protectedOperation('bearerAuth'))
      .build()

    expect(Object.keys(document.components)).toEqual(['schemas', 'securitySchemes'])
    expect(Object.keys(document.components.schemas)).toEqual(['Task'])
  })

  it('defines the name the application chose, since the name is its own', () => {
    const router: any = { getRoutes: () => ({ getRoutes: () => [{ path: '/me', method: 'GET', getOption: (key: string) => key === 'auth' ? true : undefined }] }) }

    const document: any = OpenApiGenerator.create(info).addRouter(router, { securityScheme: 'sessionToken' }).build()

    expect(document.paths['/me'].get.security).toEqual([{ sessionToken: [] }])
    expect(document.components.securitySchemes).toEqual({ sessionToken: { type: 'http', scheme: 'bearer' } })
  })

  it('says so when an author required a scheme nothing defines, instead of publishing a broken document in silence', () => {
    const skipped: Array<{ what: string, reason: string }> = []

    const document: any = OpenApiGenerator.create(info, (entry) => skipped.push(entry))
      .addPath('get', '/a', protectedOperation('apiKeyAuth'))
      .build()

    expect(document.components).toBeUndefined()
    expect(skipped).toEqual([{ what: 'the security scheme "apiKeyAuth"', reason: expect.stringContaining('nothing defines it') }])
  })

  it('does not require anything of an operation that requires nothing', () => {
    const document: any = OpenApiGenerator.create(info)
      .addPath('get', '/a', { security: [], responses: { 200: { description: 'ok' } } })
      .addPath('get', '/b', { security: [{}], responses: { 200: { description: 'ok' } } })
      .build()

    expect(document.components).toBeUndefined()
  })
})

describe('a response that lists', () => {
  const item = z.object({ id: z.string() })

  it('is the array of what its schema describes', () => {
    const document: any = OpenApiGenerator.create(info)
      .addPath('get', '/tasks', { responses: { 200: { description: 'ok', schema: item, collection: true } } })
      .addPath('get', '/tasks/{id}', { responses: { 200: { description: 'ok', schema: item, collection: false } } })
      .addPath('get', '/other', { responses: { 200: { description: 'ok', schema: item } } })
      .build()

    const schemaAt = (path: string): any => document.paths[path].get.responses['200'].content['application/json'].schema

    expect(schemaAt('/tasks')).toEqual({ type: 'array', items: schemaAt('/other') })
    expect(schemaAt('/tasks/{id}').type).toBe('object')
    expect(schemaAt('/other').type).toBe('object')
  })

  it('has no body to wrap when its schema could not be described', () => {
    const unconvertible = { toJSONSchema: () => { throw new Error('no way') } }

    const document: any = OpenApiGenerator.create(info)
      .addPath('get', '/tasks', { responses: { 200: { description: 'ok', schema: unconvertible as any, collection: true } } })
      .build()

    expect(document.paths['/tasks'].get.responses['200']).toEqual({ description: 'ok' })
  })
})

describe('a schema from a library that cannot be converted', () => {
  const valibot: any = { kind: 'schema', type: 'object', '~standard': { version: 1, vendor: 'valibot' }, '~run': () => ({}) }

  it('is published as a marked placeholder and reported, in a request and in a response', () => {
    const skipped: Array<{ what: string, reason: string }> = []

    const document: any = OpenApiGenerator.create(info, (entry) => skipped.push(entry))
      .addPath('post', '/tasks', { request: { body: valibot }, responses: { 201: { description: 'ok', schema: valibot } } })
      .build()

    const operation = document.paths['/tasks'].post

    expect(operation.requestBody.content['application/json'].schema).toMatchObject({ 'x-stone-unconverted': 'valibot' })
    expect(operation.responses['201'].content['application/json'].schema).toMatchObject({ 'x-stone-unconverted': 'valibot' })
    expect(skipped.map((entry) => entry.what)).toEqual(['the request body', 'the 201 response'])
    expect(skipped[0].reason).toContain('valibot')
  })

  it('does not need anyone to be listening, a report nobody asked for is not an error', () => {
    expect(() => OpenApiGenerator.create(info).addPath('post', '/tasks', { request: { body: valibot } })).not.toThrow()
  })
})

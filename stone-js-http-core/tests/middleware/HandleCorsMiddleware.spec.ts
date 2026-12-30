import { Config } from '@stone-js/config'
import { getBlueprint, IBlueprint, IContainer, mergeBlueprints } from '@stone-js/core'
import { Cors } from '../../src/decorators/Cors'
import { HttpMethods } from '../../src/declarations'
import { IncomingHttpEvent } from '../../src/IncomingHttpEvent'
import { httpCoreBlueprint } from '../../src/options/HttpConfig'
import { OutgoingHttpResponse } from '../../src/OutgoingHttpResponse'
import { HandleCorsMiddleware } from '../../src/middleware/HandleCorsMiddleware'

// Make a blueprint
const makeBlueprint = (options: any): IBlueprint => {
  return {
    get: vi.fn().mockReturnValue({ ...httpCoreBlueprint.stone.http.cors, ...options })
  } as unknown as IBlueprint
}

describe('HandleCorsMiddleware', () => {
  let blueprint: any
  let outgoingResponse: OutgoingHttpResponse

  beforeEach(() => {
    blueprint = makeBlueprint({
      origin: '*',
      preflightContinue: true,
      methods: 'GET,HEAD,PUT,PATCH,POST,DELETE',
      successStatus: 204
    })
    outgoingResponse = OutgoingHttpResponse.create({ content: 'Hello World', statusCode: 200 })
  })

  it('should create an instance of HandleCorsMiddleware', () => {
    const middleware = new HandleCorsMiddleware({ blueprint })
    expect(middleware).toBeInstanceOf(HandleCorsMiddleware)
  })

  it('should add CORS headers to the response', async () => {
    const blueprint = makeBlueprint({
      origin: 'https://example.com',
      credentials: true,
      exposedHeaders: 'Accept,Content-Type',
      successStatus: 204
    })
    const incomingEvent = IncomingHttpEvent.create({
      ip: '127.0.0.1',
      source: {} as any,
      method: HttpMethods.GET,
      url: new URL('https://example.com'),
      headers: { origin: 'https://example.com' }
    })

    const middleware = new HandleCorsMiddleware({ blueprint })
    const next = vi.fn().mockImplementation((ctx) => outgoingResponse)
    const response = await middleware.handle(incomingEvent, next)

    expect(response?.getHeader('Access-Control-Allow-Credentials')).toBe('true')
    expect(response?.getHeader('Access-Control-Allow-Origin')).toBe('https://example.com')
    expect(response?.getHeader('Access-Control-Expose-Headers')).toBe('Accept,Content-Type')
  })

  it('should handle OPTIONS method and set preflight headers', async () => {
    const incomingEvent = IncomingHttpEvent.create({
      ip: '127.0.0.1',
      source: {} as any,
      method: HttpMethods.OPTIONS,
      url: new URL('https://example.com'),
      headers: { 'access-control-request-headers': 'Content-Type' }
    })

    const middleware = new HandleCorsMiddleware({ blueprint })
    const next = vi.fn().mockImplementation((ctx) => outgoingResponse)
    const response = await middleware.handle(incomingEvent, next)

    expect(response?.status).toBe(200)
    expect(response?.getHeader('Access-Control-Max-Age')).toBe('86400')
    expect(response?.getHeader('Access-Control-Allow-Origin')).toBe('*')
    expect(response?.getHeader('Vary')).toBe('Access-Control-Request-Headers')
    expect(response?.getHeader('Access-Control-Allow-Headers')).toBe('Content-Type')
    expect(response?.getHeader('Access-Control-Allow-Methods')).toBe('GET,HEAD,PUT,PATCH,POST,DELETE')
  })

  it('should handle OPTIONS method and set preflight headers and return the response on preflightStop', async () => {
    const blueprint = makeBlueprint({
      preflightStop: true,
      allowedHeaders: ['Content-Type'],
      successStatus: undefined,
      methods: ['GET', 'HEAD'],
      origin: ['https://example.com']
    })
    const incomingEvent = IncomingHttpEvent.create({
      ip: '127.0.0.1',
      source: {} as any,
      method: HttpMethods.OPTIONS,
      url: new URL('https://example.com'),
      headers: { origin: 'https://example.com' }
    })

    const middleware = new HandleCorsMiddleware({ blueprint })
    const next = vi.fn().mockImplementation((ctx) => outgoingResponse)
    const response = await middleware.handle(incomingEvent, next)

    expect(response?.status).toBe(204)
    expect(response?.getHeader('Vary')).toBe('Origin')
    expect(response?.getHeader('Access-Control-Max-Age')).toBe('86400')
    expect(response?.getHeader('Access-Control-Allow-Methods')).toBe('GET,HEAD')
    expect(response?.getHeader('Access-Control-Allow-Headers')).toBe('Content-Type')
    expect(response?.getHeader('Access-Control-Allow-Origin')).toBe('https://example.com')
  })

  it('should add credentials header if credentials option is true', async () => {
    const blueprint = makeBlueprint({
      origin: 'https://example.com',
      credentials: true,
      methods: undefined
    })
    const incomingEvent = IncomingHttpEvent.create({
      ip: '127.0.0.1',
      source: {} as any,
      method: HttpMethods.OPTIONS,
      url: new URL('https://example.com'),
      headers: { origin: 'https://example.com' }
    })

    const middleware = new HandleCorsMiddleware({ blueprint })
    const next = vi.fn().mockImplementation((ctx) => outgoingResponse)
    const response = await middleware.handle(incomingEvent, next)

    expect(response?.getHeader('Access-Control-Allow-Methods')).toBe('*')
    expect(response?.getHeader('Access-Control-Allow-Credentials')).toBe('true')
    expect(response?.getHeader('Vary')).toBe('Origin, Access-Control-Request-Headers')
    expect(response?.getHeader('Access-Control-Allow-Origin')).toBe('https://example.com')
  })

  it('should set exposed headers if configured', async () => {
    const blueprint = makeBlueprint({
      origin: ['https://example.org'],
      credentials: true,
      maxAge: 600,
      exposedHeaders: ['X-Custom-Header']
    })
    const incomingEvent = IncomingHttpEvent.create({
      ip: '127.0.0.1',
      source: {} as any,
      method: HttpMethods.OPTIONS,
      url: new URL('https://example.com'),
      headers: { origin: 'https://example.com' }
    })

    const middleware = new HandleCorsMiddleware({ blueprint })
    const next = vi.fn().mockImplementation((ctx) => outgoingResponse)
    const response = await middleware.handle(incomingEvent, next)

    expect(response?.getHeader('Vary')).toContain('Origin')
    expect(response?.getHeader('Access-Control-Allow-Origin')).toBeUndefined()
    expect(response?.getHeader('Access-Control-Expose-Headers')).toBe('X-Custom-Header')
  })

  it('should set max age if configured', async () => {
    const blueprint = makeBlueprint({
      origin: 12,
      credentials: true,
      maxAge: 600
    })
    const incomingEvent = IncomingHttpEvent.create({
      ip: '127.0.0.1',
      source: {} as any,
      method: HttpMethods.OPTIONS,
      url: new URL('https://example.com'),
      headers: { origin: 'https://example.com' }
    })

    const middleware = new HandleCorsMiddleware({ blueprint })
    const next = vi.fn().mockImplementation((ctx) => outgoingResponse)
    const response = await middleware.handle(incomingEvent, next)

    expect(response?.getHeader('Vary')).toContain('Origin')
    expect(response?.getHeader('Access-Control-Max-Age')).toBe('600')
    expect(response?.getHeader('Access-Control-Allow-Origin')).toBeUndefined()
  })
})

/**
 * What these tests read is the configuration a real application ends up with: a real `Config`, a
 * real event, a real response that has been prepared the way the kernel prepares it before any
 * kernel middleware sees it.
 */
describe('HandleCorsMiddleware, with the configuration an application really has', () => {
  const ORIGIN = 'https://app.example.com'

  const preflightEvent = (headers: Record<string, string> = {}): IncomingHttpEvent => IncomingHttpEvent.create({
    ip: '127.0.0.1',
    source: {} as any,
    method: HttpMethods.OPTIONS,
    url: new URL('https://api.example.com/tasks'),
    headers: { origin: ORIGIN, 'access-control-request-method': 'POST', ...headers }
  })

  /**
   * The handler's answer as the middleware receives it: already prepared, so `Content-Type`, `ETag`
   * and `Content-Length` are set from a body the preflight does not have.
   */
  const handlerAnswer = async (event: IncomingHttpEvent, blueprint: IBlueprint): Promise<OutgoingHttpResponse> => {
    // The only thing the response asks of the container while it prepares itself is the blueprint.
    const container = { make: () => blueprint } as unknown as IContainer
    return await OutgoingHttpResponse.create({ statusCode: 200, content: 'a handler body' }).prepare(event, container)
  }

  const answerPreflight = async (cors: unknown, headers: Record<string, string> = {}): Promise<OutgoingHttpResponse> => {
    const blueprint = Config.create({ stone: { http: { cors } } }) as unknown as IBlueprint
    const event = preflightEvent(headers)
    return await new HandleCorsMiddleware({ blueprint }).handle(event, async () => await handlerAnswer(event, blueprint))
  }

  const headersOf = (response: OutgoingHttpResponse): Record<string, string> => {
    return Object.fromEntries(Array.from(response.headers.entries()))
  }

  describe('defaults', () => {
    it('apply to what a policy set as one object leaves out', async () => {
      const response = await answerPreflight({ origin: [ORIGIN], preflightStop: true })

      expect(response.getHeader('Access-Control-Max-Age')).toBe('86400')
      expect(response.getHeader('Access-Control-Allow-Methods')).toBe('*')
      expect(Object.values(headersOf(response))).not.toContain('undefined')
    })

    it('are the same for a policy set as one object and for a bucket that carries every key', async () => {
      const everyKey = {
        origin: [ORIGIN],
        methods: [],
        maxAge: 86400,
        credentials: false,
        exposedHeaders: [],
        allowedHeaders: [],
        successStatus: 204,
        preflightStop: true
      }

      const partial = headersOf(await answerPreflight({ origin: [ORIGIN], preflightStop: true }))
      const complete = headersOf(await answerPreflight(everyKey))

      expect(partial).toEqual(complete)
    })

    it('apply when the application configured nothing at all', async () => {
      const response = await answerPreflight(undefined)

      expect(response.getHeader('Access-Control-Max-Age')).toBe('86400')
      expect(response.getHeader('Access-Control-Allow-Origin')).toBeUndefined()
    })

    it('are replaced by what the application gives, whatever it is', async () => {
      const response = await answerPreflight({ origin: [ORIGIN], maxAge: 0, methods: 'GET,POST' })

      expect(response.getHeader('Access-Control-Max-Age')).toBe('0')
      expect(response.getHeader('Access-Control-Allow-Methods')).toBe('GET,POST')
    })

    it('never produce a header whose value is undefined, null or empty', async () => {
      const response = await answerPreflight({ origin: [ORIGIN], maxAge: null, successStatus: undefined })

      expect(response.hasHeader('Access-Control-Max-Age')).toBe(false)
      expect(Object.values(headersOf(response))).not.toContain('undefined')
      expect(Object.values(headersOf(response))).not.toContain('null')
    })
  })

  describe('allowedHeaders', () => {
    it('given as a string, answers what the same list as an array answers', async () => {
      const asString = await answerPreflight({ origin: [ORIGIN], allowedHeaders: 'Content-Type, Authorization' }, { 'access-control-request-headers': 'x-asked' })
      const asArray = await answerPreflight({ origin: [ORIGIN], allowedHeaders: ['Content-Type', 'Authorization'] }, { 'access-control-request-headers': 'x-asked' })

      expect(asString.getHeader('Access-Control-Allow-Headers')).toBe('Content-Type,Authorization')
      expect(headersOf(asString)).toEqual(headersOf(asArray))
    })

    it('given as a string with stray separators, is tidied the same way', async () => {
      const response = await answerPreflight({ origin: [ORIGIN], allowedHeaders: ' Content-Type ,, Authorization ,' })

      expect(response.getHeader('Access-Control-Allow-Headers')).toBe('Content-Type,Authorization')
    })

    it('given as an empty string, is nothing configured: the request headers are echoed', async () => {
      const response = await answerPreflight({ origin: [ORIGIN], allowedHeaders: '  ' }, { 'access-control-request-headers': 'x-asked' })

      expect(response.getHeader('Access-Control-Allow-Headers')).toBe('x-asked')
      expect(response.getHeader('Vary')).toContain('Access-Control-Request-Headers')
    })
  })

  describe('a preflight answered by preflightStop', () => {
    it('carries no body, no content type and no etag, and keeps the CORS headers', async () => {
      const response = await answerPreflight({ origin: [ORIGIN], preflightStop: true })

      expect(response.statusCode).toBe(204)
      expect(response.content).toBe('')
      expect(response.hasHeader('Content-Type')).toBe(false)
      expect(response.hasHeader('ETag')).toBe(false)
      expect(response.hasHeader('Content-Length')).toBe(false)
      expect(response.getHeader('Access-Control-Allow-Origin')).toBe(ORIGIN)
      expect(response.getHeader('Access-Control-Max-Age')).toBe('86400')
    })

    it('with another success status, is empty and says so with Content-Length: 0', async () => {
      const response = await answerPreflight({ origin: [ORIGIN], preflightStop: true, successStatus: 200 })

      expect(response.statusCode).toBe(200)
      expect(response.content).toBe('')
      expect(response.getHeader('Content-Length')).toBe('0')
      expect(response.hasHeader('Content-Type')).toBe(false)
      expect(response.hasHeader('ETag')).toBe(false)
    })

    it('is not what an ordinary request gets: its response keeps its own headers', async () => {
      const blueprint = Config.create({ stone: { http: { cors: { origin: [ORIGIN], preflightStop: true } } } }) as unknown as IBlueprint
      const event = IncomingHttpEvent.create({
        ip: '127.0.0.1',
        source: {} as any,
        method: HttpMethods.GET,
        url: new URL('https://api.example.com/tasks'),
        headers: { origin: ORIGIN }
      })

      const response = await new HandleCorsMiddleware({ blueprint }).handle(event, async () => await handlerAnswer(event, blueprint))

      expect(response.statusCode).toBe(200)
      expect(response.content).toBe('a handler body')
      expect(response.hasHeader('Content-Type')).toBe(true)
      expect(response.hasHeader('ETag')).toBe(true)
      expect(response.getHeader('Access-Control-Allow-Origin')).toBe(ORIGIN)
      expect(response.hasHeader('Access-Control-Max-Age')).toBe(false)
    })
  })

  describe('@Cors, merged with the HTTP blueprint an adapter ships', () => {
    // An adapter blueprint spreads `httpCoreBlueprint`, and a decorator stack is merged bottom-up,
    // so a `@Cors` written below the adapter's decorator is merged BEFORE that blueprint. Anything
    // the blueprint says about CORS then lands on top of what `@Cors` declared.
    const declared = { origin: [ORIGIN], credentials: true, maxAge: 600, preflightStop: true, successStatus: 200 }

    const mergedWith = (...order: Array<'cors' | 'http'>): any => {
      @Cors(declared)
      // eslint-disable-next-line @typescript-eslint/no-extraneous-class
      class Decorated {}

      const parts = { cors: getBlueprint(Decorated, { stone: {} }), http: httpCoreBlueprint }
      return mergeBlueprints(...order.map((name) => parts[name]))
    }

    it.each([
      ['below the adapter', ['cors', 'http'] as const],
      ['above the adapter', ['http', 'cors'] as const]
    ])('keeps every option it declared when it is %s', (_where, order) => {
      const bucket = mergedWith(...order).stone.http.cors

      expect(bucket).toMatchObject(declared)
    })
  })
})

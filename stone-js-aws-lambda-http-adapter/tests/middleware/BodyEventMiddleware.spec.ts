import typeIs from 'type-is'
import { Mock } from 'vitest'
import { isMultipart, getCharset, resolveHttpMethodOverride } from '@stone-js/http-core'
import { AwsLambdaHttpAdapterContext } from '../../src/declarations'
import { BodyEventMiddleware } from '../../src/middleware/BodyEventMiddleware'
import { FilesEventMiddleware } from '../../src/middleware/FilesEventMiddleware'
import { AwsLambdaHttpAdapterError } from '../../src/errors/AwsLambdaHttpAdapterError'

vi.mock('raw-body')
vi.mock('co-body')

vi.mock('@stone-js/http-core', async (importOriginal) => ({
  // The rule that reads a body by its Content-Type is the real one: what it gives is what the tests check.
  parseRequestBody: (await importOriginal<typeof import('@stone-js/http-core')>()).parseRequestBody,
  // The size rule is the real one: what it makes of a value is tested on real events, in tests/behavior.
  resolveBodyLimit: (await importOriginal<typeof import('@stone-js/http-core')>()).resolveBodyLimit,
  getType: vi.fn(),
  getCharset: vi.fn(),
  isMultipart: vi.fn(),
  getHttpError: vi.fn(),
  refusalNotice: vi.fn(() => 'refusal line'),
  limitRefusalNotice: vi.fn(() => 'limit refusal line'),
  // The rule itself is tested on real events, in tests/behavior/methodOverride.spec.ts.
  resolveHttpMethodOverride: vi.fn()
}))

// Only `hasBody` is told what to answer: the rule that decides what a Content-Type is runs for real.
const hasBody = vi.spyOn(typeIs, 'hasBody')

describe('BodyEventMiddleware', () => {
  let next: Mock
  let mockBlueprint: any
  let logger: { info: Mock, debug: Mock }
  let middleware: BodyEventMiddleware
  let mockContext: AwsLambdaHttpAdapterContext

  beforeEach(() => {
    vi.mocked(resolveHttpMethodOverride).mockReset()
    mockBlueprint = {
      get: vi.fn(() => ({
        limit: '100kb',
        defaultCharset: 'utf-8'
      }))
    }

    logger = { info: vi.fn(), debug: vi.fn() }
    middleware = new BodyEventMiddleware({ blueprint: mockBlueprint, logger: logger as any })

    mockContext = {
      rawEvent: {
        headers: { 'content-type': 'application/json', 'content-length': '123' }
      },
      incomingEventBuilder: {
        add: vi.fn().mockReturnThis()
      }
    } as unknown as AwsLambdaHttpAdapterContext

    next = vi.fn()
  })

  it('should throw an error if context is missing required components', async () => {
    // @ts-expect-error
    mockContext.rawEvent = undefined

    await expect(middleware.handle(mockContext, next)).rejects.toThrow(AwsLambdaHttpAdapterError)

    // @ts-expect-error
    mockContext.rawEvent = {}
    // @ts-expect-error
    mockContext.incomingEventBuilder = null

    await expect(middleware.handle(mockContext, next)).rejects.toThrow(AwsLambdaHttpAdapterError)
  })

  it('should leave a multipart request to the uploads middleware when the adapter has one', async () => {
    vi.mocked(isMultipart).mockReturnValue(true)
    mockBlueprint.get = vi.fn(() => [{ module: FilesEventMiddleware, isClass: true }])

    await middleware.handle(mockContext, next)

    expect(isMultipart).toHaveBeenCalledWith(mockContext.rawEvent)
    expect(mockContext.incomingEventBuilder?.add).not.toHaveBeenCalledWith('body', expect.anything())
    expect(logger.info).not.toHaveBeenCalled()
    expect(next).toHaveBeenCalledWith(mockContext)
  })

  it('should leave a multipart request to a middleware that extends the uploads middleware', async () => {
    vi.mocked(isMultipart).mockReturnValue(true)
    class CustomUploads extends FilesEventMiddleware {}
    mockBlueprint.get = vi.fn(() => [{ module: CustomUploads, isClass: true }, { module: () => ({}), isFactory: true }])

    await middleware.handle(mockContext, next)

    expect(next).toHaveBeenCalledWith(mockContext)
  })

  it('should refuse a multipart request that nothing parses, with a 415 that says what to add', async () => {
    vi.mocked(isMultipart).mockReturnValue(true)
    mockBlueprint.get = vi.fn(() => [])

    const error: any = await middleware.handle(mockContext, next).catch((failure) => failure)

    expect(error).toBeInstanceOf(AwsLambdaHttpAdapterError)
    expect(error.statusCode).toBe(415)
    expect(error.expose).toBe(true)
    expect(error.message).toContain('MetaFilesEventMiddleware')
    expect(error.message).toContain('@stone-js/aws-lambda-http-adapter')
    expect(logger.info).toHaveBeenCalledWith('refusal line')
    expect(next).not.toHaveBeenCalled()
  })

  it('should parse and add empty object body to the event builder when request has no body', async () => {
    vi.mocked(isMultipart).mockReturnValue(false)
    hasBody.mockReturnValue(false)

    await middleware.handle(mockContext, next)

    expect(mockContext.incomingEventBuilder?.add).toHaveBeenCalledWith('body', {})
    expect(next).toHaveBeenCalledWith(mockContext)
  })

  it('logs when a payload is present but unreadable for lack of headers', async () => {
    // API Gateway sends `content-length` in practice, but a synthetic event or a hand-rolled invoker
    // may not, and the payload would then vanish without a trace.
    vi.mocked(isMultipart).mockReturnValue(false)
    hasBody.mockReturnValue(false)
    ;(mockContext.rawEvent as any).body = '{"vote":1}'

    await middleware.handle(mockContext, next)

    expect(logger.debug).toHaveBeenCalledWith(expect.stringContaining('content-length'))
    expect(mockContext.incomingEventBuilder?.add).toHaveBeenCalledWith('body', {})
  })

  it('stays silent when there is genuinely no payload', async () => {
    vi.mocked(isMultipart).mockReturnValue(false)
    hasBody.mockReturnValue(false)

    await middleware.handle(mockContext, next)

    expect(logger.debug).not.toHaveBeenCalled()
  })

  const readable = (contentType: string | undefined = 'application/json'): void => {
    vi.mocked(isMultipart).mockReturnValue(false)
    hasBody.mockReturnValue(true)
    vi.mocked(getCharset).mockReturnValue('utf-8')
    ;(mockContext.rawEvent as any).headers['content-type'] = contentType
  }

  const bodyAdded = (): any => (mockContext.incomingEventBuilder?.add as Mock).mock.calls.find(c => c[0] === 'body')?.[1]

  it('should leave a type nobody reads as an empty object body', async () => {
    readable('application/xml')
    mockContext.rawEvent.body = '<a/>'

    await middleware.handle(mockContext, next)

    expect(mockContext.incomingEventBuilder?.add).toHaveBeenCalledWith('body', {})
    expect(next).toHaveBeenCalledWith(mockContext)
  })

  it('should parse and add JSON body to the event builder', async () => {
    readable()
    mockContext.rawEvent.body = { key: 'value', $method$: 'PUT' }
    vi.mocked(resolveHttpMethodOverride).mockReturnValue('PUT')

    await middleware.handle(mockContext, next)

    expect(mockBlueprint.get).toHaveBeenCalledWith('stone.http.body', expect.any(Object))
    expect(mockContext.incomingEventBuilder?.add).toHaveBeenCalledWith('body', { key: 'value', $method$: 'PUT' })
    // The override is the one rule of `resolveHttpMethodOverride`, given what the request was sent with.
    expect(resolveHttpMethodOverride).toHaveBeenCalledWith(expect.objectContaining({ bodyOverride: 'PUT', allowed: expect.anything() }))
    expect(mockContext.incomingEventBuilder?.add).toHaveBeenCalledWith('method', 'PUT')
    expect(next).toHaveBeenCalledWith(mockContext)
  })

  it('should parse and add text body to the event builder', async () => {
    readable('text/html')
    mockContext.rawEvent.body = '<h1>Hello, world!</h1>'

    await middleware.handle(mockContext, next)

    expect(mockContext.incomingEventBuilder?.add).toHaveBeenCalledWith('body', '<h1>Hello, world!</h1>')
    expect(next).toHaveBeenCalledWith(mockContext)
  })

  it('should throw an error when body length exeeced the limit', async () => {
    vi.mocked(isMultipart).mockReturnValue(false)
    hasBody.mockReturnValue(true)
    mockBlueprint.get.mockReturnValueOnce({ limit: 10, defaultCharset: 'utf-8' }) // 10-byte limit, only for this call

    // A real oversized body: the limit is measured on the decoded byte length.
    mockContext.rawEvent.body = 'x'.repeat(50)

    await expect(async () => await middleware.handle(mockContext, next)).rejects.toThrow(AwsLambdaHttpAdapterError)
    expect(logger.info).toHaveBeenCalledWith('limit refusal line')
    expect(next).not.toHaveBeenCalledWith(mockContext)
  })

  it('should decode base64 body using encoding', async () => {
    readable('text/plain')
    mockContext.rawEvent.body = Buffer.from('hello world').toString('base64')
    mockContext.rawEvent.isBase64Encoded = true

    await middleware.handle(mockContext, next)

    expect(mockContext.incomingEventBuilder?.add).toHaveBeenCalledWith('body', 'hello world')
  })

  it('should decode a base64 body with the charset it declares', async () => {
    readable('text/plain; charset=iso-8859-1')
    vi.mocked(getCharset).mockReturnValue('iso-8859-1')
    mockContext.rawEvent.body = Buffer.from([0x63, 0x61, 0x66, 0xe9]).toString('base64')
    mockContext.rawEvent.isBase64Encoded = true

    await middleware.handle(mockContext, next)

    expect(bodyAdded()).toBe('café')
  })

  it('should parse urlencoded body into a plain object', async () => {
    readable('application/x-www-form-urlencoded')
    mockContext.rawEvent.body = 'key=value&foo=bar&foo=baz'

    await middleware.handle(mockContext, next)

    expect(bodyAdded()).toEqual({ key: 'value', foo: ['bar', 'baz'] })
    expect(Object.getPrototypeOf(bodyAdded())).toBe(Object.prototype)
  })

  it('should read the $method$ field of a form as the override asked for', async () => {
    readable('application/x-www-form-urlencoded')
    mockContext.rawEvent.body = '$method$=DELETE'

    await middleware.handle(mockContext, next)

    expect(resolveHttpMethodOverride).toHaveBeenCalledWith(expect.objectContaining({ bodyOverride: 'DELETE' }))
  })

  it('should parse binary body into Buffer', async () => {
    readable('application/octet-stream')
    mockContext.rawEvent.body = 'hello'

    await middleware.handle(mockContext, next)

    const buffer = bodyAdded()

    expect(buffer).toBeInstanceOf(Uint8Array)
    expect(Buffer.from(buffer).toString()).toBe('hello')
  })

  it('should throw AwsLambdaHttpAdapterError when JSON parsing fails', async () => {
    readable()
    mockContext.rawEvent.body = '{ invalid json'

    await expect(middleware.handle(mockContext, next))
      .rejects.toThrow(AwsLambdaHttpAdapterError)
  })

  it('answers 400 to a JSON scalar, and 415 to a charset nobody can decode', async () => {
    readable()
    mockContext.rawEvent.body = '5'
    const scalar: any = await middleware.handle(mockContext, next).catch((e: unknown) => e)

    readable('text/plain; charset=klingon')
    vi.mocked(getCharset).mockReturnValue('klingon')
    mockContext.rawEvent.body = Buffer.from('x').toString('base64')
    mockContext.rawEvent.isBase64Encoded = true
    const charset: any = await middleware.handle(mockContext, next).catch((e: unknown) => e)

    expect(scalar).toMatchObject({ statusCode: 400 })
    expect(charset).toMatchObject({ statusCode: 415 })
  })

  it('should stringify object body before parsing', async () => {
    readable()
    mockContext.rawEvent.body = { key: 'value' }

    await middleware.handle(mockContext, next)

    expect(mockContext.incomingEventBuilder?.add).toHaveBeenCalledWith('body', { key: 'value' })
  })

  it('should read a body that is neither text nor an object as no body', async () => {
    readable()
    mockContext.rawEvent.body = 42 as any

    await middleware.handle(mockContext, next)

    expect(mockContext.incomingEventBuilder?.add).toHaveBeenCalledWith('body', {})
  })
})

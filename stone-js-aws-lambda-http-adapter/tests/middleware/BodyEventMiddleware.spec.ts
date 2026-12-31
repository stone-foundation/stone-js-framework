import typeIs from 'type-is'
import { Mock } from 'vitest'
import { isMultipart, getCharset, resolveHttpMethodOverride } from '@stone-js/http-core'
import { AwsLambdaHttpAdapterContext } from '../../src/declarations'
import { BodyEventMiddleware } from '../../src/middleware/BodyEventMiddleware'
import { FilesEventMiddleware } from '../../src/middleware/FilesEventMiddleware'
import { AwsLambdaHttpAdapterError } from '../../src/errors/AwsLambdaHttpAdapterError'

vi.mock('type-is')
vi.mock('raw-body')
vi.mock('co-body')

vi.mock('@stone-js/http-core', async () => ({
  // The size rule is the real one: what it makes of a value is tested on real events, in tests/behavior.
  resolveBodyLimit: (await vi.importActual<typeof import('@stone-js/http-core')>('@stone-js/http-core')).resolveBodyLimit,
  getType: vi.fn(),
  getCharset: vi.fn(),
  isMultipart: vi.fn(),
  getHttpError: vi.fn(),
  refusalNotice: vi.fn(() => 'refusal line'),
  limitRefusalNotice: vi.fn(() => 'limit refusal line'),
  // The rule itself is tested on real events, in tests/behavior/methodOverride.spec.ts.
  resolveHttpMethodOverride: vi.fn()
}))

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
        defaultType: 'json',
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
    vi.mocked(typeIs.hasBody).mockReturnValue(false)

    await middleware.handle(mockContext, next)

    expect(mockContext.incomingEventBuilder?.add).toHaveBeenCalledWith('body', {})
    expect(next).toHaveBeenCalledWith(mockContext)
  })

  it('logs when a payload is present but unreadable for lack of headers', async () => {
    // API Gateway sends `content-length` in practice, but a synthetic event or a hand-rolled invoker
    // may not, and the payload would then vanish without a trace.
    vi.mocked(isMultipart).mockReturnValue(false)
    vi.mocked(typeIs.hasBody).mockReturnValue(false)
    ;(mockContext.rawEvent as any).body = '{"vote":1}'

    await middleware.handle(mockContext, next)

    expect(logger.debug).toHaveBeenCalledWith(expect.stringContaining('content-length'))
    expect(mockContext.incomingEventBuilder?.add).toHaveBeenCalledWith('body', {})
  })

  it('stays silent when there is genuinely no payload', async () => {
    vi.mocked(isMultipart).mockReturnValue(false)
    vi.mocked(typeIs.hasBody).mockReturnValue(false)

    await middleware.handle(mockContext, next)

    expect(logger.debug).not.toHaveBeenCalled()
  })

  it('should parse and add empty object body to the event builder on invalid type', async () => {
    vi.mocked(isMultipart).mockReturnValue(false)
    vi.mocked(typeIs.hasBody).mockReturnValue(true)
    vi.mocked(typeIs.is).mockReturnValue(false)

    await middleware.handle(mockContext, next)

    expect(mockContext.incomingEventBuilder?.add).toHaveBeenCalledWith('body', {})
    expect(next).toHaveBeenCalledWith(mockContext)
  })

  it('should parse and add JSON body to the event builder', async () => {
    vi.mocked(isMultipart).mockReturnValue(false)
    vi.mocked(typeIs.hasBody).mockReturnValue(true)
    vi.mocked(getCharset).mockReturnValue('utf-8')
    vi.mocked(typeIs.is).mockReturnValue('json')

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
    vi.mocked(isMultipart).mockReturnValue(false)
    vi.mocked(typeIs.hasBody).mockReturnValue(true)
    vi.mocked(getCharset).mockReturnValue('utf-8')
    vi.mocked(typeIs).mockReturnValue('text')

    mockContext.rawEvent.body = '<h1>Hello, world!</h1>'

    await middleware.handle(mockContext, next)

    expect(mockContext.incomingEventBuilder?.add).toHaveBeenCalledWith('body', '<h1>Hello, world!</h1>')
    expect(next).toHaveBeenCalledWith(mockContext)
  })

  it('should throw an error when body length exeeced the limit', async () => {
    vi.mocked(isMultipart).mockReturnValue(false)
    vi.mocked(typeIs.hasBody).mockReturnValue(true)
    vi.mocked(typeIs.is).mockReturnValue('sting')
    mockBlueprint.get.mockReturnValueOnce({ limit: 10, defaultType: 'json', defaultCharset: 'utf-8' }) // 10-byte limit, only for this call

    // A real oversized body: the limit is measured on the decoded byte length.
    mockContext.rawEvent.body = 'x'.repeat(50)

    await expect(async () => await middleware.handle(mockContext, next)).rejects.toThrow(AwsLambdaHttpAdapterError)
    expect(logger.info).toHaveBeenCalledWith('limit refusal line')
    expect(next).not.toHaveBeenCalledWith(mockContext)
  })

  it('should decode base64 body using encoding', async () => {
    vi.mocked(isMultipart).mockReturnValue(false)
    vi.mocked(typeIs.hasBody).mockReturnValue(true)
    vi.mocked(typeIs).mockReturnValue('text')
    vi.mocked(getCharset).mockReturnValue('utf-8')

    const base64 = Buffer.from('hello world').toString('base64')

    mockContext.rawEvent.body = base64
    mockContext.rawEvent.isBase64Encoded = true

    await middleware.handle(mockContext, next)

    expect(mockContext.incomingEventBuilder?.add).toHaveBeenCalledWith('body', 'hello world')
  })

  it('should parse urlencoded body into URLSearchParams', async () => {
    vi.mocked(isMultipart).mockReturnValue(false)
    vi.mocked(typeIs.hasBody).mockReturnValue(true)
    vi.mocked(typeIs).mockReturnValue('urlencoded')
    vi.mocked(getCharset).mockReturnValue('utf-8')

    mockContext.rawEvent.body = 'key=value&foo=bar'

    await middleware.handle(mockContext, next)

    const call = (mockContext.incomingEventBuilder?.add as Mock).mock.calls.find(c => c[0] === 'body')
    const params = call?.[1]

    expect(params).toBeInstanceOf(URLSearchParams)
    expect(params.get('key')).toBe('value')
    expect(params.get('foo')).toBe('bar')
  })

  it('should parse binary body into Buffer', async () => {
    vi.mocked(isMultipart).mockReturnValue(false)
    vi.mocked(typeIs.hasBody).mockReturnValue(true)
    vi.mocked(typeIs).mockReturnValue('bin')
    vi.mocked(getCharset).mockReturnValue('utf-8')

    mockContext.rawEvent.body = 'hello'

    await middleware.handle(mockContext, next)

    const call = (mockContext.incomingEventBuilder?.add as Mock).mock.calls.find(c => c[0] === 'body')
    const buffer = call?.[1]

    expect(Buffer.isBuffer(buffer)).toBe(true)
    expect(buffer.toString()).toBe('hello')
  })

  it('should return empty object for unknown type', async () => {
    vi.mocked(isMultipart).mockReturnValue(false)
    vi.mocked(typeIs.hasBody).mockReturnValue(true)
    vi.mocked(typeIs).mockReturnValue('unknown-type')
    vi.mocked(getCharset).mockReturnValue('utf-8')

    mockContext.rawEvent.body = 'whatever'

    await middleware.handle(mockContext, next)

    expect(mockContext.incomingEventBuilder?.add).toHaveBeenCalledWith('body', {})
  })

  it('should throw AwsLambdaHttpAdapterError when JSON parsing fails', async () => {
    vi.mocked(isMultipart).mockReturnValue(false)
    vi.mocked(typeIs.hasBody).mockReturnValue(true)
    vi.mocked(typeIs).mockReturnValue('json')
    vi.mocked(getCharset).mockReturnValue('utf-8')

    mockContext.rawEvent.body = '{ invalid json'

    await expect(middleware.handle(mockContext, next))
      .rejects.toThrow(AwsLambdaHttpAdapterError)
  })

  it('should stringify object body before parsing', async () => {
    vi.mocked(isMultipart).mockReturnValue(false)
    vi.mocked(typeIs.hasBody).mockReturnValue(true)
    vi.mocked(typeIs).mockReturnValue('json')
    vi.mocked(getCharset).mockReturnValue('utf-8')

    mockContext.rawEvent.body = { key: 'value' }

    await middleware.handle(mockContext, next)

    expect(mockContext.incomingEventBuilder?.add).toHaveBeenCalledWith('body', { key: 'value' })
  })
})

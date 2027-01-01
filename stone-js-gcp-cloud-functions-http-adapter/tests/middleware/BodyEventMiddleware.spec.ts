import typeIs from 'type-is'
import { Mock } from 'vitest'
import rawBody from 'raw-body'
import bodyParser from 'co-body'
import { isMultipart } from '@stone-js/http-core'
import { GcpCloudFunctionsHttpAdapterContext } from '../../src/declarations'
import { BodyEventMiddleware } from '../../src/middleware/BodyEventMiddleware'
import { GcpCloudFunctionsHttpAdapterError } from '../../src/errors/GcpCloudFunctionsHttpAdapterError'

vi.mock('raw-body')
vi.mock('co-body')

vi.mock('@stone-js/http-core', async (importOriginal) => ({
  // The rules that read a body by its Content-Type are the real ones: what they give is what the tests check.
  ...(await importOriginal<typeof import('@stone-js/http-core')>()),
  isMultipart: vi.fn()
}))

// Only `hasBody` is told what to answer: the rule that decides what a Content-Type is runs for real.
const hasBody = vi.spyOn(typeIs, 'hasBody')

describe('BodyEventMiddleware', () => {
  let middleware: BodyEventMiddleware
  let mockBlueprint: any
  let blueprintOptions: Record<string, unknown>
  let mockContext: GcpCloudFunctionsHttpAdapterContext
  let next: Mock

  const rawEvent = (): any => mockContext.rawEvent

  const added = (key: string): unknown => {
    const call = (mockContext.incomingEventBuilder?.add as Mock).mock.calls.find(([name]) => name === key)
    return call?.[1]
  }

  beforeEach(() => {
    vi.mocked(isMultipart).mockReset().mockReturnValue(false)
    vi.mocked(rawBody).mockReset()
    vi.mocked(bodyParser.text).mockReset()
    hasBody.mockReset().mockReturnValue(true)

    blueprintOptions = {
      'stone.http.body': { limit: '100kb', defaultCharset: 'utf-8' },
      'stone.http.allowMethodOverride': false
    }

    mockBlueprint = {
      get: vi.fn((key: string, fallback?: unknown) => blueprintOptions[key] ?? fallback)
    }

    middleware = new BodyEventMiddleware({ blueprint: mockBlueprint })

    mockContext = {
      rawEvent: {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'content-length': '123' }
      },
      incomingEventBuilder: {
        add: vi.fn().mockReturnThis()
      }
    } as unknown as GcpCloudFunctionsHttpAdapterContext

    next = vi.fn()
  })

  it('should throw an error if context is missing required components', async () => {
    // @ts-expect-error
    mockContext.rawEvent = undefined

    await expect(middleware.handle(mockContext, next)).rejects.toThrow(GcpCloudFunctionsHttpAdapterError)

    // @ts-expect-error
    mockContext.rawEvent = {}
    // @ts-expect-error
    mockContext.incomingEventBuilder = null

    await expect(middleware.handle(mockContext, next)).rejects.toThrow(GcpCloudFunctionsHttpAdapterError)
  })

  it('should skip body parsing if the request is multipart', async () => {
    vi.mocked(isMultipart).mockReturnValue(true)

    await middleware.handle(mockContext, next)

    expect(isMultipart).toHaveBeenCalledWith(mockContext.rawEvent)
    expect(mockContext.incomingEventBuilder?.add).not.toHaveBeenCalledWith('body', expect.anything())
    expect(next).toHaveBeenCalledWith(mockContext)
  })

  it('should add an empty object body when the request has no body', async () => {
    hasBody.mockReturnValue(false)

    await middleware.handle(mockContext, next)

    expect(added('body')).toEqual({})
    expect(next).toHaveBeenCalledWith(mockContext)
  })

  it('should read any text type as a string, by the rule every adapter shares', async () => {
    rawEvent().headers['content-type'] = 'text/html'
    rawEvent().rawBody = Buffer.from('<p>hello</p>')

    await middleware.handle(mockContext, next)

    expect(added('body')).toBe('<p>hello</p>')
  })

  it('should leave an unknown content type as an empty object', async () => {
    rawEvent().headers['content-type'] = 'application/x-unknown'
    rawEvent().rawBody = Buffer.from('<x/>')

    await middleware.handle(mockContext, next)

    expect(added('body')).toEqual({})
  })

  it('reads the JSON of the live stream when the Functions Framework left nothing', async () => {
    vi.mocked(bodyParser.text).mockResolvedValue('{"key":"value"}' as any)

    await middleware.handle(mockContext, next)

    expect(bodyParser.text).toHaveBeenCalledWith(mockContext.rawEvent, { limit: 102400, encoding: 'utf-8' })
    expect(added('body')).toEqual({ key: 'value' })
    expect(added('metadata')).toEqual({ rawBody: '{"key":"value"}' })
    expect(next).toHaveBeenCalledWith(mockContext)
  })

  it('reads the text of the live stream as a string', async () => {
    rawEvent().headers['content-type'] = 'text/plain'
    vi.mocked(bodyParser.text).mockResolvedValue('Hello, world!' as any)

    await middleware.handle(mockContext, next)

    expect(added('body')).toBe('Hello, world!')
  })

  it('reads the form of the live stream as a flat object', async () => {
    rawEvent().headers['content-type'] = 'application/x-www-form-urlencoded'
    vi.mocked(bodyParser.text).mockResolvedValue('name=test&x=1&x=2' as any)

    await middleware.handle(mockContext, next)

    expect(added('body')).toEqual({ name: 'test', x: ['1', '2'] })
  })

  it('reads the bytes of a binary live stream', async () => {
    rawEvent().headers['content-type'] = 'application/octet-stream'
    vi.mocked(rawBody).mockResolvedValue(Buffer.from('binary data'))

    await middleware.handle(mockContext, next)

    expect(rawBody).toHaveBeenCalledWith(mockContext.rawEvent, { length: '123', limit: 102400 })
    expect(added('body')).toEqual(Buffer.from('binary data'))
  })

  it('does not read the live stream of a content type nothing reads', async () => {
    rawEvent().headers['content-type'] = 'application/x-unknown'

    await middleware.handle(mockContext, next)

    expect(bodyParser.text).not.toHaveBeenCalled()
    expect(added('body')).toEqual({})
  })

  it('refuses the live stream of a body that is not valid JSON, with a 400 and no byte of it', async () => {
    vi.mocked(bodyParser.text).mockResolvedValue('{"secret":' as any)

    const failure = await middleware.handle(mockContext, next).catch((error: any) => error)

    expect(failure).toBeInstanceOf(GcpCloudFunctionsHttpAdapterError)
    expect(failure.message).toMatch(/^Failed to parse the request body: The request body is not valid JSON/)
    expect(failure.message).not.toContain('secret')
    expect(failure.cause.statusCode).toBe(400)
  })

  it('applies a safe method override from a POST form body', async () => {
    blueprintOptions['stone.http.allowMethodOverride'] = true
    rawEvent().headers['content-type'] = 'application/x-www-form-urlencoded'
    rawEvent().rawBody = Buffer.from('$method$=DELETE')

    await middleware.handle(mockContext, next)

    expect(mockContext.incomingEventBuilder?.add).toHaveBeenCalledWith('method', 'DELETE')
  })

  it('does not apply a method override unless it is enabled', async () => {
    rawEvent().headers['content-type'] = 'application/x-www-form-urlencoded'
    rawEvent().rawBody = Buffer.from('$method$=DELETE')

    await middleware.handle(mockContext, next)

    expect(mockContext.incomingEventBuilder?.add).not.toHaveBeenCalledWith('method', expect.anything())
  })

  it('wraps a failure of the live stream as a GcpCloudFunctionsHttpAdapterError', async () => {
    vi.mocked(bodyParser.text).mockRejectedValue(new Error('stream broke'))

    await expect(middleware.handle(mockContext, next)).rejects.toThrow(GcpCloudFunctionsHttpAdapterError)
  })

  it('wraps a non-Error rejection too', async () => {
    vi.mocked(bodyParser.text).mockRejectedValue('boom' as any)

    await expect(middleware.handle(mockContext, next)).rejects.toThrow('Failed to parse the request body: boom')
  })

  it('does not let the error carry the body the stream parser kept on it', async () => {
    const parserError = Object.assign(new Error('bad'), { body: '{"secret":1}' })
    vi.mocked(bodyParser.text).mockRejectedValue(parserError)

    const failure = await middleware.handle(mockContext, next).catch((error: any) => error)

    expect(failure.cause.body).toBeUndefined()
  })

  it('uses the body the Functions Framework parsed when it left no bytes', async () => {
    rawEvent().body = { key: 'value' }

    await middleware.handle(mockContext, next)

    expect(added('body')).toEqual({ key: 'value' })
    expect(added('metadata')).toEqual({ rawBody: undefined })
    expect(bodyParser.text).not.toHaveBeenCalled()
    expect(next).toHaveBeenCalledWith(mockContext)
  })

  it('exposes the untouched payload next to a body the framework parsed', async () => {
    rawEvent().body = { key: 'value' }
    rawEvent().rawBody = Buffer.alloc(0)

    await middleware.handle(mockContext, next)

    expect(added('body')).toEqual({ key: 'value' })
    expect(added('metadata')).toEqual({ rawBody: '' })
  })

  it('reads the bytes the Functions Framework kept, not the body it parsed from them', async () => {
    // The framework parsed `+json` as a string and a form with its own rules: the bytes are what is read.
    rawEvent().headers['content-type'] = 'application/vnd.api+json'
    rawEvent().body = '{"a":1}'
    rawEvent().rawBody = Buffer.from('{"a":1}')

    await middleware.handle(mockContext, next)

    expect(added('body')).toEqual({ a: 1 })
    expect(added('metadata')).toEqual({ rawBody: '{"a":1}' })
  })

  it('parses a urlencoded rawBody buffer as a flat object', async () => {
    rawEvent().headers['content-type'] = 'application/x-www-form-urlencoded'
    rawEvent().rawBody = Buffer.from('name=test&x=1')

    await middleware.handle(mockContext, next)

    expect(added('body')).toEqual({ name: 'test', x: '1' })
  })

  it('parses a text rawBody buffer', async () => {
    rawEvent().headers['content-type'] = 'text/plain'
    rawEvent().rawBody = Buffer.from('hello')

    await middleware.handle(mockContext, next)

    expect(added('body')).toBe('hello')
  })

  it('gives the bytes of a binary rawBody', async () => {
    rawEvent().headers['content-type'] = 'application/octet-stream'
    rawEvent().rawBody = Buffer.from('bin')

    await middleware.handle(mockContext, next)

    expect(added('body')).toEqual(Buffer.from('bin'))
  })

  it('refuses a rawBody that is a scalar JSON value', async () => {
    rawEvent().rawBody = Buffer.from('"just a string"')

    await expect(middleware.handle(mockContext, next)).rejects.toThrow(/only an object or an array is accepted/)
  })

  it('throws when the rawBody buffer exceeds the configured limit, with a 413', async () => {
    blueprintOptions['stone.http.body'] = { limit: '2b', defaultCharset: 'utf-8' }
    rawEvent().rawBody = Buffer.from('way too large')

    const failure = await middleware.handle(mockContext, next).catch((error: any) => error)

    expect(failure).toBeInstanceOf(GcpCloudFunctionsHttpAdapterError)
    expect(failure.cause.status).toBe(413)
  })

  it('refuses a limit that is not a size, and names the key', async () => {
    blueprintOptions['stone.http.body'] = { limit: 'unparsable', defaultCharset: 'utf-8' }
    rawEvent().rawBody = Buffer.from('{"a":1}')

    await expect(middleware.handle(mockContext, next)).rejects.toThrow(/stone\.http\.body\.limit/)
    expect(next).not.toHaveBeenCalled()
  })
})

import bytes from 'bytes'
import typeIs from 'type-is'
import { Mock } from 'vitest'
import rawBody from 'raw-body'
import bodyParser from 'co-body'
import { isMultipart, getCharset, HttpError } from '@stone-js/http-core'
import { NodeHttpAdapterContext } from '../../src/declarations'
import { NodeHttpAdapterError } from '../../src/errors/NodeHttpAdapterError'
import { BodyEventMiddleware } from '../../src/middleware/BodyEventMiddleware'
import { FilesEventMiddleware } from '../../src/middleware/FilesEventMiddleware'

vi.mock('bytes')
vi.mock('type-is')
vi.mock('co-body')
vi.mock('raw-body')

vi.mock('@stone-js/http-core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@stone-js/http-core')>()),
  getCharset: vi.fn(),
  isMultipart: vi.fn()
}))

describe('BodyEventMiddleware', () => {
  let infos: string[]
  let middleware: BodyEventMiddleware
  let mockBlueprint: any
  let mockContext: NodeHttpAdapterContext
  let next: Mock

  beforeEach(() => {
    mockBlueprint = {
      get: vi.fn(() => ({
        limit: '100kb',
        defaultType: 'json',
        defaultCharset: 'utf-8'
      }))
    }

    infos = []
    middleware = new BodyEventMiddleware({ blueprint: mockBlueprint, logger: { info: (message: string) => { infos.push(message) } } as any })

    mockContext = {
      rawEvent: {
        headers: { 'content-type': 'application/json', 'content-length': '123' }
      },
      incomingEventBuilder: {
        add: vi.fn().mockReturnThis()
      }
    } as unknown as NodeHttpAdapterContext

    next = vi.fn()
  })

  it('should throw an error if context is missing required components', async () => {
    // @ts-expect-error
    mockContext.rawEvent = undefined

    await expect(middleware.handle(mockContext, next)).rejects.toThrow(NodeHttpAdapterError)

    // @ts-expect-error
    mockContext.rawEvent = {}
    // @ts-expect-error
    mockContext.incomingEventBuilder = null

    await expect(middleware.handle(mockContext, next)).rejects.toThrow(NodeHttpAdapterError)
  })

  it('should leave a multipart request to the files parser when one is registered', async () => {
    vi.mocked(isMultipart).mockReturnValue(true)
    mockBlueprint.get = vi.fn(() => [{ module: FilesEventMiddleware, isClass: true }])

    await middleware.handle(mockContext, next)

    expect(isMultipart).toHaveBeenCalledWith(mockContext.rawEvent)
    expect(mockContext.incomingEventBuilder?.add).not.toHaveBeenCalledWith('body', expect.anything())
    expect(next).toHaveBeenCalledWith(mockContext)
    expect(infos).toEqual([])
  })

  it('should refuse a multipart request with 415 when nothing parses it, instead of dropping it', async () => {
    vi.mocked(isMultipart).mockReturnValue(true)
    mockBlueprint.get = vi.fn(() => [])

    const refusal = await middleware.handle(mockContext, next).catch((error: unknown) => error)

    expect(refusal).toBeInstanceOf(HttpError)
    expect(refusal).toMatchObject({ statusCode: 415, expose: true })
    expect(next).not.toHaveBeenCalled()
    expect(infos).toHaveLength(1)
    expect(infos[0]).toContain('Request refused with 415')
    expect(infos[0]).toContain('MetaFilesEventMiddleware')
  })

  it('should parse and add empty object body to the event builder when request has no body', async () => {
    vi.mocked(isMultipart).mockReturnValue(false)
    vi.mocked(typeIs.hasBody).mockReturnValue(false)

    await middleware.handle(mockContext, next)

    expect(mockContext.incomingEventBuilder?.add).toHaveBeenCalledWith('body', {})
    expect(next).toHaveBeenCalledWith(mockContext)
  })

  it('should parse and add empty object body to the event builder on invalid type', async () => {
    vi.mocked(isMultipart).mockReturnValue(false)
    vi.mocked(typeIs.hasBody).mockReturnValue(true)
    vi.mocked(typeIs).mockReturnValue('html')

    await middleware.handle(mockContext, next)

    expect(mockContext.incomingEventBuilder?.add).toHaveBeenCalledWith('body', {})
    expect(next).toHaveBeenCalledWith(mockContext)
  })

  it('should parse and add JSON body to the event builder', async () => {
    vi.mocked(isMultipart).mockReturnValue(false)
    vi.mocked(typeIs.hasBody).mockReturnValue(true)
    vi.mocked(bytes.parse).mockReturnValue(102400)
    vi.mocked(getCharset).mockReturnValue('utf-8')
    vi.mocked(typeIs).mockReturnValue(null)
    vi.mocked(bodyParser.json).mockResolvedValue({ parsed: { key: 'value' }, raw: '{"key":"value"}' } as any)

    await middleware.handle(mockContext, next)

    expect(mockBlueprint.get).toHaveBeenCalledWith('stone.http.body', expect.any(Object))
    expect(bodyParser.json).toHaveBeenCalledWith(mockContext.rawEvent, { limit: 102400, encoding: 'utf-8', returnRawBody: true })
    expect(mockContext.incomingEventBuilder?.add).toHaveBeenCalledWith('body', { key: 'value' })
    expect(mockContext.incomingEventBuilder?.add).toHaveBeenCalledWith('metadata', { rawBody: '{"key":"value"}' })
    expect(next).toHaveBeenCalledWith(mockContext)
  })

  it('should parse and add text body to the event builder', async () => {
    vi.mocked(isMultipart).mockReturnValue(false)
    vi.mocked(typeIs.hasBody).mockReturnValue(true)
    vi.mocked(bytes.parse).mockReturnValue(102400)
    vi.mocked(getCharset).mockReturnValue('utf-8')
    vi.mocked(typeIs).mockReturnValue('text')
    vi.mocked(bodyParser.text).mockResolvedValue({ parsed: 'Hello, world!', raw: 'Hello, world!' } as any)

    await middleware.handle(mockContext, next)

    expect(bodyParser.text).toHaveBeenCalledWith(mockContext.rawEvent, { limit: 102400, encoding: 'utf-8', returnRawBody: true })
    expect(mockContext.incomingEventBuilder?.add).toHaveBeenCalledWith('body', 'Hello, world!')
    expect(next).toHaveBeenCalledWith(mockContext)
  })

  it('should parse and add URL-encoded form body to the event builder', async () => {
    vi.mocked(isMultipart).mockReturnValue(false)
    vi.mocked(typeIs.hasBody).mockReturnValue(true)
    vi.mocked(bytes.parse).mockReturnValue(102400)
    vi.mocked(getCharset).mockReturnValue('utf-8')
    vi.mocked(typeIs).mockReturnValue('urlencoded')
    vi.mocked(bodyParser.form).mockResolvedValue({ parsed: { name: 'test' }, raw: 'name=test' } as any)

    await middleware.handle(mockContext, next)

    expect(bodyParser.form).toHaveBeenCalledWith(mockContext.rawEvent, { limit: 102400, encoding: 'utf-8', returnRawBody: true })
    expect(mockContext.incomingEventBuilder?.add).toHaveBeenCalledWith('body', { name: 'test' })
    expect(next).toHaveBeenCalledWith(mockContext)
  })

  it('should parse binary body', async () => {
    vi.mocked(isMultipart).mockReturnValue(false)
    vi.mocked(typeIs.hasBody).mockReturnValue(true)
    vi.mocked(bytes.parse).mockReturnValue(102400)
    vi.mocked(getCharset).mockReturnValue('utf-8')
    vi.mocked(typeIs).mockReturnValue('bin')
    vi.mocked(rawBody).mockResolvedValue(Buffer.from('binary data'))

    await middleware.handle(mockContext, next)

    expect(rawBody).toHaveBeenCalledWith(mockContext.rawEvent, { length: '123', limit: 102400 })
    expect(mockContext.incomingEventBuilder?.add).toHaveBeenCalledWith('body', Buffer.from('binary data'))
    expect(next).toHaveBeenCalledWith(mockContext)
  })

  it('applies a safe method override from a POST form body', async () => {
    (mockContext.rawEvent as any).method = 'POST'
    vi.mocked(isMultipart).mockReturnValue(false)
    vi.mocked(typeIs.hasBody).mockReturnValue(true)
    vi.mocked(bytes.parse).mockReturnValue(102400)
    vi.mocked(getCharset).mockReturnValue('utf-8')
    vi.mocked(typeIs).mockReturnValue('urlencoded')
    vi.mocked(bodyParser.form).mockResolvedValue({ parsed: { $method$: 'DELETE' }, raw: '$method$=DELETE' } as any)

    await middleware.handle(mockContext, next)

    expect(mockContext.incomingEventBuilder?.add).toHaveBeenCalledWith('method', 'DELETE')
  })

  it('should handle body parsing errors and throw NodeHttpAdapterError', async () => {
    const mockError = new Error('Invalid JSON')
    vi.mocked(isMultipart).mockReturnValue(false)
    vi.mocked(typeIs.hasBody).mockReturnValue(true)
    vi.mocked(bytes.parse).mockReturnValue(102400)
    vi.mocked(getCharset).mockReturnValue('utf-8')
    vi.mocked(typeIs).mockReturnValue('json')
    vi.mocked(bodyParser.json).mockRejectedValue(mockError)

    await expect(middleware.handle(mockContext, next)).rejects.toThrow(NodeHttpAdapterError)
  })

  it('wraps a non-Error parsing rejection too', async () => {
    vi.mocked(isMultipart).mockReturnValue(false)
    vi.mocked(typeIs.hasBody).mockReturnValue(true)
    vi.mocked(bytes.parse).mockReturnValue(102400)
    vi.mocked(getCharset).mockReturnValue('utf-8')
    vi.mocked(typeIs).mockReturnValue('json')
    vi.mocked(bodyParser.json).mockRejectedValue('boom' as any)

    await expect(middleware.handle(mockContext, next)).rejects.toThrow(NodeHttpAdapterError)
  })
})

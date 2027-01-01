import { Mock } from 'vitest'
import { isMultipart, getFilesUploads, resolveHttpMethodOverride } from '@stone-js/http-core'
import { TencentScfHttpAdapterContext } from '../../src/declarations'
import { TencentScfHttpAdapterError } from '../../src/errors/TencentScfHttpAdapterError'
import { FilesEventMiddleware } from '../../src/middleware/FilesEventMiddleware'

vi.mock('@stone-js/http-core')

describe('FilesEventMiddleware', () => {
  let next: Mock
  let mockBlueprint: any
  let middleware: FilesEventMiddleware
  let mockContext: TencentScfHttpAdapterContext

  beforeEach(() => {
    mockBlueprint = {
      get: vi.fn(() => ({}))
    }

    middleware = new FilesEventMiddleware({ blueprint: mockBlueprint })

    mockContext = {
      rawEvent: {
        headers: { 'content-type': 'multipart/form-data' }
      },
      incomingEventBuilder: {
        add: vi.fn().mockReturnThis()
      }
    } as unknown as TencentScfHttpAdapterContext

    next = vi.fn()
  })

  it('should throw an error if context is missing required components', async () => {
    // @ts-expect-error
    mockContext.rawEvent = undefined

    await expect(middleware.handle(mockContext, next)).rejects.toThrow(TencentScfHttpAdapterError)

    // @ts-expect-error
    mockContext.rawEvent = {}
    // @ts-expect-error
    mockContext.incomingEventBuilder = null

    await expect(middleware.handle(mockContext, next)).rejects.toThrow(TencentScfHttpAdapterError)
  })

  it('should skip file upload handling if the request is not multipart', async () => {
    vi.mocked(isMultipart).mockReturnValue(false)

    mockContext.rawEvent.headers = { 'Content-Type': 'multipart/form-data' }

    await middleware.handle(mockContext, next)

    expect(next).toHaveBeenCalledWith(mockContext)
    expect(mockBlueprint.get).not.toHaveBeenCalled()
    // @ts-expect-error - Accessing private method for testing
    expect(isMultipart).toHaveBeenCalledWith(middleware.normalizeEvent(mockContext.rawEvent))
  })

  it('should process multipart request and add files and fields to the event builder', async () => {
    vi.mocked(isMultipart).mockReturnValue(true)
    vi.mocked(getFilesUploads).mockResolvedValue({
      files: { filename: [{ name: 'file1.txt', size: 123 }] } as any,
      fields: { key: 'value', $method$: 'DELETE' } as any
    })
    vi.mocked(resolveHttpMethodOverride).mockReturnValue('DELETE')

    await middleware.handle(mockContext, next)

    expect(isMultipart).toHaveBeenCalledWith(mockContext.rawEvent)
    expect(mockBlueprint.get).toHaveBeenCalledWith('stone.http.files.upload', {})
    expect(getFilesUploads).toHaveBeenCalledWith(mockContext.rawEvent, {})
    expect(mockContext.incomingEventBuilder?.add).toHaveBeenCalledWith('files', { filename: [{ name: 'file1.txt', size: 123 }] })
    expect(mockContext.incomingEventBuilder?.add).toHaveBeenCalledWith('body', { key: 'value', $method$: 'DELETE' })
    // The override is the one rule of `resolveHttpMethodOverride`, tested on real events in tests/behavior.
    expect(resolveHttpMethodOverride).toHaveBeenCalledWith(expect.objectContaining({ bodyOverride: 'DELETE', allowed: expect.anything() }))
    expect(mockContext.incomingEventBuilder?.add).toHaveBeenCalledWith('method', 'DELETE')
    expect(next).toHaveBeenCalledWith(mockContext)
  })

  it('should call next even if no multipart files are uploaded', async () => {
    vi.mocked(isMultipart).mockReturnValue(true)
    vi.mocked(getFilesUploads).mockResolvedValue({
      files: {},
      fields: {}
    })

    await middleware.handle(mockContext, next)

    expect(isMultipart).toHaveBeenCalledWith(mockContext.rawEvent)
    expect(getFilesUploads).toHaveBeenCalled()
    expect(mockContext.incomingEventBuilder?.add).toHaveBeenCalledWith('files', {})
    expect(mockContext.incomingEventBuilder?.add).toHaveBeenCalledWith('body', {})
    expect(next).toHaveBeenCalledWith(mockContext)
  })

  it('should convert string body to Buffer using utf-8 encoding', async () => {
    vi.mocked(isMultipart).mockImplementation((req: any) => {
      expect(Buffer.isBuffer(req.body)).toBe(true)
      expect(req.body.toString('utf-8')).toBe('hello world')
      return false
    })

    mockContext.rawEvent.body = 'hello world'
    mockContext.rawEvent.isBase64Encoded = false
    mockContext.rawEvent.headers = { 'content-type': 'multipart/form-data' }

    await middleware.handle(mockContext, next)

    expect(next).toHaveBeenCalledWith(mockContext)
  })

  it('should convert base64 string body to Buffer using base64 encoding', async () => {
    const base64 = Buffer.from('hello world').toString('base64')

    vi.mocked(isMultipart).mockImplementation((req: any) => {
      expect(Buffer.isBuffer(req.body)).toBe(true)
      expect(req.body.toString('utf-8')).toBe('hello world')
      return false
    })

    mockContext.rawEvent.body = base64
    mockContext.rawEvent.isBase64Encoded = true
    mockContext.rawEvent.headers = { 'content-type': 'multipart/form-data' }

    await middleware.handle(mockContext, next)

    expect(next).toHaveBeenCalledWith(mockContext)
  })
})

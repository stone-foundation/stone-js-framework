import { Mock } from 'vitest'
import { Readable } from 'node:stream'
import { GcpCloudFunctionsHttpAdapterContext } from '../../src/declarations'
import { isMultipart, getFilesUploads, resolveHttpMethodOverride } from '@stone-js/http-core'
import { GcpCloudFunctionsHttpAdapterError } from '../../src/errors/GcpCloudFunctionsHttpAdapterError'
import { FilesEventMiddleware } from '../../src/middleware/FilesEventMiddleware'

vi.mock('@stone-js/http-core')

describe('FilesEventMiddleware', () => {
  let next: Mock
  let mockBlueprint: any
  let middleware: FilesEventMiddleware
  let mockContext: GcpCloudFunctionsHttpAdapterContext

  beforeEach(async () => {
    // The real rule: it is a pure function, and what this middleware does with its answer is what is tested.
    vi.mocked(resolveHttpMethodOverride).mockImplementation((await vi.importActual<typeof import('@stone-js/http-core')>('@stone-js/http-core')).resolveHttpMethodOverride)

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

  it('should skip file upload handling if the request is not multipart', async () => {
    vi.mocked(isMultipart).mockReturnValue(false)

    await middleware.handle(mockContext, next)

    expect(isMultipart).toHaveBeenCalledWith(mockContext.rawEvent)
    expect(mockBlueprint.get).not.toHaveBeenCalled()
    expect(next).toHaveBeenCalledWith(mockContext)
  })

  it('should process multipart request and add files and fields to the event builder', async () => {
    vi.mocked(isMultipart).mockReturnValue(true)
    vi.mocked(getFilesUploads).mockResolvedValue({
      files: { filename: [{ name: 'file1.txt', size: 123 }] } as any,
      fields: { key: 'value' }
    })

    await middleware.handle(mockContext, next)

    expect(isMultipart).toHaveBeenCalledWith(mockContext.rawEvent)
    expect(mockBlueprint.get).toHaveBeenCalledWith('stone.http.files.upload', {})
    expect(getFilesUploads).toHaveBeenCalledWith(mockContext.rawEvent, {})
    expect(mockContext.incomingEventBuilder?.add).toHaveBeenCalledWith('files', { filename: [{ name: 'file1.txt', size: 123 }] })
    expect(mockContext.incomingEventBuilder?.add).toHaveBeenCalledWith('body', { key: 'value' })
    expect(next).toHaveBeenCalledWith(mockContext)
  })

  it('applies a safe method override from a POST multipart form', async () => {
    (mockContext.rawEvent as any).method = 'POST'
    vi.mocked(isMultipart).mockReturnValue(true)
    vi.mocked(getFilesUploads).mockResolvedValue({ files: {}, fields: { $method$: 'PUT' } } as any)

    await middleware.handle(mockContext, next)

    expect(mockContext.incomingEventBuilder?.add).toHaveBeenCalledWith('method', 'PUT')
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

  it('rebuilds a readable multipart source from rawBody when the request stream is drained', async () => {
    const buffer = Buffer.from('--boundary\r\n...multipart bytes...\r\n--boundary--')
    const fromSpy = vi.spyOn(Readable, 'from')
    vi.mocked(isMultipart).mockReturnValue(true)
    vi.mocked(getFilesUploads).mockResolvedValue({ files: {}, fields: {} } as any)
    ;(mockContext.rawEvent as any).rawBody = buffer

    await middleware.handle(mockContext, next)

    // The drained stream is rebuilt from the captured raw payload, carrying the original headers.
    expect(fromSpy).toHaveBeenCalledWith(buffer)
    const source = fromSpy.mock.results[0].value as any
    expect(source.headers).toBe(mockContext.rawEvent.headers)
    expect(next).toHaveBeenCalledWith(mockContext)
    fromSpy.mockRestore()
  })
})

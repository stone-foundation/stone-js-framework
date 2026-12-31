import { Mock } from 'vitest'
import { ILogger } from '@stone-js/core'
import { getFilesUploads, isMultipart, UploadLimitError } from '@stone-js/http-core'
import { NodeHttpAdapterContext } from '../../src/declarations'
import { FilesEventMiddleware } from '../../src/middleware/FilesEventMiddleware'

// The parser is replaced, because a refusal by the default of 10mb cannot be provoked without sending
// more than 10 megabytes. What is real is everything the line is made of: the error the parser throws,
// the middleware that reads it, and the words that are written.
vi.mock('@stone-js/http-core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@stone-js/http-core')>()),
  isMultipart: vi.fn(() => true),
  getFilesUploads: vi.fn()
}))

const DOCS = 'https://stonejs.dev/docs/adapters/node-http#request-limits'

describe('FilesEventMiddleware, when an upload goes beyond a default limit', () => {
  let infos: string[]
  let next: Mock
  let middleware: FilesEventMiddleware
  let context: NodeHttpAdapterContext

  beforeEach(() => {
    infos = []
    next = vi.fn()
    const logger = { info: (message: string) => { infos.push(message) } } as unknown as ILogger
    middleware = new FilesEventMiddleware({ blueprint: { get: vi.fn(() => ({})) } as any, logger })
    context = { rawEvent: { headers: {} }, incomingEventBuilder: { add: vi.fn().mockReturnThis() } } as unknown as NodeHttpAdapterContext
    vi.mocked(isMultipart).mockReturnValue(true)
  })

  it.each([
    ['fileSize', 10 * 1024 * 1024, 'a file is too large (limit stone.http.files.upload.limits.fileSize: 10mb)', "'stone.http.files.upload.limits.fileSize', '20mb'"],
    ['fieldSize', 1024 * 1024, 'a form field is too large (limit stone.http.files.upload.limits.fieldSize: 1mb)', "'stone.http.files.upload.limits.fieldSize', '2mb'"],
    ['fileSize', 1536, 'a file is too large (limit stone.http.files.upload.limits.fileSize: 1.5kb)', "'stone.http.files.upload.limits.fileSize', '3kb'"],
    ['fileSize', 1.5 * 1024 ** 3, 'a file is too large (limit stone.http.files.upload.limits.fileSize: 1.5gb)', "'stone.http.files.upload.limits.fileSize', '3gb'"],
    ['files', 20, 'it carries too many files (limit stone.http.files.upload.limits.files: 20)', "'stone.http.files.upload.limits.files', 40"],
    ['fields', 1000, 'it carries too many form fields (limit stone.http.files.upload.limits.fields: 1000)', "'stone.http.files.upload.limits.fields', 2000"],
    ['parts', 1020, 'it carries too many parts, files and form fields together (limit stone.http.files.upload.limits.parts: 1020)', "'stone.http.files.upload.limits.parts', 2040"]
  ] as const)('writes one line for the default %s of %d, and lets the refusal go on as it was', async (limit, maximum, reason, raise) => {
    const refusal = new UploadLimitError('refused', limit, maximum)
    vi.mocked(getFilesUploads).mockRejectedValue(refusal)

    await expect(middleware.handle(context, next)).rejects.toBe(refusal)

    expect(infos).toEqual([
      `Request refused with 413: ${reason}. Raise the limit with blueprint.set(${raise}) in a configuration step. Documentation: ${DOCS}`
    ])
    expect(next).not.toHaveBeenCalled()
  })

  it('writes nothing for a failure that is not a limit', async () => {
    const failure = new Error('disk full')
    vi.mocked(getFilesUploads).mockRejectedValue(failure)

    await expect(middleware.handle(context, next)).rejects.toBe(failure)

    expect(infos).toEqual([])
  })
})

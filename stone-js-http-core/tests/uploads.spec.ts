import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readdirSync, rmSync } from 'node:fs'
import { SetupError } from '@stone-js/core'
import { HttpError } from '../src/errors/HttpError'
import { UploadLimitError } from '../src/errors/UploadLimitError'
import { getFilesUploads, resolveUploadLimits } from '../src/utils'

/**
 * The upload parser, run for real: a real multipart body goes through busboy and a real temporary
 * file is written. Nothing is replaced, because what these tests are about (a limit that is read,
 * enforced, and that cleans up after itself) is exactly what a replaced parser cannot show.
 */

const PREFIX = 'uploads-spec'
const BOUNDARY = '----stone'

const leftovers = (): string[] => readdirSync(tmpdir()).filter((name) => name.startsWith(`${PREFIX}-`))

function multipart (
  fields: Record<string, string> = {},
  files: Array<{ field: string, name: string, content: string }> = []
): { headers: Record<string, string>, body: Buffer } {
  const parts = [
    ...Object.entries(fields).map(([name, value]) => `--${BOUNDARY}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`),
    ...files.map(({ field, name, content }) =>
      `--${BOUNDARY}\r\nContent-Disposition: form-data; name="${field}"; filename="${name}"\r\nContent-Type: text/plain\r\n\r\n${content}\r\n`)
  ]

  return {
    headers: { 'content-type': `multipart/form-data; boundary=${BOUNDARY}` },
    body: Buffer.from(`${parts.join('')}--${BOUNDARY}--\r\n`)
  }
}

afterEach(() => {
  leftovers().forEach((name) => rmSync(join(tmpdir(), name), { force: true }))
})

describe('resolveUploadLimits', () => {
  it('applies the documented defaults to every limit the application leaves out', () => {
    expect(resolveUploadLimits()).toEqual({
      fileSize: 10 * 1024 * 1024,
      fieldSize: 1024 * 1024,
      fieldNameSize: 100,
      files: 20,
      fields: 1000,
      parts: 1020
    })
  })

  it('treats an undefined or null limit as one that was not configured', () => {
    expect(resolveUploadLimits({ fileSize: undefined, files: null })).toEqual(resolveUploadLimits({}))
  })

  it.each([
    ['1kb', 1024],
    ['2mb', 2 * 1024 * 1024],
    ['1.5gb', 1.5 * 1024 ** 3],
    ['2MB', 2 * 1024 * 1024],
    ['1Kb', 1024],
    ['512b', 512],
    ['512', 512],
    [' 3 mb ', 3 * 1024 * 1024],
    [2048, 2048]
  ])('reads the size %j as %d bytes', (written, bytes) => {
    expect(resolveUploadLimits({ fileSize: written }).fileSize).toBe(bytes)
    expect(resolveUploadLimits({ fieldSize: written }).fieldSize).toBe(bytes)
  })

  it('reads a count written as a string, as an environment variable provides it', () => {
    expect(resolveUploadLimits({ files: '3', fields: ' 7 ', parts: 10 })).toMatchObject({ files: 3, fields: 7, parts: 10 })
  })

  it('lets a limit it does not know pass through to the parser', () => {
    expect(resolveUploadLimits({ headerPairs: 5 })).toMatchObject({ headerPairs: 5 })
  })

  it.each(['banana', '1 kilobyte', '', '-1', '1tb', '1e3', '.5mb', 'mb', -1, Number.NaN, true, {}, []])(
    'refuses the size %j instead of lifting the limit',
    (written) => {
      expect(() => resolveUploadLimits({ fileSize: written })).toThrow(SetupError)
      expect(() => resolveUploadLimits({ fileSize: written })).toThrow('stone.http.files.upload.limits.fileSize')
    }
  )

  it.each(['a few', '1.5', '-1', '', -1, Number.NaN, true])('refuses the count %j', (written) => {
    expect(() => resolveUploadLimits({ files: written })).toThrow('stone.http.files.upload.limits.files')
  })

  it('says what it accepts', () => {
    expect(() => resolveUploadLimits({ fileSize: 'banana' })).toThrow("'512kb', '10mb' or '1.5gb'")
  })
})

describe('getFilesUploads', () => {
  it('hands over the fields and the files it parsed', async () => {
    const request = multipart({ title: 'hello' }, [{ field: 'doc', name: 'a.txt', content: 'file content' }])

    const { fields, files } = await getFilesUploads(request, { prefix: PREFIX })

    expect(fields).toEqual({ title: 'hello' })
    expect(files.doc).toHaveLength(1)
    expect(files.doc[0].getClientOriginalName()).toBe('a.txt')
    expect(files.doc[0].getContent()).toBe('file content')
  })

  it('applies a limit written as a string', async () => {
    const request = multipart({}, [{ field: 'doc', name: 'big.txt', content: 'x'.repeat(2000) }])

    await expect(getFilesUploads(request, { prefix: PREFIX, limits: { fileSize: '1kb' } })).rejects.toMatchObject({ statusCode: 413 })
  })

  it('refuses a file beyond the limit with a 413 HttpError and removes what it had written', async () => {
    const request = multipart({}, [
      { field: 'first', name: 'small.txt', content: 'x' },
      { field: 'second', name: 'big.txt', content: 'x'.repeat(2000) }
    ])

    const refusal = await getFilesUploads(request, { prefix: PREFIX, limits: { fileSize: '1kb' } }).catch((error: unknown) => error)

    expect(refusal).toBeInstanceOf(HttpError)
    expect(refusal).toMatchObject({ statusCode: 413 })
    expect((refusal as Error).message).toContain('big.txt')
    expect(leftovers()).toEqual([])
  })

  it('refuses a form field beyond its limit instead of cutting it short', async () => {
    const request = multipart({ note: 'y'.repeat(500) })

    const refusal = await getFilesUploads(request, { limits: { fieldSize: '100b' } }).catch((error: unknown) => error)

    expect(refusal).toMatchObject({ statusCode: 413 })
    expect((refusal as Error).message).toContain('note')
  })

  it.each([
    ['files', { files: 1 }, multipart({}, [{ field: 'a', name: 'a.txt', content: '1' }, { field: 'b', name: 'b.txt', content: '2' }])],
    ['fields', { fields: 1 }, multipart({ a: '1', b: '2' })],
    ['parts', { parts: 1 }, multipart({ a: '1', b: '2' })]
  ])('refuses a request with more %s than the limit', async (_name, limits, request) => {
    await expect(getFilesUploads(request, { prefix: PREFIX, limits })).rejects.toMatchObject({ statusCode: 413 })
    expect(leftovers()).toEqual([])
  })

  it.each([
    ['fileSize', { fileSize: '1kb' }, 1024, multipart({}, [{ field: 'doc', name: 'big.txt', content: 'x'.repeat(2000) }]), 'Uploaded file "big.txt" exceeds the allowed size limit.'],
    ['fieldSize', { fieldSize: '100b' }, 100, multipart({ note: 'y'.repeat(500) }), 'Form field "note" exceeds the allowed size limit.'],
    ['files', { files: 1 }, 1, multipart({}, [{ field: 'a', name: 'a.txt', content: '1' }, { field: 'b', name: 'b.txt', content: '2' }]), 'Too many files uploaded.'],
    ['fields', { fields: 1 }, 1, multipart({ a: '1', b: '2' }), 'Too many form fields.'],
    ['parts', { parts: 1 }, 1, multipart({ a: '1', b: '2' }), 'Too many multipart parts.']
  ])('names the %s limit that refused the request, and its value, on the error', async (limit, limits, maximum, request, message) => {
    const refusal = await getFilesUploads(request, { prefix: PREFIX, limits }).catch((error: unknown) => error)

    expect(refusal).toBeInstanceOf(UploadLimitError)
    expect(refusal).toMatchObject({ limit, maximum, statusCode: 413, message })
  })

  it('answers as the HttpError it was: same name, same status, same status message', async () => {
    // Error handlers are matched by name, so the refusal must keep answering to `HttpError`.
    const request = multipart({ a: '1', b: '2' })

    const refusal = await getFilesUploads(request, { prefix: PREFIX, limits: { fields: 1 } }).catch((error: unknown) => error)

    expect(refusal).toBeInstanceOf(HttpError)
    expect(refusal).toMatchObject({ name: 'HttpError', statusCode: 413, statusMessage: 'Payload Too Large' })
  })

  it('does not rewrite the options it is given', async () => {
    // They are the blueprint's own object, shared by every request: rewriting `limits` in place
    // turned the application's `'1kb'` into something else for the next one.
    const options = { prefix: PREFIX, limits: { fileSize: '1kb', files: '2' } }
    const request = multipart({}, [{ field: 'doc', name: 'a.txt', content: 'x' }])

    await getFilesUploads(request, options)

    expect(options).toEqual({ prefix: PREFIX, limits: { fileSize: '1kb', files: '2' } })
  })

  it('fails with the SetupError of a limit it cannot read, before reading anything', async () => {
    const request = multipart({}, [{ field: 'doc', name: 'a.txt', content: 'x' }])

    await expect(getFilesUploads(request, { prefix: PREFIX, limits: { fileSize: 'banana' } })).rejects.toThrow(SetupError)
    expect(leftovers()).toEqual([])
  })
})

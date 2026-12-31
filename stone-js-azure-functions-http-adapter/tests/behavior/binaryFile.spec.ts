import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { serveAzureApp } from './serveApp'
import { BinaryFileResponse } from '@stone-js/http-core'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'

describe('a file served as a response', () => {
  const directory = mkdtempSync(join(tmpdir(), 'stone-azure-file-'))
  // Bytes that are not text: a UTF-8 round trip would corrupt them.
  const bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0xff, 0xfe, 0x80])

  afterAll(() => { rmSync(directory, { recursive: true, force: true }) })

  it('is sent with its bytes, its type and its length, not as an empty 200', async () => {
    const path = join(directory, 'logo.png')
    writeFileSync(path, bytes)

    const handle = await serveAzureApp(() => BinaryFileResponse.file({ file: path }))
    const response = await handle(new Request('https://example.test/logo.png'))

    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toMatch(/^image\/png/)
    expect(response.headers.get('content-length')).toBe(String(bytes.length))
    expect(Buffer.from(await response.arrayBuffer()).equals(bytes)).toBe(true)
  })

  it('is sent as an attachment when it is a download', async () => {
    const path = join(directory, 'report.bin')
    writeFileSync(path, bytes)

    const handle = await serveAzureApp(() => BinaryFileResponse.download({ file: path }))
    const response = await handle(new Request('https://example.test/report'))

    expect(response.headers.get('content-disposition')).toContain('attachment')
    expect(Buffer.from(await response.arrayBuffer()).equals(bytes)).toBe(true)
  })

  it('sends no body to a HEAD request', async () => {
    const path = join(directory, 'head.png')
    writeFileSync(path, bytes)

    const handle = await serveAzureApp(() => BinaryFileResponse.file({ file: path }))
    const response = await handle(new Request('https://example.test/head.png', { method: 'HEAD' }))

    expect(response.status).toBe(200)
    expect(response.headers.get('content-length')).toBe(String(bytes.length))
    expect((await response.arrayBuffer()).byteLength).toBe(0)
  })
})

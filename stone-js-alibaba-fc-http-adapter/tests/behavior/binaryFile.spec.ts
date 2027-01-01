import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { serveAlibabaApp } from './serveApp'
import { BinaryFileResponse } from '@stone-js/http-core'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'

describe('a file served as a response', () => {
  const directory = mkdtempSync(join(tmpdir(), 'stone-alibaba-file-'))
  // Bytes that are not text: a UTF-8 round trip would corrupt them.
  const bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0xff, 0xfe, 0x80])

  afterAll(() => { rmSync(directory, { recursive: true, force: true }) })

  it('is sent with its bytes, its type and its length, not as an empty 200', async () => {
    const path = join(directory, 'logo.png')
    writeFileSync(path, bytes)

    const call = await serveAlibabaApp(() => BinaryFileResponse.file({ file: path }))
    const answer = await call({ path: '/logo.png' })

    expect(answer.status).toBe(200)
    expect(String(answer.headers['content-type'])).toMatch(/^image\/png/)
    expect(answer.headers['content-length']).toBe(String(bytes.length))
    expect(Buffer.isBuffer(answer.body) && answer.body.equals(bytes)).toBe(true)
  })

  it('sends no body when the client already has the file', async () => {
    const path = join(directory, 'cached.png')
    writeFileSync(path, bytes)

    const call = await serveAlibabaApp(() => BinaryFileResponse.file({ file: path, autoEtag: true }))
    const first = await call({ path: '/cached.png' })
    const second = await call({ path: '/cached.png', headers: { host: 'example.test', 'if-none-match': String(first.headers.etag) } })

    expect(second.status).toBe(304)
    expect(second.body).toBeUndefined()
  })
})

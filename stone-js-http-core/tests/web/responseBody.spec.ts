import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { webResponseBody } from '../../src/web/responseBody'
import { BinaryFileResponse } from '../../src/BinaryFileResponse'
import { OutgoingHttpResponse } from '../../src/OutgoingHttpResponse'

const read = async (body: BodyInit | null): Promise<Buffer> => Buffer.from(await new Response(body).arrayBuffer())

describe('webResponseBody', () => {
  const directory = mkdtempSync(join(tmpdir(), 'stone-web-body-'))

  afterAll(() => { rmSync(directory, { recursive: true, force: true }) })

  it('sends text, bytes and nothing as they are', () => {
    expect(webResponseBody(OutgoingHttpResponse.create({ content: 'text', statusCode: 200 }))).toBe('text')
    expect(webResponseBody({ statusCode: 200, content: undefined } as any)).toBeNull()
    expect(webResponseBody({ statusCode: 200, content: null } as any)).toBeNull()

    const bytes = new Uint8Array([1, 2])
    expect(webResponseBody({ statusCode: 200, content: bytes } as any)).toBe(bytes)

    const buffer = new ArrayBuffer(2)
    expect(webResponseBody({ statusCode: 200, content: buffer } as any)).toBe(buffer)
  })

  it('sends anything else as JSON', () => {
    expect(webResponseBody({ statusCode: 200, content: { a: 1 } } as any)).toBe('{"a":1}')
  })

  it('sends no body with a status that carries none', () => {
    for (const statusCode of [204, 205, 304]) {
      expect(webResponseBody({ statusCode, content: 'ignored' } as any)).toBeNull()
    }
  })

  it('sends a Web stream as it is and a Node stream as a Web stream', async () => {
    const web = new ReadableStream()
    expect(webResponseBody({ statusCode: 200, content: web } as any)).toBe(web)

    const body = webResponseBody({ statusCode: 200, content: Readable.from([Buffer.from('a'), Buffer.from('b')]) } as any)
    expect(body).toBeInstanceOf(ReadableStream)
    expect((await read(body)).toString()).toBe('ab')
  })

  it('sends the bytes of a file, read as they are sent', async () => {
    const path = join(directory, 'data.bin')
    const bytes = Buffer.from([0x00, 0xff, 0x80, 0x7f, 0xc3, 0x28])
    writeFileSync(path, bytes)

    const body = webResponseBody(BinaryFileResponse.file({ file: path }))

    expect(body).toBeInstanceOf(ReadableStream)
    expect((await read(body)).equals(bytes)).toBe(true)
  })

  it('sends no body for a file whose status carries none', () => {
    const path = join(directory, 'cached.bin')
    writeFileSync(path, 'x')

    expect(webResponseBody(BinaryFileResponse.file({ file: path, statusCode: 304 }))).toBeNull()
  })
})

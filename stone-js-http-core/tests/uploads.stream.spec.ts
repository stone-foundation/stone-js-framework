import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readdirSync, rmSync } from 'node:fs'
import { createServer, request as httpRequest, Server } from 'node:http'
import { FilesystemError } from '@stone-js/filesystem'
import { UploadLimitError } from '../src/errors/UploadLimitError'
import { getFilesUploads } from '../src/utils'

/**
 * The upload parser on a request that is really streamed: a real server, a real client, a body that
 * arrives in pieces while the first file is already being written to disk.
 *
 * It is the case the other upload tests cannot be: they hand the parser a body that was read whole, and
 * the parser then fails before a byte of the file is on disk. Here the limit is crossed in the middle of
 * a write, which is where a refused upload used to leave a promise nobody was waiting for, rejected with
 * `ERR_STREAM_DESTROYED` after the client had been answered.
 */

const PREFIX = 'uploads-stream-spec'
const BOUNDARY = '----stone'
const MEGABYTE = 1024 * 1024

const leftovers = (): string[] => readdirSync(tmpdir()).filter((name) => name.startsWith(`${PREFIX}-`))

/** A multipart body with one file of `size` bytes, preceded by `before` form fields. */
const upload = (size: number, before: Record<string, string> = {}): Buffer => Buffer.from([
  ...Object.entries(before).map(([name, value]) => `--${BOUNDARY}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`),
  `--${BOUNDARY}\r\nContent-Disposition: form-data; name="doc"; filename="big.bin"\r\nContent-Type: application/octet-stream\r\n\r\n`,
  'x'.repeat(size),
  `\r\n--${BOUNDARY}--\r\n`
].join(''))

interface Answer {
  status: number
  /** What the parser rejected with, or what it resolved with. */
  outcome: unknown
}

let server: Server
let unhandled: unknown[]
const record = (reason: unknown): void => { unhandled.push(reason) }

/** Serve `getFilesUploads` with the given options, answering what the adapter answers: the status of the refusal. */
async function serve (options: Record<string, unknown>): Promise<number> {
  const answers: Answer[] = []
  server = createServer((message, response) => {
    getFilesUploads(message, options)
      .then((outcome) => { answers.push({ status: 200, outcome }); response.statusCode = 200 })
      .catch((error: any) => { answers.push({ status: error.statusCode ?? 500, outcome: error }); response.statusCode = error.statusCode ?? 500 })
      .finally(() => response.end(String(answers.at(-1)?.status)))
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  return (server.address() as { port: number }).port
}

/**
 * Send a body, in pieces of `piece` bytes, and answer with the status the server gave.
 *
 * `afterFirstPiece` runs once the first piece has been written and before the others are: what the test
 * does to the server while an upload is half way.
 */
async function send (
  port: number,
  body: Buffer,
  { piece = 64 * 1024, afterFirstPiece }: { piece?: number, afterFirstPiece?: () => Promise<void> } = {}
): Promise<{ status: number, text: string }> {
  return await new Promise((resolve, reject) => {
    let answered = false
    const req = httpRequest({
      host: '127.0.0.1',
      port,
      method: 'POST',
      headers: { 'content-type': `multipart/form-data; boundary=${BOUNDARY}`, 'transfer-encoding': 'chunked' }
    }, (res) => {
      answered = true
      const chunks: Buffer[] = []
      res.on('data', (chunk: Buffer) => chunks.push(chunk))
      res.on('end', () => resolve({ status: res.statusCode ?? 0, text: Buffer.concat(chunks).toString('utf-8') }))
    })
    // A refused upload is answered before the client has finished sending: the connection may break
    // under its feet once the answer is out, and the answer is what matters.
    const brokenPipe = (error: NodeJS.ErrnoException): boolean => error.code === 'EPIPE' || error.code === 'ECONNRESET'
    req.on('socket', (socket) => socket.on('error', (error: NodeJS.ErrnoException) => { if (!brokenPipe(error)) { reject(error) } }))
    req.on('error', (error: NodeJS.ErrnoException) => { if (!answered || !brokenPipe(error)) { reject(error) } })
    const write = async (): Promise<void> => {
      req.write(body.subarray(0, piece))
      if (afterFirstPiece !== undefined) { await afterFirstPiece() }
      for (let offset = piece; offset < body.length; offset += piece) { req.write(body.subarray(offset, offset + piece)) }
      req.end()
    }
    write().catch(reject)
  })
}

/** Wait until a temporary file of the upload exists on disk: the parser has started to write it. */
async function untilWritten (): Promise<void> {
  for (let attempt = 0; attempt < 100 && leftovers().length === 0; attempt++) { await new Promise((resolve) => setTimeout(resolve, 10)) }
}

/** Let the disk and the event loop finish what a refused upload still had in flight. */
const settle = async (): Promise<void> => { await new Promise((resolve) => setTimeout(resolve, 250)) }

beforeEach(() => {
  unhandled = []
  process.on('unhandledRejection', record)
})

afterEach(async () => {
  process.off('unhandledRejection', record)
  server.closeAllConnections()
  await new Promise<void>((resolve) => server.close(() => resolve()))
  leftovers().forEach((name) => rmSync(join(tmpdir(), name), { force: true }))
})

describe('a streamed upload that goes beyond a limit while a file is being written', () => {
  it('is refused with 413 at the default 10mb, leaves nothing behind and rejects nothing unhandled', async () => {
    const port = await serve({ prefix: PREFIX })

    const reply = await send(port, upload(11 * MEGABYTE))
    // The client is answered once the files are gone, not some time after.
    expect(leftovers()).toEqual([])
    await settle()

    expect(reply).toEqual({ status: 413, text: '413' })
    expect(unhandled).toEqual([])
    expect(leftovers()).toEqual([])
  })

  it('is refused with the same error whichever limit it crosses, with its own temporary file removed', async () => {
    const port = await serve({ prefix: PREFIX, limits: { fileSize: '2mb' } })

    const reply = await send(port, upload(3 * MEGABYTE, { title: 'before the file' }))
    await settle()

    expect(reply.status).toBe(413)
    expect(unhandled).toEqual([])
    expect(leftovers()).toEqual([])
  })

  it('says which limit it crossed, as the refusal of a body that was read whole does', async () => {
    let refusal: unknown
    server = createServer((message, response) => {
      getFilesUploads(message, { prefix: PREFIX, limits: { fileSize: '2mb' } })
        .catch((error: unknown) => { refusal = error })
        .finally(() => response.end())
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))

    await send((server.address() as { port: number }).port, upload(3 * MEGABYTE))
    await settle()

    expect(refusal).toBeInstanceOf(UploadLimitError)
    expect(refusal).toMatchObject({ limit: 'fileSize', maximum: 2 * MEGABYTE, statusCode: 413 })
    expect(unhandled).toEqual([])
  })

  it('still hands over what a request within the limits carried', async () => {
    const port = await serve({ prefix: PREFIX })

    const reply = await send(port, upload(2 * MEGABYTE))
    await settle()

    expect(reply.status).toBe(200)
    expect(unhandled).toEqual([])
    // What a successful upload leaves on disk is the application's to move or delete: it is the one file.
    expect(leftovers()).toHaveLength(1)
  })

  it('reports a file that vanished from the disk meanwhile as a failure of the write, and leaves nothing behind', async () => {
    // What a cleaner of the temporary directory does to a slow upload: the file is removed while it is
    // still being written, and there is nothing to hand over when the request ends.
    let refusal: unknown
    server = createServer((message, response) => {
      getFilesUploads(message, { prefix: PREFIX })
        .catch((error: unknown) => { refusal = error })
        .finally(() => response.end())
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const removeWhileWriting = async (): Promise<void> => {
      await untilWritten()
      leftovers().forEach((name) => rmSync(join(tmpdir(), name), { force: true }))
    }

    await send((server.address() as { port: number }).port, upload(MEGABYTE), { afterFirstPiece: removeWhileWriting })
    await settle()

    expect(refusal).toBeInstanceOf(FilesystemError)
    expect((refusal as Error).message).toBe('Error while completing file writes')
    expect(unhandled).toEqual([])
    expect(leftovers()).toEqual([])
  })
})

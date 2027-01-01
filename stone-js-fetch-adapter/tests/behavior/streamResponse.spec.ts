import { Readable } from 'node:stream'
import { serveFetchApp } from './serveApp'
import { createHttpResponse } from '@stone-js/http-core'

/** `ReadableStream.from` exists in Node 22 but not yet in the type library the tests are checked against. */
const readableStreamFrom = (chunks: Iterable<Uint8Array> | AsyncIterable<Uint8Array>): ReadableStream<Uint8Array> =>
  (ReadableStream as unknown as { from: (source: Iterable<Uint8Array> | AsyncIterable<Uint8Array>) => ReadableStream<Uint8Array> }).from(chunks)

const encode = (text: string): Uint8Array => new TextEncoder().encode(text)

describe('a handler that returns a stream', () => {
  it.each([
    ['a Web ReadableStream', () => readableStreamFrom([encode('chunk one, '), encode('chunk two')])],
    ['a Node Readable', () => Readable.from([Buffer.from('chunk one, '), Buffer.from('chunk two')])]
  ])('sends the bytes of %s, not its fields written as JSON', async (_name, makeStream) => {
    const handle = await serveFetchApp(() => makeStream())
    const response = await handle(new Request('https://example.test/'))

    expect(response.status).toBe(200)
    expect(await response.text()).toBe('chunk one, chunk two')
    expect(response.headers.get('content-length')).toBeNull()
  })

  it('keeps the type and the status the handler gave it', async () => {
    const handle = await serveFetchApp(() => createHttpResponse(readableStreamFrom([encode('data: hello\n\n')]), 201, { 'Content-Type': 'text/event-stream' }))
    const response = await handle(new Request('https://example.test/'))

    expect(response.status).toBe(201)
    expect(response.headers.get('content-type')).toMatch(/^text\/event-stream/)
    expect(await response.text()).toBe('data: hello\n\n')
  })

  it('hands the first chunk over before the stream ends', async () => {
    let finish: () => void = () => {}
    const finished = new Promise<void>((resolve) => { finish = resolve })

    async function * events (): AsyncGenerator<Uint8Array> {
      yield encode('first\n')
      await finished
      yield encode('second\n')
    }

    const handle = await serveFetchApp(() => readableStreamFrom(events()))
    const response = await handle(new Request('https://example.test/'))
    const reader = response.body!.getReader()

    // The stream has not ended, and the caller already holds its first event.
    expect(new TextDecoder().decode((await reader.read()).value)).toBe('first\n')

    finish()
    expect(new TextDecoder().decode((await reader.read()).value)).toBe('second\n')
  })

  it('releases the stream of a HEAD request, which has no body', async () => {
    const source = Readable.from(['never sent'])
    const handle = await serveFetchApp(() => source)
    const response = await handle(new Request('https://example.test/', { method: 'HEAD' }))

    expect(response.status).toBe(200)
    expect((await response.arrayBuffer()).byteLength).toBe(0)
    expect(source.destroyed).toBe(true)
  })
})

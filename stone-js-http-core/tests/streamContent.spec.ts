import { Readable, PassThrough } from 'node:stream'
import { HttpMethods } from '../src/declarations'
import { IncomingHttpEvent } from '../src/IncomingHttpEvent'
import { isStreamContent } from '../src/streamContent'
import { OutgoingHttpResponse } from '../src/OutgoingHttpResponse'

const eventFor = (method: string = 'GET'): IncomingHttpEvent => {
  return IncomingHttpEvent.create({ url: new URL('http://localhost/'), method: method as HttpMethods, source: {} as any, ip: '127.0.0.1' })
}

describe('isStreamContent', () => {
  it('recognises a Node Readable and a Web ReadableStream', () => {
    expect(isStreamContent(Readable.from(['a']))).toBe(true)
    expect(isStreamContent(new PassThrough())).toBe(true)
    expect(isStreamContent(new ReadableStream())).toBe(true)
  })

  it('leaves everything else to be written as it always was', () => {
    for (const content of [undefined, null, '', 'text', 42, true, {}, { pipe: () => {} }, [], Buffer.from('a'), new Uint8Array(2), new Date()]) {
      expect(isStreamContent(content)).toBe(false)
    }
  })
})

describe('a response whose content is a stream', () => {
  it('keeps the stream instead of writing it as JSON, and does not measure or hash it', async () => {
    const source = Readable.from(['a', 'b'])
    const response = OutgoingHttpResponse.create({ content: source, statusCode: 200 })

    await response.prepare(eventFor())

    expect(response.content).toBe(source)
    expect(response.getHeader('Content-Length')).toBeUndefined()
    expect(response.getHeader('ETag')).toBeUndefined()
    expect(String(response.getHeader('Content-Type'))).toMatch(/^application\/octet-stream/)
    expect(source.destroyed).toBe(false)
  })

  it('keeps the content type its producer gave it', async () => {
    const response = OutgoingHttpResponse.create({ content: new ReadableStream(), statusCode: 200, headers: { 'Content-Type': 'text/html' } })

    await response.prepare(eventFor())

    expect(String(response.getHeader('Content-Type'))).toMatch(/^text\/html/)
  })

  it('leaves a Content-Length that the producer knows and wrote', async () => {
    const response = OutgoingHttpResponse.create({ content: Readable.from(['abc']), statusCode: 200, headers: { 'Content-Length': '3' } })

    await response.prepare(eventFor())

    expect(response.getHeader('Content-Length')).toBe('3')
  })

  it.each([
    ['a HEAD request', 200, 'HEAD'],
    ['a status without a body', 204, 'GET'],
    ['a reset content status', 205, 'GET'],
    ['a not modified status', 304, 'GET']
  ])('releases the stream for %s, which sends nothing', async (_name, statusCode, method) => {
    const node = Readable.from(['never sent'])
    const web = new ReadableStream()
    const cancelled = vi.spyOn(web, 'cancel')

    for (const content of [node, web]) {
      const response = OutgoingHttpResponse.create({ content, statusCode })
      await response.prepare(eventFor(method))
      expect(response.content).toBe('')
    }

    expect(node.destroyed).toBe(true)
    expect(cancelled).toHaveBeenCalled()
  })

  it('does not fail when the stream refuses to be cancelled', async () => {
    const web = new ReadableStream()
    vi.spyOn(web, 'cancel').mockRejectedValue(new Error('locked'))

    const response = OutgoingHttpResponse.create({ content: web, statusCode: 204 })

    await expect(Promise.resolve(response.prepare(eventFor()))).resolves.toBe(response)
  })
})

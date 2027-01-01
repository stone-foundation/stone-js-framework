import { BodyLimitError } from '../../src/errors/BodyLimitError'
import {
  DEFAULT_IP_HEADERS,
  headersToRecord,
  isTextualContentType,
  normalizeWebRequest,
  readRawBody,
  resolveIp
} from '../../src/web/requestNormalizer'

describe('reading a Web request headers', () => {
  it('lower-cases the names, so a lookup does not depend on how they arrived', () => {
    const headers = new Headers({ 'Content-Type': 'application/json', 'X-Foo': 'bar' })

    expect(headersToRecord(headers)).toEqual({ 'content-type': 'application/json', 'x-foo': 'bar' })
  })
})

describe('the client address', () => {
  it('is read in the order the platform said, not in one this file chose', () => {
    // The order is the caller's because only the caller knows which header its own edge overwrites.
    // Baking one in is what made three adapters keep a copy of this whole file to change one list.
    const headers = { 'cf-connecting-ip': '1.1.1.1', 'x-forwarded-for': '9.9.9.9' }

    expect(resolveIp(headers, ['cf-connecting-ip', 'x-forwarded-for'])).toBe('1.1.1.1')
    expect(resolveIp(headers, ['x-forwarded-for', 'cf-connecting-ip'])).toBe('9.9.9.9')
  })

  it('takes the first hop of a forwarded chain', () => {
    // Everything after the first entry was appended by a proxy, and the first is the caller.
    expect(resolveIp({ 'x-forwarded-for': '3.3.3.3, 4.4.4.4' })).toBe('3.3.3.3')
  })

  it('answers nothing rather than guessing when no header carries one', () => {
    expect(resolveIp({})).toBe('')
    expect(resolveIp({ 'cf-connecting-ip': '' })).toBe('')
  })

  it('falls back to a generic order when a platform names none', () => {
    expect(DEFAULT_IP_HEADERS).toEqual(['x-forwarded-for', 'x-real-ip', 'x-client-ip'])
    expect(resolveIp({ 'x-real-ip': '2.2.2.2' })).toBe('2.2.2.2')
  })
})

describe('whether a body can become a string', () => {
  it('treats an absent content type as text, since that is what a body usually is', () => {
    expect(isTextualContentType(undefined)).toBe(true)
  })

  it('recognises the textual families, suffixes included', () => {
    expect(isTextualContentType('application/json')).toBe(true)
    expect(isTextualContentType('text/html')).toBe(true)
    expect(isTextualContentType('application/x-www-form-urlencoded')).toBe(true)
    expect(isTextualContentType('application/vnd.api+json')).toBe(true)
  })

  it('leaves anything else as bytes', () => {
    expect(isTextualContentType('image/png')).toBe(false)
    expect(isTextualContentType('application/octet-stream')).toBe(false)
  })
})

describe('reading the body', () => {
  it('answers nothing when there is none', async () => {
    expect(await readRawBody(new Request('http://x/'))).toBeUndefined()
  })

  it('answers nothing for an empty body, rather than an empty string', async () => {
    expect(await readRawBody(new Request('http://x/', { method: 'POST', body: '' }))).toBeUndefined()
  })

  it('decodes a textual body', async () => {
    const request = new Request('http://x/', {
      method: 'POST',
      body: '{"a":1}',
      headers: { 'content-type': 'application/json' }
    })

    expect(await readRawBody(request)).toBe('{"a":1}')
  })

  it('hands text over as bytes when it declares a charset other than UTF-8, so it is decoded with that one', async () => {
    const latin1 = new Uint8Array([0x63, 0x61, 0x66, 0xe9]) // "café" in ISO-8859-1
    const request = (type: string): Request => new Request('http://x/', { method: 'POST', body: latin1, headers: { 'content-type': type } })

    const raw = await readRawBody(request('text/plain; charset=iso-8859-1'))

    expect(raw).toBeInstanceOf(Uint8Array)
    expect(new TextDecoder('iso-8859-1').decode(raw as Uint8Array)).toBe('café')
    // UTF-8, written either way, is still decoded for the caller.
    expect(await readRawBody(new Request('http://x/', { method: 'POST', body: 'café', headers: { 'content-type': 'text/plain; charset="UTF-8"' } }))).toBe('café')
    expect(await readRawBody(new Request('http://x/', { method: 'POST', body: 'café', headers: { 'content-type': 'text/plain; charset=utf8' } }))).toBe('café')
  })

  it('keeps a binary body as bytes', async () => {
    const bytes = new Uint8Array([1, 2, 3])
    const request = new Request('http://x/', {
      method: 'POST',
      body: bytes,
      headers: { 'content-type': 'image/png' }
    })

    const raw = await readRawBody(request)

    expect(raw).toBeInstanceOf(Uint8Array)
    expect(Array.from(raw as Uint8Array)).toEqual([1, 2, 3])
  })
})

describe('a Web request, normalized', () => {
  it('lifts the method, url, headers, query, cookies and address', async () => {
    const request = new Request('https://api.test/users?page=2', {
      method: 'get',
      headers: { cookie: 'a=1; b=2', 'x-forwarded-for': '9.9.9.9' }
    })

    const normalized = await normalizeWebRequest(request)

    expect(normalized.method).toBe('GET')
    expect(normalized.url.pathname).toBe('/users')
    expect(normalized.rawQueryString).toBe('page=2')
    expect(normalized.cookies).toEqual(['a=1', 'b=2'])
    expect(normalized.ip).toBe('9.9.9.9')
    expect(normalized.headers['x-forwarded-for']).toBe('9.9.9.9')
  })

  it('handles a request with no query and no cookies', async () => {
    const normalized = await normalizeWebRequest(new Request('https://api.test/'))

    expect(normalized.rawQueryString).toBe('')
    expect(normalized.cookies).toEqual([])
    expect(normalized.ip).toBe('')
  })

  it('honours the platform header order', async () => {
    const request = new Request('https://api.test/', {
      headers: { 'cf-connecting-ip': '1.1.1.1', 'x-forwarded-for': '9.9.9.9' }
    })

    expect((await normalizeWebRequest(request, ['cf-connecting-ip'])).ip).toBe('1.1.1.1')
    expect((await normalizeWebRequest(request, ['x-forwarded-for'])).ip).toBe('9.9.9.9')
  })

  it('accepts anything Web-shaped, not only a Request', async () => {
    // A duck type rather than the nominal class, because a platform's own request class is Web-shaped
    // without being that exact type. Typing against the class is what forced a copy of the whole file
    // to change one signature.
    const webShaped = {
      url: 'https://api.test/things?a=1',
      method: 'post',
      body: 'x',
      headers: {
        get: (name: string) => (name === 'content-type' ? 'text/plain' : null),
        forEach: (fn: (value: string, key: string) => void) => { fn('text/plain', 'Content-Type') }
      },
      arrayBuffer: async () => new TextEncoder().encode('hello').buffer as ArrayBuffer
    }

    const normalized = await normalizeWebRequest(webShaped)

    expect(normalized.method).toBe('POST')
    expect(normalized.rawQueryString).toBe('a=1')
    expect(normalized.rawBody).toBe('hello')
    expect(normalized.headers['content-type']).toBe('text/plain')
  })
})

describe('the size of a Web request body', () => {
  const post = (body: BodyInit, headers: Record<string, string> = {}): Request =>
    new Request('https://api.test/upload', { method: 'POST', body, headers, duplex: 'half' } as RequestInit)

  it('is read in full when it is within the limit', async () => {
    expect(await readRawBody(post('hello', { 'content-type': 'text/plain' }), 5)).toBe('hello')
    expect(await readRawBody(post(new Uint8Array([1, 2, 3]), { 'content-type': 'image/png' }), 3)).toEqual(new Uint8Array([1, 2, 3]))
  })

  it('is read in full, whatever its length, when there is no limit', async () => {
    expect(await readRawBody(post('x'.repeat(1000), { 'content-type': 'text/plain' }))).toHaveLength(1000)
  })

  it('is refused by its content-length before a byte of it is read', async () => {
    const request = post('hi', { 'content-length': '999' })
    const read = vi.spyOn(request, 'arrayBuffer')

    await expect(readRawBody(request, 10)).rejects.toBeInstanceOf(BodyLimitError)
    expect(read).not.toHaveBeenCalled()
  })

  it('is refused as soon as the chunks read are more than the limit, and the stream is cancelled', async () => {
    let cancelled = false
    const stream = new ReadableStream<Uint8Array>({
      pull (controller) { controller.enqueue(new Uint8Array(1024)) },
      cancel () { cancelled = true }
    })

    const refusal = await readRawBody(post(stream), 3000).catch(error => error)

    expect(refusal).toBeInstanceOf(BodyLimitError)
    expect(refusal.statusCode).toBe(413)
    expect(refusal.maximum).toBe(3000)
    expect(cancelled).toBe(true)
  })

  it('is refused after it was read when the runtime gives no stream to count while reading', async () => {
    const webShaped = {
      url: 'https://api.test/',
      method: 'POST',
      body: 'x',
      headers: { get: () => null, forEach: () => {} },
      arrayBuffer: async () => new Uint8Array(20).buffer as ArrayBuffer
    }

    await expect(readRawBody(webShaped, 10)).rejects.toBeInstanceOf(BodyLimitError)
    await expect(normalizeWebRequest(webShaped, DEFAULT_IP_HEADERS, 10)).rejects.toBeInstanceOf(BodyLimitError)
    expect((await normalizeWebRequest(webShaped, DEFAULT_IP_HEADERS, 20)).rawBody).toHaveLength(20)
  })

  it('treats a stream that ends without a value as an empty body', async () => {
    const empty = new ReadableStream<Uint8Array>({ start (controller) { controller.close() } })

    expect(await readRawBody(post(empty), 10)).toBeUndefined()
  })

  it('counts a chunk that carries no bytes as none', async () => {
    const reads = [{ done: false, value: undefined }, { done: false, value: new Uint8Array([104, 105]) }, { done: true }]
    const webShaped = {
      url: 'https://api.test/',
      method: 'POST',
      body: { getReader: () => ({ read: async () => reads.shift() as any, cancel: async () => {} }) },
      headers: { get: () => null, forEach: () => {} },
      arrayBuffer: async () => new ArrayBuffer(0)
    }

    expect(await readRawBody(webShaped, 10)).toBe('hi')
  })
})

describe('the refusal of a body beyond the limit', () => {
  it('is a 413 that an error handler answers as any HTTP error, with a log line naming the key to raise', () => {
    const error = new BodyLimitError(102400)

    expect(error.name).toBe('HttpError')
    expect(error.statusCode).toBe(413)
    expect(error.maximum).toBe(102400)
    expect(error.notice).toContain('stone.http.body.limit')
    expect(error.notice).toContain('100kb')
    expect(error.notice).toContain("blueprint.set('stone.http.body.limit', '200kb')")
  })
})

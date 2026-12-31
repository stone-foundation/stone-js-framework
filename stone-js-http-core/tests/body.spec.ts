import { readFileSync } from 'node:fs'
import { BadRequestError } from '../src/errors/BadRequestError'
import { HttpError } from '../src/errors/HttpError'
import { parseRequestBody, requestBodyKind } from '../src/body'

interface Case {
  name: string
  contentType: string | null
  body?: string
  bodyBase64?: string
  limit?: string
  expect: { body?: unknown, bytes?: number[], status?: number, plainObject?: boolean }
}

/** The cases every HTTP adapter is held to: the same file, read by each adapter's own test. */
const { cases }: { cases: Case[] } = JSON.parse(readFileSync(new URL('./support/bodyContract.json', import.meta.url), 'utf8'))

const bytesOf = (c: Case): Uint8Array => c.bodyBase64 !== undefined ? Buffer.from(c.bodyBase64, 'base64') : Buffer.from(c.body ?? '', 'utf8')
const charsetOf = (c: Case): string | undefined => /charset=([^;\s]+)/i.exec(c.contentType ?? '')?.[1]

describe('what a request body is, whatever the platform it arrived on', () => {
  // Multipart is read by the files middleware and the limit by the adapter: neither is decided here.
  const readHere = cases.filter((c) => c.expect.status === undefined || c.expect.status === 400)

  it.each(readHere)('$name: from the bytes', (c) => {
    const read = (): unknown => parseRequestBody(c.contentType ?? undefined, bytesOf(c), charsetOf(c))

    if (c.expect.status === 400) {
      expect(read).toThrow(BadRequestError)
      expect(read).toThrow(expect.objectContaining({ statusCode: 400 }))
      return
    }

    const body = read()

    if (c.expect.bytes !== undefined) {
      expect(Array.from(body as Uint8Array)).toEqual(c.expect.bytes)
    } else {
      expect(body).toEqual(c.expect.body)
    }
    if (c.expect.plainObject === true) { expect(Object.getPrototypeOf(body)).toBe(Object.prototype) }
  })

  it.each(readHere.filter((c) => c.bodyBase64 === undefined))('$name: from text the platform already decoded', (c) => {
    const read = (): unknown => parseRequestBody(c.contentType ?? undefined, c.body)

    if (c.expect.status === 400) {
      expect(read).toThrow(BadRequestError)
    } else if (c.expect.body !== undefined) {
      expect(read()).toEqual(c.expect.body)
    }
  })
})

describe('what a refused body says', () => {
  const failure = (contentType: string, body: string): Error => {
    try { parseRequestBody(contentType, body) } catch (error) { return error as Error }
    throw new Error('the body was accepted')
  }

  it('never repeats what the client sent', () => {
    const secret = 'hunter2-s3cret-token'

    for (const [type, body] of [
      ['application/json', `{"password":"${secret}"`],
      ['application/json', `{"password": ${secret}}`],
      ['application/json', secret],
      ['application/json', `{"__proto__":{"password":"${secret}"}}`]
    ]) {
      const error = failure(type, body)

      expect(error.message).not.toContain(secret)
      expect(JSON.stringify(error, Object.getOwnPropertyNames(error))).not.toContain(secret)
    }
  })

  it('says where the JSON stopped making sense, when the engine tells it', () => {
    expect(failure('application/json', '{"a": 1,}').message).toMatch(/not valid JSON( at position \d+( \(line \d+ column \d+\))?)?\./)
  })

  it('refuses a constructor.prototype key as it refuses __proto__', () => {
    expect(() => parseRequestBody('application/json', '{"constructor":{"prototype":{"admin":true}}}')).toThrow(BadRequestError)
  })

  it('refuses a poisoning key written with escapes, and one nested in an array', () => {
    expect(() => parseRequestBody('application/json', '{"\\u005f\\u005fproto__":{"admin":true}}')).toThrow(BadRequestError)
    expect(() => parseRequestBody('application/json', '[{"deep":{"__proto__":1}}]')).toThrow(BadRequestError)
  })

  it('accepts the words proto and constructor when they are values or ordinary keys', () => {
    expect(parseRequestBody('application/json', '{"constructor":"Acme","__proto__x":1,"note":"__proto__"}'))
      .toEqual({ constructor: 'Acme', __proto__x: 1, note: '__proto__' })
  })

  it('answers 415 for a charset it cannot decode', () => {
    expect(() => parseRequestBody('application/json', Buffer.from('{}'), 'klingon')).toThrow(HttpError)
    expect(() => parseRequestBody('application/json', Buffer.from('{}'), 'klingon')).toThrow(expect.objectContaining({ statusCode: 415 }))
  })
})

describe('how a Content-Type is read', () => {
  it.each([
    ['application/json', 'json'],
    ['application/json; charset=utf-8', 'json'],
    ['application/vnd.api+json', 'json'],
    ['APPLICATION/JSON', 'json'],
    ['application/x-www-form-urlencoded', 'urlencoded'],
    ['text/plain', 'text'],
    ['text/html; charset=utf-8', 'text'],
    ['application/octet-stream', 'bin'],
    ['application/xml', 'other'],
    ['multipart/form-data; boundary=x', 'other'],
    ['not a type', 'other'],
    ['', 'other'],
    [undefined, 'other']
  ])('%s is %s', (contentType, kind) => {
    expect(requestBodyKind(contentType)).toBe(kind)
  })
})

describe('a body that is not there', () => {
  it('is an empty object, whatever the type', () => {
    for (const type of ['application/json', 'application/x-www-form-urlencoded', 'text/plain', 'application/octet-stream', undefined]) {
      expect(parseRequestBody(type, undefined)).toEqual({})
      expect(parseRequestBody(type, '')).toEqual({})
      expect(parseRequestBody(type, new Uint8Array())).toEqual({})
    }
  })

  it('is an empty object for JSON made of whitespace', () => {
    expect(parseRequestBody('application/json', '  \n ')).toEqual({})
  })

  it('keeps bytes as bytes, and turns text sent as binary into bytes', () => {
    const bytes = new Uint8Array([1, 2, 3])
    expect(parseRequestBody('application/octet-stream', bytes)).toBe(bytes)
    expect(Array.from(parseRequestBody('application/octet-stream', 'abc') as Uint8Array)).toEqual([97, 98, 99])
  })

  it('drops a byte order mark before reading JSON', () => {
    const bytes = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('{"a":1}')])
    expect(parseRequestBody('application/json', bytes)).toEqual({ a: 1 })
  })
})

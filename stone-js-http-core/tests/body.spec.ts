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

  it('names the position only when the engine gives one, and nothing else', () => {
    // The engine gave no position: the notice is the bare sentence.
    expect(failure('application/json', '{"a":').message).toBe('The request body is not valid JSON.')
    expect(failure('application/json', '[1,').message).toBe('The request body is not valid JSON.')

    // The engine gave one: only `at position N` (and its line and column) is kept, never the text around it.
    expect(failure('application/json', '{"a": 1,}').message).toMatch(/^The request body is not valid JSON at position 8( \(line 1 column 9\))?\.$/)
    expect(failure('application/json', '{"a" 1}').message).toMatch(/^The request body is not valid JSON at position 5( \(line 1 column 6\))?\.$/)
  })

  it('keeps a body that holds an escape, and only refuses it when the escape spells a poisoning key', () => {
    expect(parseRequestBody('application/json', '{"note":"caf\\u00e9","list":[{"a":"\\u0041"}]}')).toEqual({ note: 'café', list: [{ a: 'A' }] })
    expect(() => parseRequestBody('application/json', '{"note":{"\\u005f_proto__":1}}')).toThrow(BadRequestError)
  })

  it('looks at a key of the body itself, never at what it inherits', () => {
    // `constructor`, `toString` and `hasOwnProperty` exist on every object: they are poison only when written in the body.
    expect(parseRequestBody('application/json', '{"a":{"b":1},"c":[]}')).toEqual({ a: { b: 1 }, c: [] })
    expect(parseRequestBody('application/json', '{"constructor":{},"hasOwnProperty":1,"toString":null}'))
      .toEqual({ constructor: {}, hasOwnProperty: 1, toString: null })
    expect(parseRequestBody('application/json', '{"constructor":null}')).toEqual({ constructor: null })
    expect(() => parseRequestBody('application/json', '{"a":{"constructor":{"prototype":null}}}')).toThrow(BadRequestError)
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

describe('a form', () => {
  it('reads a name once as a string and a name that repeats as an array, in order', () => {
    expect(parseRequestBody('application/x-www-form-urlencoded', 'a=1&b=2&a=3&a=4')).toEqual({ a: ['1', '3', '4'], b: '2' })
  })

  it('takes a name that exists on every object for an ordinary field', () => {
    expect(parseRequestBody('application/x-www-form-urlencoded', 'toString=a&constructor=x&toString=b&hasOwnProperty=1'))
      .toEqual({ toString: ['a', 'b'], constructor: 'x', hasOwnProperty: '1' })
  })

  it('drops a field called __proto__ and keeps the others', () => {
    const fields = parseRequestBody('application/x-www-form-urlencoded', '__proto__=x&a=1&__proto__=y') as Record<string, unknown>

    expect(fields).toEqual({ a: '1' })
    expect(Object.getPrototypeOf(fields)).toBe(Object.prototype)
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

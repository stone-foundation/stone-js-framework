/**
 * The body of an HTTP request, read the same way on every platform.
 *
 * Each adapter reads its own transport (a Node stream, an API Gateway event, a Web `Request`), but
 * what the handler receives in `event.body` must not depend on where it runs. This file is that one
 * rule, written once. An adapter hands over the `Content-Type`, what it read and the charset; it gets
 * back the value of `event.body`, or a `400` that says what was wrong without repeating a byte of the
 * body (an error travels to loggers, and a body holds passwords and tokens).
 *
 * | Content type | `event.body` |
 * | --- | --- |
 * | `application/json` and any `+json` | the object or array it holds |
 * | `application/x-www-form-urlencoded` | a plain object, one key per field name |
 * | `text/*` | the text |
 * | `application/octet-stream` | the bytes |
 * | anything else, or no body at all | `{}` |
 *
 * `multipart/form-data` is not read here: files are parsed, or refused, by the files middleware.
 */

import typeIs from 'type-is'
import { HttpError } from './errors/HttpError'
import { BadRequestError } from './errors/BadRequestError'
import { HTTP_UNSUPPORTED_MEDIA_TYPE } from './constants'

/**
 * How a request body is read, decided by its `Content-Type`.
 */
export type RequestBodyKind = 'json' | 'urlencoded' | 'text' | 'bin' | 'other'

/**
 * What a JSON body may start with, after the whitespace RFC 7159 allows: an object or an array. A
 * scalar (`5`, `"x"`, `null`) is not a body a handler can read fields from.
 */
const OBJECT_OR_ARRAY = /^[ \t\n\r]*[[{]/

/**
 * Which kind of body a `Content-Type` announces.
 *
 * `application/json` and every `+json` type (`application/vnd.api+json`, `application/problem+json`)
 * are JSON. A missing `Content-Type`, or a type that is none of the above, is `other`.
 *
 * @param contentType - The `Content-Type` header, with or without parameters.
 * @returns The kind of body.
 */
export function requestBodyKind (contentType: string | undefined): RequestBodyKind {
  if (contentType === undefined || contentType.length === 0) { return 'other' }

  // One question per kind: what `type-is` answers for a wildcard (`text/*`, `+json`) is the type it
  // was given, not the shortcut that matched.
  const is = (...types: string[]): boolean => typeIs.is(contentType, types) !== false

  if (is('json', '+json')) { return 'json' }
  if (is('urlencoded')) { return 'urlencoded' }
  if (is('text/*')) { return 'text' }

  return is('bin') ? 'bin' : 'other'
}

/**
 * The value of `event.body` for a request.
 *
 * @param contentType - The `Content-Type` header, with or without parameters.
 * @param raw - What the platform delivered: text it has already decoded, or the bytes.
 * @param charset - The charset to decode bytes with. Defaults to `utf-8`. Ignored for text.
 * @returns The body: an object or array (JSON), a plain object (form), a string (text), bytes (binary) or `{}`.
 * @throws {BadRequestError} `400` when a JSON body is not an object or an array, is not valid JSON,
 * or carries a key that would poison a prototype.
 * @throws {HttpError} `415` when the charset is not one that can be decoded.
 */
export function parseRequestBody (
  contentType: string | undefined,
  raw: string | Uint8Array | undefined,
  charset: string = 'utf-8'
): unknown {
  const kind = requestBodyKind(contentType)

  if (kind === 'other' || raw === undefined || raw.length === 0) { return {} }

  if (kind === 'bin') { return typeof raw === 'string' ? new TextEncoder().encode(raw) : raw }

  const text = typeof raw === 'string' ? raw : decodeText(raw, charset)

  switch (kind) {
    case 'json': return parseJson(text)
    case 'urlencoded': return parseForm(text)
    default: return text
  }
}

/**
 * Bytes to text, in the charset the request declared.
 *
 * @param bytes - The bytes.
 * @param charset - The charset label.
 * @returns The text, without a byte order mark.
 * @throws {HttpError} `415` when the charset is unknown.
 */
function decodeText (bytes: Uint8Array, charset: string): string {
  try {
    return new TextDecoder(charset).decode(bytes)
  } catch {
    throw new HttpError('The charset of the request body is not supported.', HTTP_UNSUPPORTED_MEDIA_TYPE)
  }
}

/**
 * A JSON body: an object or an array, and nothing a prototype could be poisoned with.
 *
 * @param text - The body.
 * @returns The object or array.
 * @throws {BadRequestError} When it is not valid JSON, is a scalar, or carries a poisoning key.
 */
function parseJson (text: string): unknown {
  if (text.trim().length === 0) { return {} }

  if (!OBJECT_OR_ARRAY.test(text)) {
    throw new BadRequestError('The request body is not valid JSON: only an object or an array is accepted.')
  }

  let value: unknown

  try {
    value = JSON.parse(text)
  } catch (error) {
    // V8 quotes the text around the mistake in its message: only the position is kept.
    const position = /at position \d+(?: \(line \d+ column \d+\))?/.exec((error as Error).message)?.[0]

    throw new BadRequestError(`The request body is not valid JSON${position === undefined ? '' : ` ${position}`}.`)
  }

  // A key that can only be written to reach a prototype is written with `__proto__` (or its escaped
  // forms) or `constructor.prototype`: the walk is only worth doing when the text could hold one.
  if (text.includes('__proto__') || text.includes('\\u') || text.includes('constructor')) {
    assertNoPoison(value)
  }

  return value
}

/**
 * Refuse a parsed body that carries an own `__proto__`, or an own `constructor` holding a `prototype`.
 *
 * `JSON.parse` creates such keys as plain properties, and a handler that later merges the body into
 * another object turns them into a polluted prototype.
 *
 * @param value - The parsed JSON.
 * @throws {BadRequestError} When a forbidden key is found.
 */
function assertNoPoison (value: unknown): void {
  if (typeof value !== 'object' || value === null) { return }

  const has = (target: object, key: string): boolean => Object.prototype.hasOwnProperty.call(target, key)
  const constructorKey: unknown = has(value, 'constructor') ? (value as Record<string, unknown>).constructor : undefined

  if (has(value, '__proto__') || (typeof constructorKey === 'object' && constructorKey !== null && has(constructorKey, 'prototype'))) {
    throw new BadRequestError('The request body carries a forbidden key.')
  }

  for (const child of Object.values(value)) { assertNoPoison(child) }
}

/**
 * A form: a plain object with one key per field name.
 *
 * A name that comes twice gives an array of its values, in order. Names are not read as paths:
 * `user[name]` is the key `user[name]`, not a nested object. A field called `__proto__` is dropped.
 *
 * @param text - The body.
 * @returns The fields.
 */
function parseForm (text: string): Record<string, string | string[]> {
  const fields: Record<string, string | string[]> = {}

  for (const [name, value] of new URLSearchParams(text)) {
    if (name === '__proto__') { continue }

    if (!Object.prototype.hasOwnProperty.call(fields, name)) {
      fields[name] = value
      continue
    }

    const current = fields[name]
    fields[name] = Array.isArray(current) ? [...current, value] : [current, value]
  }

  return fields
}

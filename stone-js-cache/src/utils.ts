import { containerOf } from '@stone-js/core'
import { CacheManager } from './CacheManager'
import type { CacheKeyOption } from './declarations'

/**
 * The cache manager of the event a service was built for.
 *
 * The method decorators have no constructor to take the container from, so they ask the instance
 * they decorate. A service that no container built, or that was built where the cache module is not
 * enabled, has none, and the decorated method then simply runs.
 *
 * @param instance - The decorated service (`this` in the decorated method).
 * @returns The manager, or `undefined`.
 */
export function managerOf (instance: unknown): CacheManager | undefined {
  const container = containerOf(instance)
  return container?.bound(CacheManager) === true ? container.make<CacheManager>(CacheManager) : undefined
}

/**
 * Run `factory` for `key` at most once at a time: concurrent calls share the in-flight promise,
 * so a cold key is never computed twice under a burst (cache stampede / dogpile protection).
 *
 * @param inflight - The shared in-flight map.
 * @param key - The cache key.
 * @param factory - The value producer.
 * @returns The produced value.
 */
export async function singleFlight<T> (inflight: Map<string, Promise<any>>, key: string, factory: () => Promise<T>): Promise<T> {
  const pending = inflight.get(key)
  if (pending !== undefined) { return await pending as T }

  const promise = (async () => await factory())()
  inflight.set(key, promise)

  try {
    return await promise
  } finally {
    inflight.delete(key)
  }
}

/**
 * A small, stable, non-cryptographic hash (FNV-1a), 32 bits, as 8 hex characters.
 *
 * Deterministic across runs, and **not** collision-resistant: two different inputs share a hash
 * after a few tens of thousands of distinct ones. It is therefore never used to derive a cache
 * key (see {@link defaultKey}, which uses SHA-256), and must not be used for one.
 *
 * @param input - The string to hash.
 * @returns An 8-char hex hash.
 */
export function hash (input: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < input.length; i++) {
    h ^= input.codePointAt(i) as number
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(16).padStart(8, '0')
}

/**
 * Build a default cache key for a decorated method: `Class.method:<fingerprint(args)>`.
 *
 * The fingerprint is the first 128 bits of the SHA-256 of a canonical text of the arguments (32 hex
 * characters). A cache key decides whose answer is served, so two different calls must never share
 * one: the canonical text tells apart what `JSON.stringify` writes the same (`undefined` and `null`,
 * `NaN`, a `Map` and a `Set`, a `BigInt`, one class instance and another), and the digest is not
 * something a caller can aim at to plant an answer under another call's key.
 *
 * @param scope - The class/method scope (e.g. `'UserService.getName'`).
 * @param args - The call arguments.
 * @returns The derived key.
 */
export function defaultKey (scope: string, args: unknown[]): string {
  return `${scope}:${sha256(canonical(args, [])).slice(0, 32)}`
}

/**
 * Resolve the cache key for a decorated method call: an explicit string, a function of the
 * arguments, or the derived `Class.method:<fingerprint(args)>` default.
 *
 * @param key - The configured key option (if any).
 * @param self - The instance the method ran on (for the class name).
 * @param methodName - The decorated method's name.
 * @param args - The call arguments.
 * @returns The resolved cache key.
 */
export function resolveDecoratorKey (key: CacheKeyOption | undefined, self: any, methodName: string, args: unknown[]): string {
  if (typeof key === 'string') { return key }
  if (typeof key === 'function') { return key(...args) }
  const scope = `${String(self?.constructor?.name ?? 'Cache')}.${methodName}`
  return defaultKey(scope, args)
}

/**
 * The order the keys of an object are written in: by UTF-16 code unit, as `sort()` does by default,
 * said out loud. It is not `localeCompare`: a key must come out the same on every machine, and the
 * order of a locale is not.
 *
 * @param a - A key.
 * @param b - Another key.
 * @returns A negative number when `a` comes first, a positive one when `b` does, 0 when they are equal.
 */
const byCodeUnits = (a: string, b: string): number => Number(a > b) - Number(a < b)

/**
 * A text for a value that is the same for equal values and different for different ones.
 *
 * Every form starts with its own token and strings are always quoted, so no value can be written to
 * look like another (the string `'null'` is `"null"`, never `null`). Object keys are sorted, so two
 * equal objects written in another order give the same text; arrays, maps and sets keep their order.
 * A value met again inside itself is written as the depth of the ancestor it points back to.
 *
 * @param value - The value to write.
 * @param ancestors - The objects being written, outermost first.
 * @returns The canonical text.
 */
function canonical (value: unknown, ancestors: object[]): string {
  switch (typeof value) {
    case 'string': return JSON.stringify(value)
    case 'number': return Object.is(value, -0) ? '-0' : String(value)
    case 'bigint': return `${value}n`
    case 'symbol': return `Symbol(${JSON.stringify(value.description ?? '')})`
    case 'function': return `Function(${JSON.stringify(value.name)})`
    case 'boolean':
    case 'undefined': return String(value)
  }

  if (value === null) { return 'null' }

  const seen = ancestors.indexOf(value as object)
  if (seen !== -1) { return `#${seen}` }

  const inside = [...ancestors, value as object]
  const each = (items: Iterable<unknown>): string => Array.from(items, (item) => canonical(item, inside)).join(',')
  const name = (value as object).constructor?.name ?? 'Object'

  if (Array.isArray(value)) { return `[${each(value)}]` }
  if (value instanceof Map) { return `Map[${each(value)}]` }
  if (value instanceof Set) { return `Set[${each(value)}]` }
  if (value instanceof RegExp) { return `RegExp(${JSON.stringify(String(value))})` }
  if (value instanceof ArrayBuffer) { return `ArrayBuffer[${each(new Uint8Array(value))}]` }
  if (ArrayBuffer.isView(value)) {
    return `${name}[${each(new Uint8Array(value.buffer, value.byteOffset, value.byteLength))}]`
  }

  // What an object says about itself when it serializes itself (a `Date`, a `URL`, a decimal type).
  const custom = (value as { toJSON?: unknown }).toJSON
  if (typeof custom === 'function') { return `${name}(${canonical(custom.call(value), inside)})` }

  const fields = Object.keys(value as object).sort(byCodeUnits).map((key) => {
    return `${JSON.stringify(key)}:${canonical((value as Record<string, unknown>)[key], inside)}`
  })

  return `${name === 'Object' ? '' : name}{${fields.join(',')}}`
}

/** The SHA-256 round constants: the first 32 bits of the cube roots of the first 64 primes. */
const SHA256_K = Uint32Array.of(
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
)

/**
 * The SHA-256 of a text, in hex.
 *
 * Written out rather than imported from `node:crypto`, because a digest has to be computed
 * synchronously (a key is needed before the call is made) and this module also runs in a browser
 * bundle, where `node:crypto` does not exist and Web Crypto only answers asynchronously.
 *
 * @param text - The text to digest (encoded as UTF-8).
 * @returns The 64-character hex digest.
 */
function sha256 (text: string): string {
  const bytes = new TextEncoder().encode(text)
  const padded = new Uint8Array(((bytes.length + 9 + 63) >> 6) << 6)
  const view = new DataView(padded.buffer)
  padded.set(bytes)
  padded[bytes.length] = 0x80
  view.setUint32(padded.length - 8, Math.floor((bytes.length * 8) / 2 ** 32))
  view.setUint32(padded.length - 4, (bytes.length * 8) >>> 0)

  const state = Uint32Array.of(
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
  )
  const w = new Uint32Array(64)
  const rotr = (x: number, n: number): number => (x >>> n) | (x << (32 - n))

  for (let offset = 0; offset < padded.length; offset += 64) {
    for (let i = 0; i < 16; i++) { w[i] = view.getUint32(offset + i * 4) }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3)
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10)
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0
    }

    let [a, b, c, d, e, f, g, h] = state
    for (let i = 0; i < 64; i++) {
      const t1 = (h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + SHA256_K[i] + w[i]) >>> 0
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0
      h = g; g = f; f = e; e = (d + t1) >>> 0
      d = c; c = b; b = a; a = (t1 + t2) >>> 0
    }

    state[0] += a; state[1] += b; state[2] += c; state[3] += d
    state[4] += e; state[5] += f; state[6] += g; state[7] += h
  }

  return Array.from(state, (word) => word.toString(16).padStart(8, '0')).join('')
}

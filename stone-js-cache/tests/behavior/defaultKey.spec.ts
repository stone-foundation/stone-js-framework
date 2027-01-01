import { createHash } from 'node:crypto'
import { defaultKey } from '../../src/utils'
import { CacheManager } from '../../src/CacheManager'
import { Cacheable } from '../../src/decorators/Cacheable'
import { MemoryCacheStore } from '../../src/drivers/MemoryCacheStore'
import { owned } from '../support/owned'

/** The 128 first bits of the SHA-256 of a text, in hex: what a derived key ends with. */
const digest = (text: string): string => createHash('sha256').update(text).digest('hex').slice(0, 32)

/** Two argument lists found by a search: the old 32-bit key was the same for both (`4fa115ba`). */
const COLLIDING = [['f2kb8x26772'], ['qylqasx40356']]

describe('the key derived from a method call', () => {
  it('is the scope and the SHA-256 of the arguments, truncated to 128 bits', () => {
    expect(defaultKey('Svc.m', ['abc'])).toBe(`Svc.m:${digest('["abc"]')}`)
    expect(defaultKey('Svc.m', [1, 'a', true, null, { b: 2, a: [1] }])).toMatch(/^Svc\.m:[0-9a-f]{32}$/)
  })

  it('hashes long and non-ASCII arguments the way SHA-256 does (multi-block, UTF-8)', () => {
    for (const text of ['', 'é', '日本語 🚀', 'x'.repeat(55), 'x'.repeat(56), 'x'.repeat(64), 'x'.repeat(1000)]) {
      expect(defaultKey('S.m', [text])).toBe(`S.m:${digest(JSON.stringify([text]))}`)
    }
  })

  it('does not collide on the two arguments that collided with the 32-bit hash', () => {
    const [first, second] = COLLIDING
    expect(defaultKey('Svc.m', first)).not.toBe(defaultKey('Svc.m', second))
  })

  it('serves each of two colliding calls its own answer, through the real decorator and store', async () => {
    const manager = CacheManager.create('memory').register('memory', MemoryCacheStore.create({ name: 'f3-collision' }))
    const lookup = vi.fn(async (id: string) => `profile of ${id}`)
    const read = Cacheable()(lookup, { name: 'read', kind: 'method' } as any, {}) as (...a: any[]) => Promise<string>
    const self = owned(manager, 'Profiles')

    expect(await read.call(self, COLLIDING[0][0])).toBe(`profile of ${COLLIDING[0][0]}`)
    expect(await read.call(self, COLLIDING[1][0])).toBe(`profile of ${COLLIDING[1][0]}`)
    expect(lookup).toHaveBeenCalledTimes(2)
  })

  it('tells apart arguments that JSON.stringify writes the same', () => {
    const keys = [
      [undefined], [null], [], [NaN], [Infinity], [-Infinity], [0], [-0], ['undefined'], ['null'], ['NaN'],
      [1n], [1], ['1'], [10n], [[1, 2]], [['1', '2']], [{ 0: 1 }], [[1]],
      [new Map([[1, 2]])], [new Map()], [new Set([1])], [new Set()], [{}], [[]],
      [new Date(0)], [new Date(1)], [new Date(NaN)], [new URL('https://a.test/')], [new URL('https://b.test/')],
      [new Uint8Array([1, 2])], [new Uint8Array([1, 3])], [/a/g], [/a/i],
      [Symbol('a')], [Symbol('b')], [Symbol()], [() => 1], [function named () {}],
      [new ArrayBuffer(2)], [new ArrayBuffer(3)], [new DataView(new ArrayBuffer(2))], [new Uint16Array([1])],
      [{ a: undefined }], [{ a: null }], [{ a: 1n }], [{ a: 2n }], [{ a: '1n' }]
    ].map((args) => defaultKey('S.m', args))

    expect(new Set(keys).size).toBe(keys.length)
  })

  it('tells a class instance from a plain object holding the same fields', () => {
    class Filter { constructor (public readonly q: string) {} }
    expect(defaultKey('S.m', [new Filter('a')])).not.toBe(defaultKey('S.m', [{ q: 'a' }]))
    expect(defaultKey('S.m', [new Filter('a')])).toBe(defaultKey('S.m', [new Filter('a')]))
  })

  it('writes an object with no prototype, or a field called constructor, like any other object', () => {
    expect(defaultKey('S.m', [Object.create(null)])).toBe(defaultKey('S.m', [{}]))
    expect(defaultKey('S.m', [{ constructor: 5, a: 1 }])).toBe(defaultKey('S.m', [{ a: 1, constructor: 5 }]))
    expect(defaultKey('S.m', [{ constructor: 5 }])).not.toBe(defaultKey('S.m', [{ constructor: 6 }]))
  })

  it('gives equal arguments the same key whatever the order their properties were written in', () => {
    expect(defaultKey('S.m', [{ a: 1, b: { c: 2, d: 3 } }])).toBe(defaultKey('S.m', [{ b: { d: 3, c: 2 }, a: 1 }]))
    expect(defaultKey('S.m', [[1, 2]])).not.toBe(defaultKey('S.m', [[2, 1]]))
  })

  it('writes the properties in UTF-16 code unit order, which no locale changes', () => {
    // Capitals first, then lower case, then what is beyond ASCII: not the order `localeCompare` gives.
    const key = defaultKey('S.m', [{ b: 1, 'é': 4, a: 3, A: 2 }])

    expect(key).toBe(`S.m:${digest('[{"A":2,"a":3,"b":1,"é":4}]')}`)
  })

  it('does not fold different circular or bigint-bearing arguments together', () => {
    const a: any = { name: 'a' }; a.self = a
    const b: any = { name: 'b' }; b.self = b
    const c: any = { name: 'a', child: { parent: null } }; c.child.parent = c

    expect(defaultKey('S.m', [a])).not.toBe(defaultKey('S.m', [b]))
    expect(defaultKey('S.m', [a])).not.toBe(defaultKey('S.m', [c]))
    expect(defaultKey('S.m', [a])).toBe(defaultKey('S.m', [a]))
  })

  it('is stable: the same call, in another run, makes the same key', () => {
    expect(defaultKey('Svc.m', ['f2kb8x26772', { page: 2 }])).toBe(defaultKey('Svc.m', ['f2kb8x26772', { page: 2 }]))
  })
})

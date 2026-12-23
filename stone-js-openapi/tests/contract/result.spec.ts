import { DEFAULT_IGNORED_KEYS } from '../../src/contract/compareContracts'
import { answers, compare, Doc, doc, freeze, found, getting, posting } from './helpers'
import contractTasks from './fixtures/contract-tasks.json'
import mainTasks from './fixtures/main-tasks.json'

const string = { type: 'string' }
const get = (path: string, operation: Doc = {}): Doc => ({ [path]: { get: { responses: answers(), ...operation } } })

describe('compareContracts: the result', () => {
  describe('ok', () => {
    it.each([
      ['nothing to report', doc(get('/a')), doc(get('/a')), true],
      ['an extra operation, which is a warning', doc(get('/a')), doc({ ...get('/a'), ...get('/b') }), true],
      ['an unverified construct, which is not a failure', getting({ type: 'string', pattern: 'a' }), getting({ type: 'string', pattern: 'b' }), true],
      ['a missing operation', doc({ ...get('/a'), ...get('/b') }), doc(get('/a')), false],
      ['a mismatch', getting(string), getting({ type: 'number' }), false]
    ] as const)('is %s', (_name, contract, derived, ok) => {
      expect(compare(contract, derived).ok).toBe(ok)
    })

    it('is false for a missing finding that is not an operation', () => {
      expect(compare(posting({ type: 'object', properties: { a: string } }), posting({ type: 'object', properties: {} })).ok).toBe(false)
    })
  })

  describe('the summary and the counts', () => {
    it('counts each kind, and the operations of each document', () => {
      const contract = doc({ ...get('/a'), ...get('/b'), ...get('/c', { responses: answers(string) }) })
      const derived = doc({ ...get('/a'), ...get('/c', { responses: answers({ type: 'number' }) }), ...get('/d') })
      const result = compare(contract, derived)

      expect(result.summary).toEqual({ missing: 1, mismatch: 1, extra: 1, unverified: 0 })
      expect(result.operations).toEqual({ contract: 3, derived: 3, compared: 2 })
      expect(result.findings).toHaveLength(3)
    })

    it('counts nothing for two empty documents', () => {
      expect(compare({}, {})).toEqual({
        ok: true,
        summary: { missing: 0, mismatch: 0, extra: 0, unverified: 0 },
        operations: { contract: 0, derived: 0, compared: 0 },
        findings: []
      })
    })
  })

  describe('the order', () => {
    it('sorts by operation, then pointer, then code, whatever the order the documents were written in', () => {
      const contract = doc({
        '/b': { post: { responses: answers() }, get: { responses: answers() } },
        '/a': { get: { parameters: [{ name: 'z', in: 'query' }, { name: 'a', in: 'query' }], responses: answers() } }
      })
      const derived = doc({})
      const result = compare(contract, derived)

      expect(found(result).map(([, , operation]) => operation)).toEqual(['GET /a', 'GET /b', 'POST /b'])

      const parameters = compare(
        doc({ '/a': { get: { parameters: [{ name: 'z', in: 'query' }, { name: 'a', in: 'query' }], responses: answers() } } }),
        doc({ '/a': { get: { responses: answers() } } })
      )
      expect(found(parameters).map(([, , , pointer]) => pointer)).toEqual(['/parameters/query:a', '/parameters/query:z'])
    })

    it('sorts by code point, not by the locale of the machine', () => {
      const result = compare(
        doc({ '/a': { get: { parameters: [{ name: 'b', in: 'query' }, { name: 'B', in: 'query' }], responses: answers() } } }),
        doc({ '/a': { get: { responses: answers() } } })
      )
      expect(found(result).map(([, , , pointer]) => pointer)).toEqual(['/parameters/query:B', '/parameters/query:b'])
    })

    it('is the same on every run', () => {
      const first = compare(contractTasks, mainTasks)
      const second = compare(contractTasks, mainTasks)

      expect(second).toEqual(first)
      expect(JSON.stringify(second)).toBe(JSON.stringify(first))
    })

    it('breaks a tie on the code', () => {
      // The same operation and the same pointer, from two documents, with two different codes.
      const result = compare(
        doc({ '/a': { $ref: '#/nowhere' } }),
        doc({ '/a': { $ref: '#/paths/~1a' } })
      )
      expect(result.findings).toMatchObject([
        { operation: '* /a', pointer: '', code: 'ref.cycle', observed: '#/paths/~1a' },
        { operation: '* /a', pointer: '', code: 'ref.unresolved', expected: '#/nowhere' }
      ])
    })
  })

  describe('being a pure function', () => {
    it('reads deeply frozen documents without touching them', () => {
      const contract = freeze(JSON.parse(JSON.stringify(contractTasks)))
      const derived = freeze(JSON.parse(JSON.stringify(mainTasks)))
      const before = [JSON.stringify(contract), JSON.stringify(derived)]

      expect(() => compare(contract, derived)).not.toThrow()
      expect([JSON.stringify(contract), JSON.stringify(derived)]).toEqual(before)
    })

    it('gives back findings that are not pieces of the documents', () => {
      const contract = doc({ '/a': { post: { requestBody: { content: { 'application/json': { schema: { type: 'object', properties: { a: string } } } } }, responses: answers() } } })
      const derived = doc({ '/a': { post: { requestBody: { content: { 'application/json': { schema: { type: 'object', properties: {} } } } }, responses: answers() } } })
      const snapshot = JSON.stringify([contract, derived])

      const result = compare(contract, derived)
      const expected = result.findings[0].expected as Doc
      expected.type = 'changed'
      ;(result.findings as unknown as Doc[]).push({ added: true })

      expect(JSON.stringify([contract, derived])).toBe(snapshot)
      expect(compare(contract, derived).findings).toHaveLength(1)
      expect(compare(contract, derived).findings[0].expected).toEqual({ type: 'string' })
    })

    it('reads a document as it would be written to a file, so what a file cannot hold is not there', () => {
      const derived: Doc = getting({ type: 'string', validate: () => true, note: undefined })

      expect(compare(getting(string), derived).findings).toEqual([])
    })

    it('does not need the documents to be anything but data, and runs no network or file access', () => {
      expect(compare(JSON.parse('{"paths":{}}'), JSON.parse('{"paths":{}}')).ok).toBe(true)
    })
  })

  describe('refusing what is not a document', () => {
    it.each([
      ['a string', 'openapi: 3.0.3'],
      ['an array', []],
      ['null', null],
      ['undefined', undefined],
      ['a number', 3]
    ])('refuses %s as the contract', (_name, value) => {
      expect(() => compare(value, {})).toThrow(new TypeError('compareContracts: the contract must be an OpenAPI document (an object).'))
    })

    it('refuses what is not a document as the derived document, and says which', () => {
      expect(() => compare({}, 'nope')).toThrow(/the derived document must be an OpenAPI document/)
    })

    it('refuses an object that cannot be written as JSON, with the reason attached', () => {
      const loop: Doc = { paths: {} }
      loop.self = loop

      expect(() => compare(loop, {})).toThrow(/the contract cannot be written as JSON/)
      try {
        compare({}, loop)
      } catch (error) {
        expect((error as Error).cause).toBeInstanceOf(TypeError)
      }
      expect(() => compare({ paths: { big: 10n } }, {})).toThrow(TypeError)
    })
  })

  describe('the keys it leaves out by default', () => {
    it('names the text, the examples and the annotations', () => {
      expect(DEFAULT_IGNORED_KEYS).toEqual(expect.arrayContaining([
        'title', 'description', 'summary', 'example', 'examples', 'externalDocs', 'tags'
      ]))
      expect(DEFAULT_IGNORED_KEYS).toEqual(expect.arrayContaining(['default', 'deprecated', 'readOnly', 'writeOnly', 'xml']))
    })
  })

  describe('what it carries in a finding', () => {
    it('gives the operation, a pointer, what the contract says, what the code says, and a stable code', () => {
      const result = compare(
        getting({ type: 'integer', maximum: 10 }),
        getting({ type: 'integer', maximum: 20 })
      )

      expect(result.findings).toEqual([{
        kind: 'mismatch',
        code: 'schema.maximum.mismatch',
        operation: 'GET /x',
        pointer: '/responses/200/content/application~1json/schema/maximum',
        expected: { value: 10, exclusive: false },
        observed: { value: 20, exclusive: false }
      }])
    })

    it('leaves out what a side does not say, rather than writing null', () => {
      const result = compare(getting({ type: 'object', properties: { a: string } }), getting({ type: 'object', properties: {} }))

      expect('observed' in result.findings[0]).toBe(false)
      expect(result.findings[0].expected).toEqual({ type: 'string' })
    })

    it('gives an empty object for a property that has no schema of its own, only a mention in required', () => {
      const result = compare(
        getting({ type: 'object', required: ['a'] }),
        getting({ type: 'object', properties: { b: string } })
      )

      expect(result.findings.find((finding) => finding.code === 'schema.property.missing')?.expected).toEqual({})
    })

    it('gives an empty object for a property the code requires without declaring it', () => {
      const result = compare(
        getting({ type: 'object', properties: { b: string } }),
        getting({ type: 'object', required: ['a'], properties: { b: string } })
      )

      expect(result.findings.find((finding) => finding.code === 'schema.property.extra')?.observed).toEqual({})
    })
  })
})

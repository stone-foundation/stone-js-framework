import { answers, compare, Doc, doc, here, media, query } from './helpers'
import mainInvoices from './fixtures/main-invoices.json'
import mainMinimal from './fixtures/main-minimal.json'
import mainTasks from './fixtures/main-tasks.json'
import p0Invoices from './fixtures/p0-invoices.json'
import p0Minimal from './fixtures/p0-minimal.json'
import p0Tasks from './fixtures/p0-tasks.json'
import contractTasks from './fixtures/contract-tasks.json'

const string = { type: 'string' }

/**
 * The same document, written another way: every key in the opposite order, text and examples
 * everywhere, `nullable` written as a type array, bounds written for 3.1, routes written the way a
 * router writes them, and every body, answer, parameter and object schema moved to `components` and
 * referenced. It means exactly what the original means, which is the point: comparing the two must
 * find nothing.
 *
 * It reads a schema as any object with a `type` or `properties` of its own, which holds for the
 * fixtures here, none of which has a property called `type`.
 */
function respell (document: Doc): Doc {
  const copy = structuredClone(document)
  const components: Doc = { ...(copy.components ?? {}) }
  const schemas: Doc = { ...(components.schemas ?? {}) }
  let count = 0

  const shelve = (bucket: string, value: Doc): Doc => {
    const name = `Shelved${count++}`
    components[bucket] = { ...(components[bucket] ?? {}), [name]: value }
    return { $ref: `#/components/${bucket}/${name}` }
  }

  const dress = (node: unknown): unknown => {
    if (Array.isArray(node)) { return node.map(dress) }
    if (typeof node !== 'object' || node === null) { return node }

    const entries = Object.entries(node as Doc).map(([key, value]) => [key, dress(value)] as const)
    const out: Doc = Object.fromEntries(entries)
    const asSchema = 'type' in out || 'properties' in out

    if (asSchema) {
      if (out.nullable === true && typeof out.type === 'string') {
        out.type = [out.type, 'null']
        delete out.nullable
      }
      if (out.exclusiveMinimum === false) { delete out.exclusiveMinimum }
      out.title = 'Respelled'
      out.description = 'Written another way.'
      out.examples = ['anything']
      out.example = 'anything'
    }

    for (const key of ['required', 'enum', 'oneOf', 'anyOf', 'parameters']) {
      if (Array.isArray(out[key])) { out[key] = [...out[key]].reverse() }
    }

    return Object.fromEntries(Object.entries(out).reverse())
  }

  const shelveContent = (holder: Doc): void => {
    for (const entry of Object.values<Doc>(holder.content ?? {})) {
      if (typeof entry.schema === 'object' && entry.schema.type === 'object') {
        entry.schema = shelve('schemas', entry.schema)
      }
    }
  }

  for (const item of Object.values<Doc>(copy.paths)) {
    for (const operation of Object.values<Doc>(item)) {
      operation.summary = 'Written another way'
      operation.description = 'Some text.'
      operation.tags = ['respelled']
      operation.externalDocs = { url: 'https://example.com' }

      if (operation.requestBody !== undefined) {
        shelveContent(operation.requestBody)
        operation.requestBody = shelve('requestBodies', operation.requestBody)
      }
      for (const response of Object.values<Doc>(operation.responses ?? {})) { shelveContent(response) }
      for (const status of Object.keys(operation.responses ?? {})) {
        if (operation.responses[status].content !== undefined) {
          operation.responses[status] = shelve('responses', operation.responses[status])
        }
      }
      if (operation.parameters !== undefined) {
        operation.parameters = operation.parameters.map((parameter: Doc, index: number) => {
          return index % 2 === 0 ? shelve('parameters', parameter) : parameter
        })
      }
    }
  }

  copy.paths = Object.fromEntries(Object.entries(copy.paths).map(([path, item]) => [path.replace(/\{(\w+)\}/g, ':$1'), item]))
  copy.components = { ...components, ...(Object.keys(schemas).length > 0 ? { schemas } : {}) }

  return dress(copy) as Doc
}

const fixtures: Array<[string, Doc]> = [
  ['tasks as main derives it', mainTasks],
  ['minimal as main derives it', mainMinimal],
  ['invoices as main derives it', mainInvoices],
  ['tasks as the fixed derivation produces it', p0Tasks],
  ['minimal as the fixed derivation produces it', p0Minimal],
  ['invoices as the fixed derivation produces it', p0Invoices],
  ['tasks as a contract written first', contractTasks]
]

describe('compareContracts: normalisation', () => {
  describe.each(fixtures)('%s', (_name, fixture) => {
    it('has no difference with itself', () => {
      expect(compare(fixture, fixture)).toMatchObject({ ok: true, summary: { missing: 0, mismatch: 0, extra: 0, unverified: 0 }, findings: [] })
    })

    it('has no difference with itself written another way, in either order', () => {
      const another = respell(fixture)

      expect(JSON.stringify(another)).not.toBe(JSON.stringify(fixture))
      expect(compare(fixture, another).findings).toEqual([])
      expect(compare(another, fixture).findings).toEqual([])
    })

    it('has no difference with its own copy, whatever the order of its keys', () => {
      const reversed = JSON.parse(JSON.stringify(fixture), (_key, value) => {
        return typeof value === 'object' && value !== null && !Array.isArray(value)
          ? Object.fromEntries(Object.entries(value).reverse())
          : value
      })

      expect(compare(fixture, reversed).findings).toEqual([])
    })
  })

  it('writes the other way what it claims to', () => {
    const another = respell(p0Tasks)

    expect(Object.keys(another.paths)).toContain('/tasks/:id')
    expect(JSON.stringify(another)).toContain('"$ref"')
    expect(JSON.stringify(another)).toContain('"null"')
  })

  const spellings: Array<[string, Doc, Doc]> = [
    ['a route written with a colon, and the same with braces', doc({ '/a/:id': { get: { responses: answers() } } }), doc({ '/a/{id}': { get: { responses: answers() } } })],
    ['nullable, and a type that includes null', doc({ '/a': { get: { responses: answers({ type: 'string', nullable: true }) } } }), doc({ '/a': { get: { responses: answers({ type: ['null', 'string'] }) } } })],
    ['3.0 and 3.1 exclusive bounds', doc({ '/a': { get: { responses: answers({ type: 'number', minimum: 1, exclusiveMinimum: true }) } } }), doc({ '/a': { get: { responses: answers({ type: 'number', exclusiveMinimum: 1 }) } } })],
    ['an enum and a const', doc({ '/a': { get: { responses: answers({ const: 'x' }) } } }), doc({ '/a': { get: { responses: answers({ enum: ['x'] }) } } })],
    ['an inline schema and a referenced one', doc({ '/a': { get: { responses: answers(string) } } }), doc({ '/a': { get: { responses: answers({ $ref: '#/components/schemas/S' }) } } }, { schemas: { S: string } })],
    ['a parameter and a path-level parameter', doc({ '/a': { get: { parameters: [query('q', string)], responses: answers() } } }), doc({ '/a': { parameters: [query('q', string)], get: { responses: answers() } } })],
    ['the status 2XX and 2xx', doc({ '/a': { get: { responses: { '2XX': { description: 'x' } } } } }), doc({ '/a': { get: { responses: { '2xx': { description: 'x' } } } } })],
    ['text everywhere and none', doc({ '/a': { get: { summary: 's', description: 'd', tags: ['t'], externalDocs: { url: 'u' }, responses: { 200: { description: 'ok', content: { 'application/json': { schema: { ...string, description: 'x', title: 'y', example: 'z' }, example: 'q' } } } } } } }), doc({ '/a': { get: { responses: { 200: { description: 'different words', ...media(string) } } } } })]
  ]

  it.each(spellings)('treats %s as the same thing', (_name, left, right) => {
    expect(here(compare(left, right))).toEqual([])
    expect(here(compare(right, left))).toEqual([])
  })

  it('gives the same findings whatever the order the documents are written in', () => {
    const contract = JSON.parse(JSON.stringify(contractTasks))
    contract.paths['/tasks'].get.parameters[0].schema.maximum = 500
    contract.paths['/tasks/{id}'].delete.responses = { 200: { description: 'ok' } }

    const forward = compare(contract, mainTasks)
    const backward = compare(respell(contract), respell(mainTasks))

    expect(forward.findings.length).toBeGreaterThan(3)
    // The pointers are the same whichever way the documents were written; only values of what moved
    // to `components` could differ, and none of these findings point inside one.
    expect(backward.findings.map(({ kind, code, operation, pointer }) => [kind, code, operation, pointer]))
      .toEqual(forward.findings.map(({ kind, code, operation, pointer }) => [kind, code, operation, pointer]))
  })
})

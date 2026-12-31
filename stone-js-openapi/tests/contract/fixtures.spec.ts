import { compare, Doc, found } from './helpers'
import contractTasks from './fixtures/contract-tasks.json'
import mainTasks from './fixtures/main-tasks.json'
import p0Invoices from './fixtures/p0-invoices.json'
import p0Minimal from './fixtures/p0-minimal.json'
import p0Tasks from './fixtures/p0-tasks.json'

/**
 * Real documents, produced by running the generator on real applications (a router, a resource, a
 * validation schema, a protected route) and served by `/openapi.json`. Three were produced on main
 * (`main-*.json`: every GET also answers HEAD with the same operationId, the module's own routes are
 * in the document, a list is documented as one item). The `p0-*.json` ones are the same documents
 * written the way the derivation fixes in the same effort produce them, as plain fixtures: nothing
 * here depends on that work.
 *
 * `contract-tasks.json` is what a developer would write first, in 3.1.
 */
const BODY = '/requestBody/content/application~1json/schema'
const copy = (document: unknown): Doc => JSON.parse(JSON.stringify(document))

describe('compareContracts: real documents', () => {
  it('finds only what is really different between a contract written first and the derived document', () => {
    // The contract answers `204` for DELETE, which the derivation cannot read (it documents the
    // generator's default `200`, with no body), and writes `dueDate` as a `date-time` where the
    // schema says `string`. The first is unverified, the second a real mismatch the code must fix.
    const result = compare(contractTasks, p0Tasks)

    expect(result.operations).toEqual({ contract: 6, derived: 6, compared: 6 })
    expect(found(result)).toEqual([
      ['unverified', 'response.status.unverified', 'DELETE /tasks/{id}', '/responses'],
      ['mismatch', 'schema.format.mismatch', 'GET /tasks', '/responses/200/content/application~1json/schema/items/properties/dueDate/format'],
      ['mismatch', 'schema.format.mismatch', 'GET /tasks/{id}', '/responses/200/content/application~1json/schema/properties/dueDate/format'],
      ['mismatch', 'schema.format.mismatch', 'POST /tasks', '/responses/201/content/application~1json/schema/properties/dueDate/format'],
      ['mismatch', 'schema.format.mismatch', 'PUT /tasks/{id}', '/responses/200/content/application~1json/schema/properties/dueDate/format']
    ])
    expect(result.ok).toBe(false)
  })

  it('reports the derivation defects of main as extras, which are warnings and not failures', () => {
    const result = compare(p0Tasks, mainTasks)

    expect(result.ok).toBe(false) // the list is documented as one item on main: a real mismatch
    expect(found(result).filter(([kind]) => kind === 'extra').map(([, , operation]) => operation)).toEqual([
      'GET /docs',
      'GET /openapi.json',
      'HEAD /docs',
      'HEAD /openapi.json',
      'HEAD /tasks',
      'HEAD /tasks/{id}',
      'HEAD /tasks/{id}/comments/{commentId}'
    ])
    expect(found(result).filter(([kind]) => kind === 'mismatch')).toEqual([
      ['mismatch', 'schema.type.mismatch', 'GET /tasks', '/responses/200/content/application~1json/schema/type']
    ])
  })

  it('gives no finding for a contract that is the derived document, with its text removed', () => {
    const contract = copy(p0Tasks)
    for (const item of Object.values<Doc>(contract.paths)) {
      for (const operation of Object.values<Doc>(item)) {
        for (const response of Object.values<Doc>(operation.responses)) { response.description = 'x' }
        for (const parameter of operation.parameters ?? []) { delete parameter.description }
      }
    }

    expect(compare(contract, p0Tasks).findings).toEqual([])
  })

  describe('a contract drifting from the code, one edit at a time', () => {
    interface Drift {
      readonly name: string
      readonly edit: (contract: Doc) => void
      readonly expected: string[][]
    }

    const drifts: Drift[] = [
      {
        name: 'an operation removed from the contract',
        edit: (contract) => { delete contract.paths['/tasks/{id}/comments/{commentId}'] },
        expected: [['extra', 'operation.extra', 'GET /tasks/{id}/comments/{commentId}', '']]
      },
      {
        name: 'an operation added to the contract',
        edit: (contract) => { contract.paths['/tasks/{id}/archive'] = { post: { responses: { 204: { description: 'archived' } } } } },
        expected: [['missing', 'operation.missing', 'POST /tasks/{id}/archive', '']]
      },
      {
        name: 'an operationId renamed in the contract',
        edit: (contract) => { contract.paths['/tasks'].get.operationId = 'tasks.index' },
        expected: [['mismatch', 'operation.operationId.mismatch', 'GET /tasks', '/operationId']]
      },
      {
        name: 'a query parameter added to the contract',
        edit: (contract) => { contract.paths['/tasks'].get.parameters.push({ name: 'status', in: 'query', schema: { type: 'string' } }) },
        expected: [['missing', 'parameter.missing', 'GET /tasks', '/parameters/query:status']]
      },
      {
        name: 'a query parameter removed from the contract',
        edit: (contract) => { contract.paths['/tasks'].get.parameters = contract.paths['/tasks'].get.parameters.filter((p: Doc) => p.name !== 'sort') },
        expected: [['extra', 'parameter.extra', 'GET /tasks', '/parameters/query:sort']]
      },
      {
        name: 'a limit the contract allows to be larger than the code accepts',
        edit: (contract) => { contract.paths['/tasks'].get.parameters[0].schema.maximum = 200 },
        expected: [['mismatch', 'schema.maximum.mismatch', 'GET /tasks', '/parameters/query:limit/schema/maximum']]
      },
      {
        name: 'a limit the contract makes smaller than the code accepts, which the code accepts',
        edit: (contract) => { contract.paths['/tasks'].get.parameters[0].schema.maximum = 50 },
        expected: []
      },
      {
        name: 'a body property added to the contract',
        edit: (contract) => { contract.paths['/tasks'].post.requestBody.content['application/json'].schema.properties.dueDate = { type: 'string' } },
        expected: [['missing', 'schema.property.missing', 'POST /tasks', `${BODY}/properties/dueDate`]]
      },
      {
        name: 'a body property removed from the contract',
        edit: (contract) => { delete contract.paths['/tasks'].post.requestBody.content['application/json'].schema.properties.labels },
        expected: [['extra', 'schema.property.extra', 'POST /tasks', `${BODY}/properties/labels`]]
      },
      {
        name: 'a title the contract allows to be longer than the code accepts',
        edit: (contract) => { contract.paths['/tasks'].post.requestBody.content['application/json'].schema.properties.title.maxLength = 255 },
        expected: [['mismatch', 'schema.maxLength.mismatch', 'POST /tasks', `${BODY}/properties/title/maxLength`]]
      },
      {
        name: 'a status the contract answers with and the code does not',
        edit: (contract) => {
          const created = contract.paths['/tasks'].post.responses['201']
          delete contract.paths['/tasks'].post.responses['201']
          contract.paths['/tasks'].post.responses['200'] = created
        },
        expected: [
          ['missing', 'response.missing', 'POST /tasks', '/responses/200'],
          ['extra', 'response.extra', 'POST /tasks', '/responses/201']
        ]
      },
      {
        name: 'a field of the list the contract no longer promises, in a contract that closes its objects',
        edit: (contract) => {
          const items = contract.paths['/tasks'].get.responses['200'].content['application/json'].schema.items
          delete items.properties.tags
          items.required = items.required.filter((name: string) => name !== 'tags')
        },
        expected: [['mismatch', 'schema.property.forbidden', 'GET /tasks', '/responses/200/content/application~1json/schema/items/properties/tags']]
      },
      {
        name: 'a field of the answer whose type the contract changes, everywhere it appears',
        edit: (contract) => { contract.paths['/tasks'].post.responses['201'].content['application/json'].schema.properties.done = { type: 'string' } },
        expected: [['mismatch', 'schema.type.mismatch', 'POST /tasks', '/responses/201/content/application~1json/schema/properties/done/type']]
      },
      {
        name: 'a body the code closes, which the contract leaves open',
        edit: (contract) => { delete contract.paths['/tasks/{id}'].put.requestBody.content['application/json'].schema.additionalProperties },
        expected: [['unverified', 'schema.additionalProperties.unverified', 'PUT /tasks/{id}', `${BODY}/additionalProperties`]]
      }
    ]

    // The contract starts as the derived document itself (fixed shape): every edit is one drift.
    it.each(drifts)('$name', ({ edit, expected }) => {
      const contract = copy(p0Tasks)
      edit(contract)

      expect(found(compare(contract, p0Tasks))).toEqual(expected)
    })
  })

  it('compares a minimal application with itself, and with an extra route', () => {
    const contract = copy(p0Minimal)
    contract.paths['/ping'] = { get: { operationId: 'ping', responses: { 200: { description: 'OK' } } } }

    expect(found(compare(contract, p0Minimal))).toEqual([['missing', 'operation.missing', 'GET /ping', '']])
  })

  it('compares an application with explicit schemas to a contract that refines them', () => {
    const contract = copy(p0Invoices)
    contract.paths['/invoices'].post.requestBody.content['application/json'].schema.properties.lines.minItems = 2

    // The code accepts one line, and the contract promises that one is enough? No: it promises at
    // least two, and the code accepts that too. The reverse would be the drift.
    expect(found(compare(contract, p0Invoices))).toEqual([])

    const looser = copy(p0Invoices)
    looser.paths['/invoices'].post.requestBody.content['application/json'].schema.properties.lines.minItems = 0
    expect(found(compare(looser, p0Invoices))).toEqual([
      ['mismatch', 'schema.minItems.mismatch', 'POST /invoices', '/requestBody/content/application~1json/schema/properties/lines/minItems']
    ])
  })
})

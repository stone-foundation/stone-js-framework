import { answers, compare, Doc, doc, found, media, query, taking } from './helpers'

interface Case {
  readonly name: string
  readonly contract: Doc
  readonly derived: Doc
  readonly expected: string[][]
}

const string = { type: 'string' }
const get = (operation: Doc = {}): Doc => ({ get: { responses: answers(), ...operation } })
const post = (operation: Doc = {}): Doc => ({ post: { responses: answers(), ...operation } })
const body = (schema?: unknown, extra: Doc = {}): Doc => ({ requestBody: { required: true, ...media(schema), ...extra } })
const pathParam = (name: string, schema: unknown = string): Doc => ({ name, in: 'path', required: true, schema })

const operations: Case[] = [
  {
    name: 'an operation the code does not have',
    contract: doc({ '/a': get(), '/b': get() }),
    derived: doc({ '/a': get() }),
    expected: [['missing', 'operation.missing', 'GET /b', '']]
  },
  {
    name: 'an operation the contract does not have',
    contract: doc({ '/a': get() }),
    derived: doc({ '/a': get(), '/b': post() }),
    expected: [['extra', 'operation.extra', 'POST /b', '']]
  },
  {
    name: 'the same path under another method',
    contract: doc({ '/a': get() }),
    derived: doc({ '/a': post() }),
    expected: [['missing', 'operation.missing', 'GET /a', ''], ['extra', 'operation.extra', 'POST /a', '']]
  },
  {
    name: 'a path parameter renamed, which is another path',
    contract: doc({ '/a/{id}': get({ parameters: [pathParam('id')] }) }),
    derived: doc({ '/a/{key}': get({ parameters: [pathParam('key')] }) }),
    expected: [['missing', 'operation.missing', 'GET /a/{id}', ''], ['extra', 'operation.extra', 'GET /a/{key}', '']]
  },
  {
    name: 'a router path and a contract path',
    contract: doc({ '/a/{id}/b/{kind}': get({ parameters: [pathParam('id'), pathParam('kind')] }) }),
    derived: doc({ '/a/:id/b/:kind': get({ parameters: [pathParam('id'), pathParam('kind')] }) }),
    expected: []
  },
  {
    name: 'a colon that is not a whole segment',
    contract: doc({ '/a:b': get() }),
    derived: doc({ '/a:b': get() }),
    expected: []
  },
  {
    name: 'an operationId that differs',
    contract: doc({ '/a': get({ operationId: 'a.list' }) }),
    derived: doc({ '/a': get({ operationId: 'a.index' }) }),
    expected: [['mismatch', 'operation.operationId.mismatch', 'GET /a', '/operationId']]
  },
  {
    name: 'an operationId only one side has',
    contract: doc({ '/a': get({ operationId: 'a.list' }) }),
    derived: doc({ '/a': get() }),
    expected: []
  },
  {
    name: 'a document without paths',
    contract: { openapi: '3.1.0', info: { title: 't', version: '1' } },
    derived: doc({ '/a': get() }),
    expected: [['extra', 'operation.extra', 'GET /a', '']]
  },
  {
    name: 'junk where an operation should be',
    contract: doc({ '/a': { get: 'nope', post: null, parameters: 'nope' } }),
    derived: doc({ '/a': get() }),
    expected: [['extra', 'operation.extra', 'GET /a', '']]
  },
  {
    name: 'a path item that is a reference, and is followed',
    contract: doc({ '/a': { $ref: '#/components/pathItems/A' } }, { pathItems: { A: get() } }),
    derived: doc({ '/a': get() }),
    expected: []
  },
  {
    name: 'a path item that is a reference to nothing',
    contract: doc({ '/a': { $ref: 'other.yaml#/A' } }),
    derived: doc({ '/a': get() }),
    expected: [['unverified', 'ref.unresolved', '* /a', ''], ['extra', 'operation.extra', 'GET /a', '']]
  },
  {
    name: 'a path item reference that loops',
    contract: doc({ '/a': { $ref: '#/paths/~1b' }, '/b': { $ref: '#/paths/~1a' } }),
    derived: doc({}),
    expected: [['unverified', 'ref.cycle', '* /a', ''], ['unverified', 'ref.cycle', '* /b', '']]
  }
]

const parameters: Case[] = [
  {
    name: 'a parameter the code does not declare',
    contract: taking([query('limit', { type: 'integer' })]),
    derived: taking([]),
    expected: [['missing', 'parameter.missing', 'GET /x', '/parameters/query:limit']]
  },
  {
    name: 'a parameter the contract does not know',
    contract: taking([]),
    derived: taking([query('limit', { type: 'integer' })]),
    expected: [['extra', 'parameter.extra', 'GET /x', '/parameters/query:limit']]
  },
  {
    name: 'a parameter the code requires and the contract leaves optional',
    contract: taking([query('q', string)]),
    derived: taking([query('q', string, true)]),
    expected: [['mismatch', 'parameter.required.mismatch', 'GET /x', '/parameters/query:q/required']]
  },
  {
    name: 'a parameter the contract requires and the code leaves optional, which the code accepts',
    contract: taking([query('q', string, true)]),
    derived: taking([query('q', string)]),
    expected: []
  },
  {
    name: 'a path parameter, which is always required',
    contract: doc({ '/x/{id}': get({ parameters: [{ name: 'id', in: 'path', schema: string }] }) }),
    derived: doc({ '/x/{id}': get({ parameters: [pathParam('id')] }) }),
    expected: []
  },
  {
    name: 'a parameter the contract types as text and the code types as a number',
    contract: taking([query('page', string)]),
    derived: taking([query('page', { type: 'integer' })]),
    expected: [['mismatch', 'schema.type.mismatch', 'GET /x', '/parameters/query:page/schema/type']]
  },
  {
    name: 'a parameter the contract types as a number and the code takes as text, which is how it travels',
    contract: taking([query('page', { type: 'integer', minimum: 1 })]),
    derived: taking([query('page', string)]),
    expected: []
  },
  {
    name: 'a boolean and a number that travel as text',
    contract: taking([query('a', { type: 'boolean' }), query('b', { type: 'number' })]),
    derived: taking([query('a', string), query('b', string)]),
    expected: []
  },
  {
    name: 'an array, which does not travel as one piece of text',
    contract: taking([query('ids', { type: 'array', items: string })]),
    derived: taking([query('ids', string)]),
    expected: [['mismatch', 'schema.type.mismatch', 'GET /x', '/parameters/query:ids/schema/type']]
  },
  {
    name: 'a parameter bounded by the code and not by the contract',
    contract: taking([query('limit', { type: 'integer' })]),
    derived: taking([query('limit', { type: 'integer', maximum: 100 })]),
    expected: [['mismatch', 'schema.maximum.mismatch', 'GET /x', '/parameters/query:limit/schema/maximum']]
  },
  {
    name: 'a parameter enumerated by the code and not by the contract',
    contract: taking([query('sort', string)]),
    derived: taking([query('sort', { type: 'string', enum: ['a', 'b'] })]),
    expected: [['mismatch', 'schema.enum.mismatch', 'GET /x', '/parameters/query:sort/schema/enum']]
  },
  {
    name: 'the same name in another place, which is another parameter',
    contract: taking([{ name: 'id', in: 'query', schema: string }]),
    derived: taking([{ name: 'id', in: 'header', schema: string }]),
    expected: [['extra', 'parameter.extra', 'GET /x', '/parameters/header:id'], ['missing', 'parameter.missing', 'GET /x', '/parameters/query:id']]
  },
  {
    name: 'a header name in another case',
    contract: taking([{ name: 'X-Request-Id', in: 'header', schema: string }]),
    derived: taking([{ name: 'x-request-id', in: 'header', schema: string }]),
    expected: []
  },
  {
    name: 'a query name in another case, which is another name',
    contract: taking([query('Limit', string)]),
    derived: taking([query('limit', string)]),
    expected: [['missing', 'parameter.missing', 'GET /x', '/parameters/query:Limit'], ['extra', 'parameter.extra', 'GET /x', '/parameters/query:limit']]
  },
  {
    name: 'the headers the specification says to ignore',
    contract: taking([
      { name: 'Accept', in: 'header', schema: string },
      { name: 'Content-Type', in: 'header', schema: string },
      { name: 'Authorization', in: 'header', schema: string }
    ]),
    derived: taking([]),
    expected: []
  },
  {
    name: 'a parameter that is a reference',
    contract: taking([{ $ref: '#/components/parameters/Limit' }], { parameters: { Limit: query('limit', { type: 'integer' }) } }),
    derived: taking([query('limit', { type: 'integer' })]),
    expected: []
  },
  {
    name: 'a parameter that is a reference to nothing',
    contract: taking([{ $ref: '#/components/parameters/Nope' }]),
    derived: taking([]),
    expected: [['unverified', 'ref.unresolved', 'GET /x', '/parameters/#~1components~1parameters~1Nope']]
  },
  {
    name: 'parameters shared by the whole path, and one an operation redefines',
    contract: doc({
      '/x/{id}': {
        parameters: [pathParam('id', { type: 'integer' }), query('q', string)],
        get: { parameters: [query('q', string, true)], responses: answers() }
      }
    }),
    derived: doc({ '/x/{id}': get({ parameters: [pathParam('id'), query('q', string, true)] }) }),
    expected: []
  },
  {
    name: 'a parameter that is not one',
    contract: taking([{ in: 'query' }, { name: 'a' }, 'nope' as unknown as Doc]),
    derived: taking([]),
    expected: []
  },
  {
    name: 'a parameter whose schema only one side gives',
    contract: taking([query('q')]),
    derived: taking([query('q', string)]),
    expected: [['unverified', 'schema.unconstrained', 'GET /x', '/parameters/query:q/schema']]
  },
  {
    name: 'a parameter whose schema only the contract gives',
    contract: taking([query('q', string)]),
    derived: taking([query('q')]),
    expected: [['unverified', 'schema.unconstrained', 'GET /x', '/parameters/query:q/schema']]
  },
  {
    name: 'a parameter whose schema neither side gives',
    contract: taking([query('q')]),
    derived: taking([query('q')]),
    expected: []
  }
]

const bodies: Case[] = [
  {
    name: 'a body the code does not take',
    contract: doc({ '/x': post(body(string)) }),
    derived: doc({ '/x': post() }),
    expected: [['missing', 'requestBody.missing', 'POST /x', '/requestBody']]
  },
  {
    name: 'a body the contract does not know',
    contract: doc({ '/x': post() }),
    derived: doc({ '/x': post(body(string)) }),
    expected: [['extra', 'requestBody.extra', 'POST /x', '/requestBody']]
  },
  {
    name: 'a body the code requires and the contract leaves optional',
    contract: doc({ '/x': post({ requestBody: media(string) }) }),
    derived: doc({ '/x': post(body(string)) }),
    expected: [['mismatch', 'requestBody.required.mismatch', 'POST /x', '/requestBody/required']]
  },
  {
    name: 'a body the contract requires and the code leaves optional, which the code accepts',
    contract: doc({ '/x': post(body(string)) }),
    derived: doc({ '/x': post({ requestBody: media(string) }) }),
    expected: []
  },
  {
    name: 'a media type the code does not take',
    contract: doc({ '/x': post({ requestBody: { content: { 'application/json': { schema: string }, 'multipart/form-data': { schema: string } } } }) }),
    derived: doc({ '/x': post({ requestBody: media(string) }) }),
    expected: [['missing', 'requestBody.mediaType.missing', 'POST /x', '/requestBody/content/multipart~1form-data']]
  },
  {
    name: 'a media type the contract does not know',
    contract: doc({ '/x': post({ requestBody: media(string) }) }),
    derived: doc({ '/x': post({ requestBody: { content: { 'application/json': { schema: string }, 'text/plain': { schema: string } } } }) }),
    expected: [['extra', 'requestBody.mediaType.extra', 'POST /x', '/requestBody/content/text~1plain']]
  },
  {
    name: 'a media type with parameters, and in capitals',
    contract: doc({ '/x': post({ requestBody: media(string, 'Application/JSON; charset=utf-8') }) }),
    derived: doc({ '/x': post({ requestBody: media(string) }) }),
    expected: []
  },
  {
    name: 'a media type the contract writes as a wildcard',
    contract: doc({ '/x': post({ requestBody: { content: { '*/*': { schema: string } } } }) }),
    derived: doc({ '/x': post({ requestBody: media(string) }) }),
    expected: []
  },
  {
    name: 'a media range the contract writes, which covers what the code takes',
    contract: doc({ '/x': post({ requestBody: { content: { 'application/*': { schema: string } } } }) }),
    derived: doc({ '/x': post({ requestBody: media({ type: 'number' }) }) }),
    expected: [['mismatch', 'schema.type.mismatch', 'POST /x', '/requestBody/content/application~1*/schema/type']]
  },
  {
    name: 'a media range that covers nothing the code takes',
    contract: doc({ '/x': post({ requestBody: { content: { 'text/*': { schema: string } } } }) }),
    derived: doc({ '/x': post({ requestBody: media(string) }) }),
    expected: [
      ['extra', 'requestBody.mediaType.extra', 'POST /x', '/requestBody/content/application~1json'],
      ['missing', 'requestBody.mediaType.missing', 'POST /x', '/requestBody/content/text~1*']
    ]
  },
  {
    name: 'a body that is a reference',
    contract: doc({ '/x': post({ requestBody: { $ref: '#/components/requestBodies/B' } }) }, { requestBodies: { B: { required: true, ...media(string) } } }),
    derived: doc({ '/x': post(body(string)) }),
    expected: []
  },
  {
    name: 'a body that is a reference to nothing',
    contract: doc({ '/x': post({ requestBody: { $ref: '#/components/requestBodies/Nope' } }) }),
    derived: doc({ '/x': post(body(string)) }),
    expected: [
      ['unverified', 'ref.unresolved', 'POST /x', '/requestBody'],
      ['extra', 'requestBody.extra', 'POST /x', '/requestBody']
    ]
  },
  {
    name: 'a media type with no schema on one side',
    contract: doc({ '/x': post(body()) }),
    derived: doc({ '/x': post(body(string)) }),
    expected: [['unverified', 'schema.unconstrained', 'POST /x', '/requestBody/content/application~1json/schema']]
  },
  {
    name: 'a media type with no schema on the other side',
    contract: doc({ '/x': post(body(string)) }),
    derived: doc({ '/x': post(body()) }),
    expected: [['unverified', 'schema.unconstrained', 'POST /x', '/requestBody/content/application~1json/schema']]
  },
  {
    name: 'a media type the code does not take, and which the contract gives no schema',
    contract: doc({ '/x': post({ requestBody: { content: { 'application/json': { schema: string }, 'text/plain': {} } } }) }),
    derived: doc({ '/x': post({ requestBody: media(string) }) }),
    expected: [['missing', 'requestBody.mediaType.missing', 'POST /x', '/requestBody/content/text~1plain']]
  },
  {
    name: 'a media type the contract does not know, and which the code gives no schema',
    contract: doc({ '/x': post({ requestBody: media(string) }) }),
    derived: doc({ '/x': post({ requestBody: { content: { 'application/json': { schema: string }, 'text/plain': 'junk' } } }) }),
    expected: [['extra', 'requestBody.mediaType.extra', 'POST /x', '/requestBody/content/text~1plain']]
  },
  {
    name: 'a body whose property the code does not declare',
    contract: doc({ '/x': post(body({ type: 'object', properties: { title: string, done: { type: 'boolean' } }, required: ['title'] })) }),
    derived: doc({ '/x': post(body({ type: 'object', properties: { title: string }, required: ['title'] })) }),
    expected: [['missing', 'schema.property.missing', 'POST /x', '/requestBody/content/application~1json/schema/properties/done']]
  }
]

const answered = (schema?: unknown, status = '200'): Doc => ({ responses: answers(schema, status) })

const responses: Case[] = [
  {
    name: 'answers that fit',
    contract: doc({ '/x': get(answered(string)) }),
    derived: doc({ '/x': get(answered(string)) }),
    expected: []
  },
  {
    name: 'an answer whose schema the code does not fit inside',
    contract: doc({ '/x': get(answered({ type: 'object', properties: { id: { type: 'integer' } }, required: ['id'] })) }),
    derived: doc({ '/x': get(answered({ type: 'object', properties: { id: string }, required: ['id'] })) }),
    expected: [['mismatch', 'schema.type.mismatch', 'GET /x', '/responses/200/content/application~1json/schema/properties/id/type']]
  },
  {
    name: 'a success the contract promises and the code never answers',
    contract: doc({ '/x': get({ responses: { ...answers(string), ...answers(string, '201') } }) }),
    derived: doc({ '/x': get(answered(string)) }),
    expected: [['missing', 'response.missing', 'GET /x', '/responses/201']]
  },
  {
    name: 'a success the code answers and the contract does not announce',
    contract: doc({ '/x': get(answered(string)) }),
    derived: doc({ '/x': get({ responses: { ...answers(string), ...answers(string, '201') } }) }),
    expected: [['extra', 'response.extra', 'GET /x', '/responses/201']]
  },
  {
    name: 'a status the code answers and the contract says otherwise, both with a body',
    contract: doc({ '/x': get(answered(string, '201')) }),
    derived: doc({ '/x': get(answered(string)) }),
    expected: [['extra', 'response.extra', 'GET /x', '/responses/200'], ['missing', 'response.missing', 'GET /x', '/responses/201']]
  },
  {
    name: 'a status the derivation could only guess, which is not contradicted by the contract',
    contract: doc({ '/x': get({ responses: { 204: { description: 'gone' } } }) }),
    derived: doc({ '/x': get({ responses: { 200: { description: 'OK' } } }) }),
    expected: [['unverified', 'response.status.unverified', 'GET /x', '/responses']]
  },
  {
    name: 'a success the contract promises where the code answers nothing successful',
    contract: doc({ '/x': get(answered(string)) }),
    derived: doc({ '/x': get({ responses: { 500: { description: 'broken' } } }) }),
    expected: [['missing', 'response.missing', 'GET /x', '/responses/200']]
  },
  {
    name: 'a success the contract does not announce, when it has a default that may cover it',
    contract: doc({ '/x': get({ responses: { default: { description: 'whatever' } } }) }),
    derived: doc({ '/x': get(answered(string)) }),
    expected: [['unverified', 'response.default.unverified', 'GET /x', '/responses/200']]
  },
  {
    name: 'a success range that covers the status the code answers',
    contract: doc({ '/x': get({ responses: { '2XX': { description: 'ok', ...media(string) } } }) }),
    derived: doc({ '/x': get(answered(string, '201')) }),
    expected: []
  },
  {
    name: 'a success range in lower case',
    contract: doc({ '/x': get({ responses: { '2xx': { description: 'ok', ...media(string) } } }) }),
    derived: doc({ '/x': get(answered(string)) }),
    expected: []
  },
  {
    name: 'a success range whose body the code does not fit inside',
    contract: doc({ '/x': get({ responses: { '2XX': { description: 'ok', ...media(string) } } }) }),
    derived: doc({ '/x': get(answered({ type: 'number' }, '202')) }),
    expected: [['mismatch', 'schema.type.mismatch', 'GET /x', '/responses/2XX/content/application~1json/schema/type']]
  },
  {
    name: 'every error, redirect and informational answer, which this layer does not look at',
    contract: doc({ '/x': get({ responses: { ...answers(string), 404: { description: 'no' }, 301: { description: 'moved' }, 100: { description: 'go' } } }) }),
    derived: doc({ '/x': get({ responses: { ...answers(string), 500: { description: 'broken' }, 422: { description: 'bad' } } }) }),
    expected: []
  },
  {
    name: 'a body the code does not describe, which a derived document often cannot',
    contract: doc({ '/x': get(answered(string)) }),
    derived: doc({ '/x': get({ responses: { 200: { description: 'OK' } } }) }),
    expected: [['unverified', 'response.body.undescribed', 'GET /x', '/responses/200/content']]
  },
  {
    name: 'a body the code describes and the contract does not',
    contract: doc({ '/x': get({ responses: { 200: { description: 'ok' } } }) }),
    derived: doc({ '/x': get(answered(string)) }),
    expected: [['extra', 'response.body.extra', 'GET /x', '/responses/200/content']]
  },
  {
    name: 'no body on either side',
    contract: doc({ '/x': get({ responses: { 204: { description: 'gone' } } }) }),
    derived: doc({ '/x': get({ responses: { 204: { description: 'gone' } } }) }),
    expected: []
  },
  {
    name: 'a media type the contract announces and the code does not answer with',
    contract: doc({ '/x': get({ responses: { 200: { description: 'ok', content: { 'application/json': { schema: string }, 'text/csv': { schema: string } } } } }) }),
    derived: doc({ '/x': get(answered(string)) }),
    expected: [['missing', 'response.mediaType.missing', 'GET /x', '/responses/200/content/text~1csv']]
  },
  {
    name: 'a media type the code answers with and the contract does not announce',
    contract: doc({ '/x': get(answered(string)) }),
    derived: doc({ '/x': get({ responses: { 200: { description: 'ok', content: { 'application/json': { schema: string }, 'text/csv': { schema: string } } } } }) }),
    expected: [['extra', 'response.mediaType.extra', 'GET /x', '/responses/200/content/text~1csv']]
  },
  {
    name: 'an answer that is a reference',
    contract: doc({ '/x': get({ responses: { 200: { $ref: '#/components/responses/Ok' } } }) }, { responses: { Ok: { description: 'ok', ...media(string) } } }),
    derived: doc({ '/x': get(answered(string)) }),
    expected: []
  },
  {
    name: 'an answer that is a reference to nothing',
    contract: doc({ '/x': get({ responses: { 200: { $ref: '#/components/responses/Nope' } } }) }),
    derived: doc({ '/x': get(answered(string)) }),
    expected: [
      ['unverified', 'ref.unresolved', 'GET /x', '/responses/200'],
      ['extra', 'response.extra', 'GET /x', '/responses/200']
    ]
  },
  {
    name: 'an answer on the code side that is a reference to nothing',
    contract: doc({ '/x': get(answered(string)) }),
    derived: doc({ '/x': get({ responses: { 200: { $ref: '#/components/responses/Nope' } } }) }),
    expected: [
      ['unverified', 'ref.unresolved', 'GET /x', '/responses/200'],
      ['missing', 'response.missing', 'GET /x', '/responses/200']
    ]
  },
  {
    name: 'a response object that is not one',
    contract: doc({ '/x': get({ responses: { 200: 'nope' } }) }),
    derived: doc({ '/x': get({ responses: { 200: { description: 'OK' } } }) }),
    expected: []
  },
  {
    name: 'responses that are not an object',
    contract: doc({ '/x': get({ responses: 'nope' }) }),
    derived: doc({ '/x': get({ responses: {} }) }),
    expected: []
  }
]

describe('compareContracts: operations, parameters, bodies and responses', () => {
  describe.each([
    ['operations', operations],
    ['parameters', parameters],
    ['request bodies', bodies],
    ['success responses', responses]
  ] as const)('%s', (_name, cases) => {
    it.each(cases)('$name', ({ contract, derived, expected }) => {
      expect(found(compare(contract, derived))).toEqual(expected)
    })
  })

  it('compares each operation of a path by itself', () => {
    const result = compare(
      doc({ '/x': { get: { responses: answers(string) }, post: body(string) } }),
      doc({ '/x': { get: { responses: answers({ type: 'number' }) }, post: body(string) } })
    )

    expect(found(result).map(([, , operation]) => operation)).toEqual(['GET /x'])
  })

  it('says what the contract promised about an operation the code lacks, and what the code declares about one the contract lacks', () => {
    const result = compare(
      doc({ '/a': { get: { operationId: 'a.get', parameters: [query('q', string)], responses: answers(string) }, put: body(string) } }),
      doc({ '/b': { post: { operationId: 'b.post', parameters: [query('z', string)], ...body(string), responses: answers(string, '201') } } })
    )

    expect(result.findings).toEqual([
      { kind: 'missing', code: 'operation.missing', operation: 'GET /a', pointer: '', expected: { operationId: 'a.get', parameters: ['query:q'], responses: ['200'] } },
      { kind: 'extra', code: 'operation.extra', operation: 'POST /b', pointer: '', observed: { operationId: 'b.post', parameters: ['query:z'], requestBody: ['application/json'], responses: ['201'] } },
      { kind: 'missing', code: 'operation.missing', operation: 'PUT /a', pointer: '', expected: { parameters: [], requestBody: ['application/json'], responses: [] } }
    ])
  })

  it('puts the contract on the expected side and the code on the observed side', () => {
    const result = compare(
      doc({ '/x': post(body({ type: 'object', properties: { a: string } })) }),
      doc({ '/x': post(body({ type: 'object', properties: { a: { type: 'number' } } })) })
    )

    expect(result.findings).toEqual([{
      kind: 'mismatch',
      code: 'schema.type.mismatch',
      operation: 'POST /x',
      pointer: '/requestBody/content/application~1json/schema/properties/a/type',
      expected: ['string'],
      observed: ['number']
    }])
  })
})

import { ANSWER, BODY, compare, Doc, getting, here, posting } from './helpers'

const string: Doc = { type: 'string' }
const object = (properties: Doc, extra: Doc = {}): Doc => ({ type: 'object', properties, ...extra })

/** Both directions: what is undecidable is reported the same whichever side must fit. */
const bothWays = (contract: Doc, derived: Doc, options?: Parameters<typeof compare>[2]): { request: string[][], response: string[][] } => ({
  request: here(compare(posting(contract.schema, contract.components), posting(derived.schema, derived.components), options))
    .map(([kind, code, pointer]) => [kind, code, pointer.replace(BODY, '')]),
  response: here(compare(getting(contract.schema, contract.components), getting(derived.schema, derived.components), options))
    .map(([kind, code, pointer]) => [kind, code, pointer.replace(ANSWER, '')])
})

describe('compareContracts: what it cannot decide is unverified, never a mismatch', () => {
  // Every construct the engine does not decide, one per row. Each is reported when it differs, at its
  // own pointer, and never as a mismatch.
  const constructs: Array<[string, Doc]> = [
    ['oneOf', { oneOf: [string, { type: 'number' }] }],
    ['anyOf', { anyOf: [string, { type: 'number' }] }],
    ['not', { not: { type: 'null' } }],
    ['if', { if: { properties: { a: { const: 1 } } }, then: { required: ['b'] }, else: { required: ['c'] } }],
    ['pattern', { pattern: '^[a-z]+$' }],
    ['patternProperties', { patternProperties: { '^x-': string } }],
    ['discriminator', { discriminator: { propertyName: 'kind' } }],
    ['multipleOf', { multipleOf: 5 }],
    ['uniqueItems', { uniqueItems: true }],
    ['minProperties', { minProperties: 1 }],
    ['contains', { contains: string }],
    ['propertyNames', { propertyNames: { pattern: '^[a-z]+$' } }],
    ['dependentRequired', { dependentRequired: { a: ['b'] } }],
    ['dependentSchemas', { dependentSchemas: { a: { required: ['b'] } } }],
    ['prefixItems', { prefixItems: [string] }],
    ['unevaluatedProperties', { unevaluatedProperties: false }],
    ['a keyword nobody knows', { whatever: 1 }]
  ]

  it.each(constructs)('%s that only the contract has', (keyword, extra) => {
    const pointer = `/${Object.keys(extra)[0]}`
    const result = bothWays({ schema: { type: 'object', ...extra } }, { schema: { type: 'object', properties: { a: string } } })

    expect(result.request).toContainEqual(['unverified', 'schema.keyword.unverified', pointer])
    expect(result.response).toContainEqual(['unverified', 'schema.keyword.unverified', pointer])
    expect([...result.request, ...result.response].some(([kind]) => kind === 'mismatch')).toBe(false)
  })

  it.each(constructs)('%s that the code has and the contract does not', (keyword, extra) => {
    const pointer = `/${Object.keys(extra)[0]}`
    const result = bothWays({ schema: { type: 'object', properties: { a: string } } }, { schema: { type: 'object', ...extra } })

    expect(result.request).toContainEqual(['unverified', 'schema.keyword.unverified', pointer])
  })

  it.each(constructs)('%s, equal on both sides, is nothing to report', (keyword, extra) => {
    const same = { type: 'object', ...extra }
    expect(bothWays({ schema: same }, { schema: structuredClone(same) })).toEqual({ request: [], response: [] })
  })

  it('reports the tuple form of items, an array, as undecided', () => {
    const result = bothWays({ schema: { type: 'array', items: [string] } }, { schema: { type: 'array', items: [{ type: 'number' }] } })
    expect(result.request).toEqual([['unverified', 'schema.keyword.unverified', '/items']])
  })

  it('reports if/then/else as the one construct it is, at the first keyword present', () => {
    const result = bothWays(
      { schema: { type: 'object', if: { required: ['a'] }, then: { required: ['b'] } } },
      { schema: { type: 'object', if: { required: ['a'] } } }
    )
    expect(result.request).toEqual([['unverified', 'schema.keyword.unverified', '/then']])
  })

  it('carries what each side said, so the reader can see why it was left undecided', () => {
    const result = compare(
      posting({ type: 'string', pattern: '^a' }),
      posting({ type: 'string', pattern: '^b' })
    )

    expect(result.findings).toMatchObject([{
      kind: 'unverified',
      code: 'schema.keyword.unverified',
      operation: 'POST /x',
      pointer: `${BODY}/pattern`,
      expected: '^a',
      observed: '^b'
    }])
  })

  describe('composites that are only another way of writing a plain schema', () => {
    it('reads a oneOf as equal whatever the order of its members, and whether they are inline or referenced', () => {
      const components = { schemas: { Cat: object({ kind: { enum: ['cat'] } }), Dog: object({ kind: { enum: ['dog'] } }) } }
      const referenced = { oneOf: [{ $ref: '#/components/schemas/Cat' }, { $ref: '#/components/schemas/Dog' }] }
      const inline = { oneOf: [object({ kind: { enum: ['dog'] } }), object({ kind: { enum: ['cat'] } })] }

      expect(here(compare(getting(referenced, components), getting(inline)))).toEqual([])
      expect(here(compare(getting(inline), getting(referenced, components)))).toEqual([])
    })

    it('reads a oneOf of different members as undecided, not as a mismatch', () => {
      const result = compare(
        getting({ oneOf: [string, { type: 'number' }] }),
        getting({ oneOf: [string, { type: 'boolean' }] })
      )
      expect(here(result)).toEqual([['unverified', 'schema.keyword.unverified', `${ANSWER}/oneOf`]])
    })

    it('reads a nullable schema written as anyOf with null', () => {
      const withAnyOf = { anyOf: [string, { type: 'null' }] }
      const nullable = { type: 'string', nullable: true }

      expect(here(compare(getting(withAnyOf), getting(nullable)))).toEqual([])
      expect(here(compare(getting(nullable), getting(withAnyOf)))).toEqual([])
      expect(here(compare(getting({ anyOf: [{ type: 'null' }, string] }), getting(nullable)))).toEqual([])
    })

    it('reads a nullable schema written as oneOf with null', () => {
      expect(here(compare(getting({ oneOf: [string, { type: 'null' }] }), getting({ type: ['string', 'null'] })))).toEqual([])
    })

    it('does not fold a oneOf whose other branch already accepts null, where null would match both', () => {
      const result = compare(
        getting({ oneOf: [{ type: 'string', nullable: true }, { type: 'null' }] }),
        getting({ type: 'string', nullable: true })
      )
      expect(here(result)).toEqual([['unverified', 'schema.keyword.unverified', `${ANSWER}/oneOf`]])
    })

    it('does not fold an anyOf with null when the other branch states no type', () => {
      const result = compare(
        getting({ anyOf: [{ enum: ['a'] }, { type: 'null' }] }),
        getting({ type: 'string' })
      )
      expect(here(result).map(([, code]) => code)).toContain('schema.keyword.unverified')
    })

    it('does not fold an anyOf of two schemas that are not null', () => {
      const result = compare(getting({ anyOf: [string, { type: 'number' }] }), getting(string))
      expect(here(result)).toEqual([['unverified', 'schema.keyword.unverified', `${ANSWER}/anyOf`]])
    })

    it('does not fold a composite that has company, and judges nothing next to a composite it cannot read', () => {
      const result = compare(
        getting({ type: 'string', anyOf: [string, { type: 'null' }] }),
        getting({ type: 'string', nullable: true })
      )
      expect(here(result)).toEqual([['unverified', 'schema.keyword.unverified', `${ANSWER}/anyOf`]])
    })

    it('does not fold an anyOf with a branch that leads nowhere', () => {
      const result = compare(
        getting({ anyOf: [{ $ref: '#/components/schemas/Nope' }, { type: 'null' }] }),
        getting(string)
      )
      expect(here(result)).toEqual([['unverified', 'schema.keyword.unverified', `${ANSWER}/anyOf`]])
    })

    it('flattens an allOf of one reference, which is how 3.0 attaches a description to a $ref', () => {
      const components = { schemas: { Task: object({ id: { type: 'integer' } }, { required: ['id'] }) } }

      expect(here(compare(
        getting({ description: 'the task', allOf: [{ $ref: '#/components/schemas/Task' }] }, components),
        getting(object({ id: { type: 'integer' } }, { required: ['id'] }))
      ))).toEqual([])
    })

    it('flattens an allOf whose members say different things about different keys', () => {
      const split = {
        allOf: [
          { type: 'object', properties: { a: string }, required: ['a'] },
          { type: 'object', properties: { b: { type: 'integer' } } }
        ]
      }
      const whole = object({ a: string, b: { type: 'integer' } }, { required: ['a'] })

      expect(here(compare(getting(split), getting(whole)))).toEqual([])
      expect(here(compare(getting(whole), getting(split)))).toEqual([])
    })

    it('flattens an allOf next to keywords of its own, and carries a nullable', () => {
      const split = { type: 'object', nullable: true, properties: { a: string }, allOf: [{ properties: { b: string } }] }
      const whole = { type: ['object', 'null'], properties: { a: string, b: string } }

      expect(here(compare(getting(split), getting(whole)))).toEqual([])
    })

    it('merges members that repeat a keyword with the same value', () => {
      const split = { allOf: [{ type: 'object', properties: { a: string } }, { type: 'object', properties: { b: string } }] }

      expect(here(compare(getting(split), getting(object({ a: string, b: string }))))).toEqual([])
    })

    it('merges members that each carry an undecided keyword of their own', () => {
      const split = { allOf: [{ type: 'string', pattern: '^a' }, { minLength: 1 }] }
      const whole = { type: 'string', pattern: '^a', minLength: 1 }

      expect(here(compare(getting(split), getting(whole)))).toEqual([])
    })

    it('merges members that repeat an undecided keyword with the same value', () => {
      const split = { allOf: [{ type: 'string', pattern: '^a' }, { minLength: 1, pattern: '^a' }] }

      expect(here(compare(getting(split), getting({ type: 'string', pattern: '^a', minLength: 1 })))).toEqual([])
    })

    it('leaves an allOf whose members state a keyword differently as undecided', () => {
      const result = compare(
        getting({ allOf: [{ type: 'string', pattern: '^a' }, { minLength: 1, pattern: '^b' }] }),
        getting({ type: 'string', minLength: 1 })
      )
      expect(here(result)).toEqual([['unverified', 'schema.keyword.unverified', `${ANSWER}/allOf`]])
    })

    it('leaves an allOf whose members contradict each other as undecided', () => {
      const result = compare(
        getting({ allOf: [{ type: 'string' }, { type: 'number' }] }),
        getting({ type: 'string' })
      )
      expect(here(result)).toEqual([['unverified', 'schema.keyword.unverified', `${ANSWER}/allOf`]])
    })

    it('leaves an allOf that states the same property twice as undecided', () => {
      const result = compare(
        getting({ allOf: [object({ a: string }), object({ a: { type: 'number' } })] }),
        getting(object({ a: string }))
      )
      expect(here(result)).toEqual([['unverified', 'schema.keyword.unverified', `${ANSWER}/allOf`]])
    })

    it('leaves an allOf of closed objects as undecided, since merging them would change what it means', () => {
      const result = compare(
        getting({ allOf: [object({ a: string }, { additionalProperties: false }), object({ b: string })] }),
        getting(object({ a: string, b: string }))
      )
      expect(here(result)).toEqual([['unverified', 'schema.keyword.unverified', `${ANSWER}/allOf`]])
    })

    it('leaves an allOf nested in an allOf as undecided, which is what "deep" means', () => {
      const result = compare(
        getting({ allOf: [{ allOf: [string] }] }),
        getting(string)
      )
      expect(here(result)).toEqual([['unverified', 'schema.keyword.unverified', `${ANSWER}/allOf`]])
    })

    it('leaves an allOf with a member that leads nowhere as undecided', () => {
      const result = compare(
        getting({ allOf: [{ $ref: '#/components/schemas/Nope' }] }),
        getting(string)
      )
      expect(here(result)).toEqual([['unverified', 'schema.keyword.unverified', `${ANSWER}/allOf`]])
    })

    it('passes an allOf of schemas that say nothing', () => {
      expect(here(compare(getting({ allOf: [{}, { description: 'text' }] }), getting({})))).toEqual([])
    })

    it('reads a oneOf of objects the same whether their extra properties and items are inline or referenced', () => {
      const typed = object({ tags: { type: 'array', items: string } }, { additionalProperties: string })
      const components = { schemas: { Typed: typed } }

      expect(here(compare(
        getting({ oneOf: [{ $ref: '#/components/schemas/Typed' }, string] }, components),
        getting({ oneOf: [string, typed] })
      ))).toEqual([])
    })

    it('passes an allOf that is empty, since it says nothing', () => {
      expect(here(compare(getting({ type: 'string', allOf: [] }), getting(string)))).toEqual([])
    })
  })

  describe('references', () => {
    it('reads a schema that is not an object as one that says nothing', () => {
      expect(here(compare(getting('junk'), getting({})))).toEqual([])
      expect(here(compare(getting(true), getting(false)))).toEqual([['unverified', 'schema.unconstrained', ANSWER]])
    })

    it('follows a reference to a reference', () => {
      const components = { schemas: { A: { $ref: '#/components/schemas/B' }, B: string } }
      expect(here(compare(getting({ $ref: '#/components/schemas/A' }, components), getting(string)))).toEqual([])
    })

    it('reports a reference to nothing as unverified, on the side it is on', () => {
      const missing = { $ref: '#/components/schemas/Nope' }

      expect(compare(getting(missing), getting(string)).findings).toMatchObject([
        { kind: 'unverified', code: 'ref.unresolved', pointer: ANSWER, expected: '#/components/schemas/Nope' }
      ])
      expect(compare(getting(string), getting(missing)).findings).toMatchObject([
        { kind: 'unverified', code: 'ref.unresolved', pointer: ANSWER, observed: '#/components/schemas/Nope' }
      ])
      expect(compare(getting(missing), getting(missing)).findings).toHaveLength(2)
    })

    it('reports an external reference as unverified, never following it', () => {
      const result = compare(getting({ $ref: 'https://example.com/schemas/task.json' }), getting(string))
      expect(here(result)).toEqual([['unverified', 'ref.unresolved', ANSWER]])
    })

    it('reports a pointer with a broken percent escape as unverified', () => {
      expect(here(compare(getting({ $ref: '#/%E0%A4%A' }), getting(string)))).toEqual([['unverified', 'ref.unresolved', ANSWER]])
    })

    it('reports a reference that is not a pointer into the document as unverified', () => {
      expect(here(compare(getting({ $ref: '#nowhere' }), getting(string)))).toEqual([['unverified', 'ref.unresolved', ANSWER]])
    })

    it('reports a reference to something that is not a schema as unverified', () => {
      const components = { schemas: { Name: 'text' } }
      expect(here(compare(getting({ $ref: '#/components/schemas/Name' }, components), getting(string)))).toEqual([['unverified', 'ref.unresolved', ANSWER]])
    })

    it('reads a reference to the whole document as the document, which is not a schema, so nothing is judged', () => {
      const kinds = compare(getting({ $ref: '#' }), getting(string)).findings.map((finding) => finding.kind)

      expect(kinds.length).toBeGreaterThan(0)
      expect(new Set(kinds)).toEqual(new Set(['unverified']))
    })

    it('follows a pointer through arrays and escaped names', () => {
      const components = { schemas: { 'a/b': { oneOf: [string] }, 'c~d': string } }
      const refs = (name: string): Doc => ({ $ref: `#/components/schemas/${name}` })

      expect(here(compare(getting(refs('c~0d'), components), getting(string)))).toEqual([])
      expect(here(compare(getting(refs('a~1b'), components), getting({ oneOf: [string] })))).toEqual([])
      expect(here(compare(getting({ $ref: '#/paths/~1x/get/responses/200/content/application~1json/schema' }, undefined), getting(string)))).toHaveLength(1)
    })

    it('does not resolve a name that only exists on the prototype', () => {
      expect(here(compare(getting({ $ref: '#/components/schemas/constructor' }, { schemas: {} }), getting(string)))).toEqual([['unverified', 'ref.unresolved', ANSWER]])
    })

    it('reports a loop of references as a cycle, and does not hang', () => {
      const components = { schemas: { A: { $ref: '#/components/schemas/B' }, B: { $ref: '#/components/schemas/A' } } }

      expect(compare(getting({ $ref: '#/components/schemas/A' }, components), getting(string)).findings).toMatchObject([
        { kind: 'unverified', code: 'ref.cycle', pointer: ANSWER }
      ])
    })

    it('reports a reference to itself as a cycle', () => {
      const components = { schemas: { A: { $ref: '#/components/schemas/A' } } }

      expect(here(compare(getting(string), getting({ $ref: '#/components/schemas/A' }, components)))).toEqual([['unverified', 'ref.cycle', ANSWER]])
    })

    it('honours a nullable written next to a reference, as 3.0 tools do', () => {
      const components = { schemas: { Name: string } }

      expect(here(compare(
        getting({ $ref: '#/components/schemas/Name', nullable: true }, components),
        getting({ type: 'string', nullable: true })
      ))).toEqual([])
    })

    it('ignores text written next to a reference', () => {
      const components = { schemas: { Name: string } }

      expect(here(compare(getting({ $ref: '#/components/schemas/Name', description: 'a name' }, components), getting(string)))).toEqual([])
    })

    it('reports a constraint written next to a reference, which 3.0 ignores and 3.1 honours', () => {
      const components = { schemas: { Name: string } }

      expect(compare(getting({ $ref: '#/components/schemas/Name', minLength: 1 }, components), getting(string)).findings).toMatchObject([
        { kind: 'unverified', code: 'ref.siblings', pointer: ANSWER, expected: ['minLength'] }
      ])
      expect(compare(getting(string), getting({ $ref: '#/components/schemas/Name', minLength: 1 }, components)).findings).toMatchObject([
        { kind: 'unverified', code: 'ref.siblings', pointer: ANSWER, observed: ['minLength'] }
      ])
    })
  })

  describe('recursive types', () => {
    const tree = (name: string, extra: Doc = {}): Doc => ({
      schemas: {
        [name]: object({ name: string, children: { type: 'array', items: { $ref: `#/components/schemas/${name}` } }, ...extra })
      }
    })
    const ref = (name: string): Doc => ({ $ref: `#/components/schemas/${name}` })

    it('compares a recursive type to itself and ends', () => {
      expect(here(compare(getting(ref('Node'), tree('Node')), getting(ref('Node'), tree('Node'))))).toEqual([])
    })

    it('compares a recursive type however each side names it', () => {
      expect(here(compare(getting(ref('Node'), tree('Node')), getting(ref('Category'), tree('Category'))))).toEqual([])
    })

    it('reports a difference inside a recursive type once, where it first appears', () => {
      const result = compare(
        getting(ref('Node'), tree('Node', { weight: { type: 'integer' } })),
        getting(ref('Node'), tree('Node', { weight: string }))
      )
      expect(here(result)).toEqual([['mismatch', 'schema.type.mismatch', `${ANSWER}/properties/weight/type`]])
    })

    it('ends when only one side is recursive and the other is finite', () => {
      const finite = object({ name: string, children: { type: 'array', items: object({ name: string }) } })
      const result = compare(getting(ref('Node'), tree('Node')), getting(finite))

      expect(here(result)).toEqual([['missing', 'schema.property.missing', `${ANSWER}/properties/children/items/properties/children`]])
    })

    it('ends through an allOf that points back at its own type', () => {
      const components = { schemas: { Node: object({ next: { allOf: [{ $ref: '#/components/schemas/Node' }] } }) } }

      expect(here(compare(getting(ref('Node'), components), getting(ref('Node'), components)))).toEqual([])
    })

    it('ends a type that comes back to itself through the members of an allOf', () => {
      const components = {
        schemas: {
          Node: object({ next: { allOf: [{ $ref: '#/components/schemas/Node' }, { $ref: '#/components/schemas/Extra' }] } }),
          Extra: object({ other: string })
        }
      }
      expect(here(compare(getting(ref('Node'), components), getting(ref('Node'), components)))).toEqual([])
      // The same type inside a keyword that is compared as a whole, which reads it in full.
      expect(here(compare(
        getting({ not: ref('Node') }, components),
        getting({ not: ref('Node') }, components)
      ))).toEqual([])
      expect(here(compare(
        getting({ not: ref('Node') }, components),
        getting({ not: ref('Extra') }, components)
      ))).toEqual([['unverified', 'schema.keyword.unverified', `${ANSWER}/not`]])
    })

    it('ends a recursive type that is also nullable', () => {
      const components = { schemas: { Node: object({ next: { anyOf: [{ $ref: '#/components/schemas/Node' }, { type: 'null' }] } }) } }

      expect(here(compare(getting(ref('Node'), components), getting(ref('Node'), components)))).toEqual([])
    })

    it('compares a recursive oneOf to itself, and ends', () => {
      const components = { schemas: { Expr: { oneOf: [string, { type: 'array', items: { $ref: '#/components/schemas/Expr' } }] } } }

      expect(here(compare(getting(ref('Expr'), components), getting(ref('Expr'), components)))).toEqual([])
      expect(here(compare(getting(ref('Expr'), components), getting({ oneOf: [string, { type: 'array' }] })))).toHaveLength(1)
    })

    it('tells a recursive undecided keyword from a different one, whatever the names', () => {
      const looping = (name: string, base: Doc): Doc => ({
        schemas: { [name]: { type: 'object', not: { properties: { next: { $ref: `#/components/schemas/${name}` }, ...base } } } }
      })

      expect(here(compare(getting(ref('A'), looping('A', {})), getting(ref('B'), looping('B', {}))))).toEqual([])
      expect(here(compare(getting(ref('A'), looping('A', {})), getting(ref('B'), looping('B', { x: string }))))).toEqual([
        ['unverified', 'schema.keyword.unverified', `${ANSWER}/not`]
      ])
    })

    it('gives up on a schema nested deeper than it is willing to follow, and says so once', () => {
      const nested = (levels: number, leaf: Doc): Doc => {
        let schema = leaf
        for (let level = 0; level < levels; level++) { schema = object({ inner: schema }) }
        return schema
      }

      const result = compare(getting(nested(80, string)), getting(nested(80, { type: 'number' })))
      expect(here(result)).toEqual([['unverified', 'schema.depth.unverified', expect.stringContaining('/properties/inner')]])
    })
  })

  describe('the keys to ignore', () => {
    it('leaves out text, examples and annotations by default', () => {
      const dressed = {
        type: 'object',
        title: 'T',
        description: 'D',
        example: { a: 1 },
        examples: [{ a: 1 }],
        default: {},
        deprecated: true,
        readOnly: true,
        xml: { name: 'x' },
        'x-internal': true,
        externalDocs: { url: 'https://example.com' },
        properties: { a: { type: 'string', description: 'a', example: 'z', 'x-order': 1 } }
      }
      const plain = { type: 'object', properties: { a: { type: 'string' } } }

      expect(here(compare(getting(dressed), getting(plain)))).toEqual([])
      expect(here(compare(getting(plain), getting(dressed)))).toEqual([])
    })

    it('stops leaving out a key that is not in the list it is given', () => {
      const result = compare(
        getting({ type: 'string', default: 'a' }),
        getting({ type: 'string', default: 'b' }),
        { ignoreKeys: [] }
      )
      expect(here(result)).toEqual([['unverified', 'schema.keyword.unverified', `${ANSWER}/default`]])
    })

    it('can turn off a check the engine decides, by naming its keyword', () => {
      const contract = getting({ type: 'string', format: 'email', pattern: '^a' })
      const derived = getting({ type: 'string', format: 'uuid', pattern: '^b' })

      expect(here(compare(contract, derived)).map(([, code]) => code).sort()).toEqual(['schema.format.mismatch', 'schema.keyword.unverified'])
      expect(here(compare(contract, derived, { ignoreKeys: ['format', 'pattern'] }))).toEqual([])
    })

    it('never leaves out a property because its name is a keyword that is ignored', () => {
      const result = compare(
        getting(object({ description: string, tags: string })),
        getting(object({ description: string }))
      )
      expect(here(result)).toEqual([['missing', 'schema.property.missing', `${ANSWER}/properties/tags`]])
    })
  })
})

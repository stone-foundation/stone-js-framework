import { ANSWER, BODY, compare, Doc, getting, here, posting, query, taking } from './helpers'

/**
 * What a finding carries, not only where it points: the contract's side (`expected`) and the code's
 * side (`observed`) of every difference the schema engine decides. A caller reads them to say what
 * changed, so which one is on which side, and what each is written as, is part of the result.
 */

const string: Doc = { type: 'string' }
const object = (properties: Doc, extra: Doc = {}): Doc => ({ type: 'object', properties, ...extra })

/** A finding, with its pointer relative to the schema. `expected` and `observed` are omitted when absent. */
interface Payload {
  readonly kind: string
  readonly code: string
  readonly pointer: string
  readonly expected?: unknown
  readonly observed?: unknown
}

interface Case {
  readonly name: string
  readonly contract: Doc
  readonly derived: Doc
  readonly request?: readonly Payload[]
  readonly response?: readonly Payload[]
}

const cases: Case[] = [
  {
    name: 'an enum the code narrows lists the values of both, in order',
    contract: { type: 'string', enum: ['b', 'a'] },
    derived: { type: 'string', enum: ['a'] },
    request: [{ kind: 'mismatch', code: 'schema.enum.mismatch', pointer: '/enum', expected: ['a', 'b'], observed: ['a'] }]
  },
  {
    name: 'an enum only the contract has leaves the observed side out',
    contract: { type: 'string', enum: ['a'] },
    derived: string,
    response: [{ kind: 'mismatch', code: 'schema.enum.mismatch', pointer: '/enum', expected: ['a'] }]
  },
  {
    name: 'a format only the code has leaves the expected side out',
    contract: string,
    derived: { type: 'string', format: 'date' },
    request: [{ kind: 'mismatch', code: 'schema.format.mismatch', pointer: '/format', observed: 'date' }]
  },
  {
    name: 'a format only the contract has leaves the observed side out',
    contract: { type: 'string', format: 'date' },
    derived: string,
    response: [{ kind: 'mismatch', code: 'schema.format.mismatch', pointer: '/format', expected: 'date' }]
  },
  {
    name: 'a different format gives both',
    contract: { type: 'string', format: 'date' },
    derived: { type: 'string', format: 'uuid' },
    request: [{ kind: 'mismatch', code: 'schema.format.mismatch', pointer: '/format', expected: 'date', observed: 'uuid' }],
    response: [{ kind: 'mismatch', code: 'schema.format.mismatch', pointer: '/format', expected: 'date', observed: 'uuid' }]
  },
  {
    name: 'a lower bound only the code has is given as a value and whether it is exclusive',
    contract: { type: 'integer' },
    derived: { type: 'integer', minimum: 1 },
    request: [{ kind: 'mismatch', code: 'schema.minimum.mismatch', pointer: '/minimum', observed: { value: 1, exclusive: false } }]
  },
  {
    name: 'a lower bound the contract has and the code loosens gives both',
    contract: { type: 'integer', minimum: 5 },
    derived: { type: 'integer', minimum: 1, exclusiveMinimum: true },
    response: [{
      kind: 'mismatch',
      code: 'schema.minimum.mismatch',
      pointer: '/minimum',
      expected: { value: 5, exclusive: false },
      observed: { value: 1, exclusive: true }
    }]
  },
  {
    name: 'an upper bound written the 3.1 way is exclusive',
    contract: { type: 'number', exclusiveMaximum: 9 },
    derived: { type: 'number' },
    response: [{ kind: 'mismatch', code: 'schema.maximum.mismatch', pointer: '/maximum', expected: { value: 9, exclusive: true } }]
  },
  {
    name: 'an upper bound only the code has',
    contract: { type: 'number' },
    derived: { type: 'number', maximum: 9 },
    request: [{ kind: 'mismatch', code: 'schema.maximum.mismatch', pointer: '/maximum', observed: { value: 9, exclusive: false } }]
  },
  {
    name: 'a string length the code bounds more tightly than the contract promised',
    contract: { type: 'string', minLength: 1, maxLength: 10 },
    derived: { type: 'string', minLength: 3, maxLength: 5 },
    request: [
      { kind: 'mismatch', code: 'schema.maxLength.mismatch', pointer: '/maxLength', expected: 10, observed: 5 },
      { kind: 'mismatch', code: 'schema.minLength.mismatch', pointer: '/minLength', expected: 1, observed: 3 }
    ]
  },
  {
    name: 'a list size the contract bounds and the code does not',
    contract: { type: 'array', items: string, minItems: 1, maxItems: 4 },
    derived: { type: 'array', items: string },
    response: [
      { kind: 'mismatch', code: 'schema.maxItems.mismatch', pointer: '/maxItems', expected: 4 },
      { kind: 'mismatch', code: 'schema.minItems.mismatch', pointer: '/minItems', expected: 1 }
    ]
  },
  {
    name: 'additional properties the code closes and the contract types',
    contract: object({}, { additionalProperties: string }),
    derived: object({}, { additionalProperties: false }),
    request: [{ kind: 'mismatch', code: 'schema.additionalProperties.mismatch', pointer: '/additionalProperties', expected: string, observed: false }]
  },
  {
    name: 'additional properties the code leaves open and the contract types',
    contract: object({}, { additionalProperties: string }),
    derived: object({}),
    response: [{ kind: 'unverified', code: 'schema.additionalProperties.unverified', pointer: '/additionalProperties', expected: string }]
  },
  {
    name: 'a property the code requires and the contract does not, with the requirement on each side',
    contract: object({ a: string }),
    derived: object({ a: string }, { required: ['a'] }),
    request: [{ kind: 'mismatch', code: 'schema.required.mismatch', pointer: '/required/a', expected: false, observed: true }]
  },
  {
    name: 'a property the contract requires and the code does not',
    contract: object({ a: string }, { required: ['a'] }),
    derived: object({ a: string }),
    response: [{ kind: 'mismatch', code: 'schema.required.mismatch', pointer: '/required/a', expected: true, observed: false }]
  },
  {
    name: 'a property only the contract names gives its schema, or an empty one when it only requires it',
    contract: { type: 'object', properties: { a: { type: 'number' } }, required: ['a', 'b'] },
    derived: object({}),
    request: [
      { kind: 'missing', code: 'schema.property.missing', pointer: '/properties/a', expected: { type: 'number' } },
      { kind: 'missing', code: 'schema.property.missing', pointer: '/properties/b', expected: {} }
    ],
    response: [
      { kind: 'missing', code: 'schema.property.missing', pointer: '/properties/a', expected: { type: 'number' } },
      { kind: 'missing', code: 'schema.property.missing', pointer: '/properties/b', expected: {} }
    ]
  },
  {
    name: 'a property only the code names gives its schema, or an empty one when it only requires it',
    contract: object({}),
    derived: { type: 'object', properties: { a: { type: 'number' } }, required: ['a', 'b'] },
    request: [
      { kind: 'extra', code: 'schema.property.extra', pointer: '/properties/a', observed: { type: 'number' } },
      { kind: 'extra', code: 'schema.property.extra', pointer: '/properties/b', observed: {} }
    ],
    response: [
      { kind: 'extra', code: 'schema.property.extra', pointer: '/properties/a', observed: { type: 'number' } },
      { kind: 'extra', code: 'schema.property.extra', pointer: '/properties/b', observed: {} }
    ]
  },
  {
    name: 'a property only the code names, in an object the contract closes, is forbidden in a response only',
    contract: object({}, { additionalProperties: false }),
    derived: object({ a: string }),
    request: [{ kind: 'extra', code: 'schema.property.extra', pointer: '/properties/a', observed: string }],
    response: [
      { kind: 'unverified', code: 'schema.additionalProperties.unverified', pointer: '/additionalProperties', expected: false },
      { kind: 'mismatch', code: 'schema.property.forbidden', pointer: '/properties/a', observed: string }
    ]
  },
  {
    name: 'a property only the code requires, in an object the contract closes, is forbidden with an empty schema',
    contract: object({}, { additionalProperties: false }),
    derived: { type: 'object', required: ['a'] },
    response: [
      { kind: 'unverified', code: 'schema.additionalProperties.unverified', pointer: '/additionalProperties', expected: false },
      { kind: 'mismatch', code: 'schema.property.forbidden', pointer: '/properties/a', observed: {} }
    ]
  },
  {
    name: 'a type only one side states gives the types of the side that states it',
    contract: { enum: ['a'] },
    derived: { type: ['string', 'null'], enum: ['a'] },
    request: [{ kind: 'unverified', code: 'schema.type.unverified', pointer: '/type', observed: ['null', 'string'] }],
    response: [{ kind: 'unverified', code: 'schema.type.unverified', pointer: '/type', observed: ['null', 'string'] }]
  },
  {
    name: 'a type that does not fit gives the sorted types of both',
    contract: { type: ['string', 'null'] },
    derived: { type: 'number' },
    request: [{ kind: 'mismatch', code: 'schema.type.mismatch', pointer: '/type', expected: ['null', 'string'], observed: ['number'] }],
    response: [{ kind: 'mismatch', code: 'schema.type.mismatch', pointer: '/type', expected: ['null', 'string'], observed: ['number'] }]
  },
  {
    name: 'a keyword the engine does not decide gives what each side wrote',
    contract: { type: 'string', pattern: '^a' },
    derived: { type: 'string', pattern: '^b' },
    request: [{ kind: 'unverified', code: 'schema.keyword.unverified', pointer: '/pattern', expected: '^a', observed: '^b' }],
    response: [{ kind: 'unverified', code: 'schema.keyword.unverified', pointer: '/pattern', expected: '^a', observed: '^b' }]
  },
  {
    name: 'a keyword only the code writes leaves the expected side out',
    contract: string,
    derived: { type: 'string', multipleOf: 2 },
    request: [{ kind: 'unverified', code: 'schema.keyword.unverified', pointer: '/multipleOf', observed: 2 }],
    response: [{ kind: 'unverified', code: 'schema.keyword.unverified', pointer: '/multipleOf', observed: 2 }]
  },
  {
    name: 'a schema one side leaves empty gives the other as it was written',
    contract: object({ a: string }),
    derived: {},
    request: [{ kind: 'unverified', code: 'schema.unconstrained', pointer: '', expected: object({ a: string }), observed: {} }],
    response: [{ kind: 'unverified', code: 'schema.unconstrained', pointer: '', expected: object({ a: string }), observed: {} }]
  }
]

/** The findings of a comparison as the table writes them, with the schema's own pointer cut off. */
const payloads = (result: ReturnType<typeof compare>, base: string): Payload[] => {
  return result.findings.map(({ kind, code, pointer, expected, observed }) => ({
    kind,
    code,
    pointer: pointer.replace(base, ''),
    ...(expected === undefined ? {} : { expected }),
    ...(observed === undefined ? {} : { observed })
  }))
}

describe('compareContracts: what a schema finding carries', () => {
  describe.each([
    ['request', posting, BODY],
    ['response', getting, ANSWER]
  ] as const)('the %s direction', (direction, build, base) => {
    it.each(cases.filter((entry) => entry[direction] !== undefined))('$name', ({ contract, derived, ...wanted }) => {
      expect(payloads(compare(build(contract), build(derived)), base)).toEqual(wanted[direction])
    })
  })
})

describe('compareContracts: merging an allOf', () => {
  it('does not merge members that name the same property, even when they say the same about it', () => {
    const result = compare(
      getting({ allOf: [object({ a: string }), object({ a: string })] }),
      getting(object({ a: string }))
    )

    expect(here(result)).toEqual([['unverified', 'schema.keyword.unverified', `${ANSWER}/allOf`]])
  })

  it('merges members that state the same fact the same way', () => {
    const result = compare(
      getting({ allOf: [{ type: 'string', minLength: 1 }, { type: 'string', maxLength: 5 }] }),
      getting({ type: 'string', minLength: 1, maxLength: 5 })
    )

    expect(here(result)).toEqual([])
  })

  it('compares what the merge makes, so a difference left in a member is found', () => {
    const result = compare(
      getting({ allOf: [object({ a: string }), object({ b: string })] }),
      getting(object({ a: string, b: { type: 'number' } }))
    )

    expect(here(result)).toEqual([['mismatch', 'schema.type.mismatch', `${ANSWER}/properties/b/type`]])
  })
})

describe('compareContracts: a parameter that travels as text', () => {
  it('is judged by its type alone when the two sides type it differently', () => {
    const result = compare(
      taking([query('page', { type: 'integer' })]),
      taking([query('page', { type: 'string', minLength: 3, enum: ['100', '200'] })])
    )

    expect(here(result)).toEqual([])
  })

  it('has everything else compared when the two sides type it the same', () => {
    const result = compare(
      taking([query('page', { type: 'integer' })]),
      taking([query('page', { type: 'integer', minimum: 3 })])
    )

    expect(here(result)).toEqual([['mismatch', 'schema.minimum.mismatch', '/parameters/query:page/schema/minimum']])
  })

  it('is refused when its type does not fit, whatever else it says', () => {
    const result = compare(
      taking([query('page', { type: 'array', items: string })]),
      taking([query('page', { type: 'string', minLength: 3 })])
    )

    expect(here(result)).toEqual([['mismatch', 'schema.type.mismatch', '/parameters/query:page/schema/type']])
  })
})

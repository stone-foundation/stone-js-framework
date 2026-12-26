import { ANSWER, BODY, compare, Doc, Expected, getting, here, posting } from './helpers'

/**
 * One schema compared in both directions. `request` is the contract's schema fitting inside the
 * code's (the code accepts everything promised); `response` is the code's schema fitting inside the
 * contract's (the code produces nothing unannounced). Findings are given relative to the schema.
 */
interface Case {
  readonly name: string
  readonly contract: unknown
  readonly derived: unknown
  readonly request?: Expected
  readonly response?: Expected
}

const object = (properties: Doc, extra: Doc = {}): Doc => ({ type: 'object', properties, ...extra })
const string: Doc = { type: 'string' }

const cases: Case[] = [
  // types
  { name: 'the same type', contract: string, derived: string },
  {
    name: 'a different type',
    contract: string,
    derived: { type: 'number' },
    request: [['mismatch', 'schema.type.mismatch', '/type']],
    response: [['mismatch', 'schema.type.mismatch', '/type']]
  },
  {
    name: 'an integer where the other side says number',
    contract: { type: 'integer' },
    derived: { type: 'number' },
    response: [['mismatch', 'schema.type.mismatch', '/type']]
  },
  {
    name: 'a nullable value where the other side is not',
    contract: { type: 'string', nullable: true },
    derived: string,
    request: [['mismatch', 'schema.type.mismatch', '/type']]
  },
  {
    name: 'a type only one side states',
    contract: { enum: ['a'] },
    derived: { type: 'string', enum: ['a'] },
    request: [['unverified', 'schema.type.unverified', '/type']],
    response: [['unverified', 'schema.type.unverified', '/type']]
  },
  {
    name: 'a type mismatch stops the comparison of what depends on the type',
    contract: object({ a: string }),
    derived: { type: 'array', items: string },
    request: [['mismatch', 'schema.type.mismatch', '/type']],
    response: [['mismatch', 'schema.type.mismatch', '/type']]
  },

  // enum
  { name: 'the same enum in another order', contract: { type: 'string', enum: ['a', 'b'] }, derived: { type: 'string', enum: ['b', 'a'] } },
  {
    name: 'an enum the code narrows',
    contract: { type: 'string', enum: ['a', 'b'] },
    derived: { type: 'string', enum: ['a'] },
    request: [['mismatch', 'schema.enum.mismatch', '/enum']]
  },
  {
    name: 'an enum the contract narrows',
    contract: { type: 'string', enum: ['a'] },
    derived: { type: 'string', enum: ['a', 'b'] },
    response: [['mismatch', 'schema.enum.mismatch', '/enum']]
  },
  {
    name: 'an enum only the code has',
    contract: string,
    derived: { type: 'string', enum: ['a'] },
    request: [['mismatch', 'schema.enum.mismatch', '/enum']]
  },
  {
    name: 'an enum only the contract has',
    contract: { type: 'string', enum: ['a'] },
    derived: string,
    response: [['mismatch', 'schema.enum.mismatch', '/enum']]
  },
  { name: 'a const and a one-value enum', contract: { type: 'string', const: 'a' }, derived: { type: 'string', enum: ['a'] } },

  // format
  {
    name: 'a different format',
    contract: { type: 'string', format: 'email' },
    derived: { type: 'string', format: 'uuid' },
    request: [['mismatch', 'schema.format.mismatch', '/format']],
    response: [['mismatch', 'schema.format.mismatch', '/format']]
  },
  {
    name: 'a format only the code states',
    contract: string,
    derived: { type: 'string', format: 'uuid' },
    request: [['mismatch', 'schema.format.mismatch', '/format']]
  },
  {
    name: 'a format only the contract states',
    contract: { type: 'string', format: 'uuid' },
    derived: string,
    response: [['mismatch', 'schema.format.mismatch', '/format']]
  },
  { name: 'a numeric width, which code cannot express', contract: { type: 'integer', format: 'int64' }, derived: { type: 'integer' } },

  // numeric bounds
  {
    name: 'a maximum the code lowers',
    contract: { type: 'integer', maximum: 100 },
    derived: { type: 'integer', maximum: 50 },
    request: [['mismatch', 'schema.maximum.mismatch', '/maximum']]
  },
  {
    name: 'a maximum the contract lowers',
    contract: { type: 'integer', maximum: 50 },
    derived: { type: 'integer', maximum: 100 },
    response: [['mismatch', 'schema.maximum.mismatch', '/maximum']]
  },
  {
    name: 'a minimum only the code states',
    contract: { type: 'integer' },
    derived: { type: 'integer', minimum: 1 },
    request: [['mismatch', 'schema.minimum.mismatch', '/minimum']]
  },
  {
    name: 'a minimum only the contract states',
    contract: { type: 'integer', minimum: 1 },
    derived: { type: 'integer' },
    response: [['mismatch', 'schema.minimum.mismatch', '/minimum']]
  },
  {
    name: 'an exclusive minimum written for 3.0 and for 3.1',
    contract: { type: 'integer', minimum: 5, exclusiveMinimum: true },
    derived: { type: 'integer', exclusiveMinimum: 5 }
  },
  {
    name: 'an exclusive maximum written for 3.0 and for 3.1',
    contract: { type: 'number', maximum: 5, exclusiveMaximum: true },
    derived: { type: 'number', exclusiveMaximum: 5 }
  },
  {
    name: 'an exclusive bound against an inclusive one at the same value',
    contract: { type: 'integer', exclusiveMinimum: 1 },
    derived: { type: 'integer', minimum: 1 },
    response: [['mismatch', 'schema.minimum.mismatch', '/minimum']]
  },
  {
    name: 'both an inclusive and an exclusive minimum: the tighter one is the range',
    contract: { type: 'integer', minimum: 1, exclusiveMinimum: 5 },
    derived: { type: 'integer', exclusiveMinimum: 5 }
  },
  {
    name: 'a lower and an upper bound, exclusive on the same value',
    contract: { type: 'integer', minimum: 5, maximum: 5, exclusiveMinimum: 5, exclusiveMaximum: 5 },
    derived: { type: 'integer', minimum: 5, maximum: 5, exclusiveMinimum: 5, exclusiveMaximum: 5 }
  },
  {
    name: 'the range of every safe integer, which is not a bound',
    contract: { type: 'integer' },
    derived: { type: 'integer', minimum: -9007199254740991, maximum: 9007199254740991 }
  },
  {
    name: 'a nullable integer with the safe range',
    contract: { type: ['integer', 'null'] },
    derived: { type: 'integer', nullable: true, minimum: -9007199254740991, maximum: 9007199254740991 }
  },
  {
    name: 'the safe range on a number, which is a bound',
    contract: { type: 'number' },
    derived: { type: 'number', maximum: 9007199254740991 },
    request: [['mismatch', 'schema.maximum.mismatch', '/maximum']]
  },

  // string and array bounds
  {
    name: 'a longer maximum length in the contract',
    contract: { type: 'string', maxLength: 120 },
    derived: { type: 'string', maxLength: 100 },
    request: [['mismatch', 'schema.maxLength.mismatch', '/maxLength']]
  },
  {
    name: 'a longer maximum length in the code',
    contract: { type: 'string', maxLength: 100 },
    derived: { type: 'string', maxLength: 120 },
    response: [['mismatch', 'schema.maxLength.mismatch', '/maxLength']]
  },
  {
    name: 'a minimum length only the code states',
    contract: string,
    derived: { type: 'string', minLength: 1 },
    request: [['mismatch', 'schema.minLength.mismatch', '/minLength']]
  },
  {
    name: 'a longer minimum length in the code',
    contract: { type: 'string', minLength: 1 },
    derived: { type: 'string', minLength: 3 },
    request: [['mismatch', 'schema.minLength.mismatch', '/minLength']]
  },
  {
    name: 'a minimum length the code relaxes',
    contract: { type: 'string', minLength: 3 },
    derived: { type: 'string', minLength: 1 },
    response: [['mismatch', 'schema.minLength.mismatch', '/minLength']]
  },
  {
    name: 'an item count the code caps',
    contract: { type: 'array', items: string, maxItems: 20 },
    derived: { type: 'array', items: string, maxItems: 10 },
    request: [['mismatch', 'schema.maxItems.mismatch', '/maxItems']]
  },
  {
    name: 'an item count the code requires',
    contract: { type: 'array', items: string },
    derived: { type: 'array', items: string, minItems: 1 },
    request: [['mismatch', 'schema.minItems.mismatch', '/minItems']]
  },

  // properties
  {
    name: 'a property the code does not declare',
    contract: object({ a: string, b: string }),
    derived: object({ a: string }),
    request: [['missing', 'schema.property.missing', '/properties/b']],
    response: [['missing', 'schema.property.missing', '/properties/b']]
  },
  {
    name: 'a property only the contract requires, which the code does not declare at all',
    contract: { type: 'object', required: ['b'] },
    derived: { type: 'object', properties: { a: string } },
    request: [['extra', 'schema.property.extra', '/properties/a'], ['missing', 'schema.property.missing', '/properties/b']],
    response: [['extra', 'schema.property.extra', '/properties/a'], ['missing', 'schema.property.missing', '/properties/b']]
  },
  {
    name: 'a property the contract does not know',
    contract: object({ a: string }),
    derived: object({ a: string, c: string }),
    request: [['extra', 'schema.property.extra', '/properties/c']],
    response: [['extra', 'schema.property.extra', '/properties/c']]
  },
  {
    name: 'a property a closed contract forbids',
    contract: object({ a: string }, { additionalProperties: false }),
    derived: object({ a: string, c: string }, { additionalProperties: false }),
    request: [['extra', 'schema.property.extra', '/properties/c']],
    response: [['mismatch', 'schema.property.forbidden', '/properties/c']]
  },
  {
    name: 'a property whose name is an ignored keyword',
    contract: object({ title: string, description: string }),
    derived: object({ title: { type: 'number' }, description: string }),
    request: [['mismatch', 'schema.type.mismatch', '/properties/title/type']],
    response: [['mismatch', 'schema.type.mismatch', '/properties/title/type']]
  },
  {
    name: 'a property mismatch deep inside',
    contract: object({ a: object({ b: object({ c: string }) }) }),
    derived: object({ a: object({ b: object({ c: { type: 'boolean' } }) }) }),
    request: [['mismatch', 'schema.type.mismatch', '/properties/a/properties/b/properties/c/type']],
    response: [['mismatch', 'schema.type.mismatch', '/properties/a/properties/b/properties/c/type']]
  },
  {
    name: 'a property name that needs escaping in a pointer',
    contract: object({ 'a/b': string, 'c~d': string }),
    derived: object({}),
    request: [['missing', 'schema.property.missing', '/properties/a~1b'], ['missing', 'schema.property.missing', '/properties/c~0d']],
    response: [['missing', 'schema.property.missing', '/properties/a~1b'], ['missing', 'schema.property.missing', '/properties/c~0d']]
  },

  // required
  {
    name: 'a property one side only names in its required list',
    contract: object({ a: string }),
    derived: { type: 'object', required: ['a'] },
    request: [['mismatch', 'schema.required.mismatch', '/required/a']]
  },
  {
    name: 'a property the code requires and the contract leaves optional',
    contract: object({ a: string, b: string }, { required: ['a'] }),
    derived: object({ a: string, b: string }, { required: ['a', 'b'] }),
    request: [['mismatch', 'schema.required.mismatch', '/required/b']]
  },
  {
    name: 'a property the contract requires and the code leaves optional',
    contract: object({ a: string, b: string }, { required: ['a', 'b'] }),
    derived: object({ a: string, b: string }, { required: ['a'] }),
    response: [['mismatch', 'schema.required.mismatch', '/required/b']]
  },
  {
    name: 'the same required list in another order',
    contract: object({ a: string, b: string }, { required: ['b', 'a'] }),
    derived: object({ a: string, b: string }, { required: ['a', 'b'] })
  },

  // additionalProperties
  { name: 'both objects closed', contract: object({}, { additionalProperties: false }), derived: object({}, { additionalProperties: false }) },
  {
    name: 'a closed object in the code only',
    contract: object({ a: string }),
    derived: object({ a: string }, { additionalProperties: false }),
    request: [['unverified', 'schema.additionalProperties.unverified', '/additionalProperties']]
  },
  {
    name: 'a closed object in the contract only',
    contract: object({ a: string }, { additionalProperties: false }),
    derived: object({ a: string }),
    response: [['unverified', 'schema.additionalProperties.unverified', '/additionalProperties']]
  },
  {
    name: 'additional properties the contract types and the code closes',
    contract: object({}, { additionalProperties: string }),
    derived: object({}, { additionalProperties: false }),
    request: [['mismatch', 'schema.additionalProperties.mismatch', '/additionalProperties']]
  },
  {
    name: 'additional properties the code types and the contract closes',
    contract: object({}, { additionalProperties: false }),
    derived: object({}, { additionalProperties: string }),
    response: [['mismatch', 'schema.additionalProperties.mismatch', '/additionalProperties']]
  },
  {
    name: 'additional properties typed differently',
    contract: object({}, { additionalProperties: string }),
    derived: object({}, { additionalProperties: { type: 'number' } }),
    request: [['mismatch', 'schema.type.mismatch', '/additionalProperties/type']],
    response: [['mismatch', 'schema.type.mismatch', '/additionalProperties/type']]
  },
  {
    name: 'additional properties the code types and the contract leaves open',
    contract: object({}),
    derived: object({}, { additionalProperties: string }),
    request: [['unverified', 'schema.additionalProperties.unverified', '/additionalProperties']]
  },
  {
    name: 'additional properties the contract types and the code leaves open',
    contract: object({}, { additionalProperties: string }),
    derived: object({}),
    response: [['unverified', 'schema.additionalProperties.unverified', '/additionalProperties']]
  },

  // items
  {
    name: 'items of another type',
    contract: { type: 'array', items: string },
    derived: { type: 'array', items: { type: 'number' } },
    request: [['mismatch', 'schema.type.mismatch', '/items/type']],
    response: [['mismatch', 'schema.type.mismatch', '/items/type']]
  },
  {
    name: 'items only the code describes',
    contract: { type: 'array' },
    derived: { type: 'array', items: string },
    request: [['unverified', 'schema.unconstrained', '/items']],
    response: [['unverified', 'schema.unconstrained', '/items']]
  },
  {
    name: 'items only one side describes',
    contract: { type: 'array', items: string },
    derived: { type: 'array' },
    request: [['unverified', 'schema.unconstrained', '/items']],
    response: [['unverified', 'schema.unconstrained', '/items']]
  },

  // a schema that says nothing
  { name: 'two schemas that say nothing', contract: {}, derived: {} },
  {
    name: 'a schema the code leaves empty',
    contract: object({ a: string }),
    derived: {},
    request: [['unverified', 'schema.unconstrained', '']],
    response: [['unverified', 'schema.unconstrained', '']]
  },
  {
    name: 'a schema the contract leaves empty',
    contract: {},
    derived: object({ a: string }),
    request: [['unverified', 'schema.unconstrained', '']],
    response: [['unverified', 'schema.unconstrained', '']]
  },
  { name: 'a schema with only annotations is a schema that says nothing', contract: { description: 'anything' }, derived: { title: 'any', example: 1 } },
  { name: 'a boolean schema is a schema that says nothing', contract: true, derived: {} }
]

describe('compareContracts: schemas, request and response', () => {
  describe.each([
    ['request', posting, BODY, 'POST /x'],
    ['response', getting, ANSWER, 'GET /x']
  ] as const)('the %s direction', (direction, build, base, operation) => {
    it.each(cases)('$name', ({ contract, derived, ...expected }) => {
      const result = compare(build(contract), build(derived))
      const wanted = (expected[direction] ?? []).map(([kind, code, suffix]) => [kind, code, `${base}${suffix}`])

      expect(here(result)).toEqual(wanted)
      expect(result.findings.every((finding) => finding.operation === operation)).toBe(true)
    })
  })
})

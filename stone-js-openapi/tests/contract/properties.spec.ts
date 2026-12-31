import { compare, Doc, here } from './helpers'

/**
 * Properties that must hold for any document, checked on documents drawn from a seeded generator, so
 * a failure names its seed and reproduces.
 */

/** A small seeded generator (mulberry32). */
function random (seed: number): () => number {
  let state = seed | 0
  return () => {
    state = (state + 0x6D2B79F5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

const NAMES = ['a', 'b', 'title', 'description', 'id', 'x/y', 'c~d']
const REFS = ['S0', 'S1', 'S2']

/** Any document: parameters, bodies and answers, with every kind of schema, references included. */
function anyDocument (seed: number): Doc {
  const next = random(seed)
  const pick = <T>(choices: T[]): T => choices[Math.floor(next() * choices.length)]

  const schema = (depth: number): Doc => {
    const roll = next()
    if (depth > 3 || roll < 0.12) {
      return pick([{ type: 'string' }, { type: 'integer' }, { type: 'boolean' }, {}, { enum: ['a', 'b'] }, { type: 'string', format: 'uuid' }])
    }
    if (roll < 0.2) { return { $ref: `#/components/schemas/${pick(REFS)}` } }
    if (roll < 0.3) { return { oneOf: [schema(depth + 1), schema(depth + 1)] } }
    if (roll < 0.36) { return { anyOf: [schema(depth + 1), { type: 'null' }] } }
    if (roll < 0.42) { return { allOf: [schema(depth + 1), schema(depth + 1)] } }
    if (roll < 0.5) { return { type: 'array', items: schema(depth + 1), ...(next() < 0.3 ? { minItems: 1, maxItems: 9 } : {}) } }
    if (roll < 0.58) { return { type: pick(['string', ['string', 'null']]), nullable: next() < 0.3, minLength: 1, maxLength: 5, pattern: '^a' } }
    if (roll < 0.64) { return { type: 'number', minimum: 1, exclusiveMinimum: next() < 0.5 ? true : 3, maximum: 10 } }

    const properties: Doc = {}
    const required: string[] = []
    for (const name of NAMES) {
      if (next() < 0.35) {
        properties[name] = schema(depth + 1)
        if (next() < 0.5) { required.push(name) }
      }
    }
    return {
      type: 'object',
      properties,
      ...(required.length > 0 ? { required } : {}),
      ...(next() < 0.3 ? { additionalProperties: pick([false, true, schema(depth + 1)]) } : {})
    }
  }

  const paths: Doc = {}
  for (const path of ['/a', '/b/{id}', '/c/:id']) {
    paths[path] = {}
    for (const method of ['get', 'post', 'put']) {
      if (next() < 0.6) {
        paths[path][method] = {
          parameters: next() < 0.5 ? [{ name: pick(['q', 'id']), in: pick(['query', 'path', 'header']), schema: schema(2) }] : [],
          ...(method !== 'get' && next() < 0.7
            ? { requestBody: { required: next() < 0.5, content: { 'application/json': { schema: schema(0) } } } }
            : {}),
          responses: {
            [pick(['200', '201', '2XX'])]: {
              description: 'answer',
              ...(next() < 0.8 ? { content: { 'application/json': { schema: schema(0) } } } : {})
            },
            404: { description: 'none' }
          }
        }
      }
    }
  }

  return {
    openapi: '3.0.3',
    info: { title: 'Random', version: '1' },
    paths,
    // Every schema here can come back to itself through its `next`, so the references are recursive.
    components: { schemas: Object.fromEntries(REFS.map((name) => [name, { type: 'object', properties: { next: schema(1) } }])) }
  }
}

/** A scalar, an array or an object schema, without references or composites. */
function plainSchema (next: () => number, depth: number): Doc {
  const pick = <T>(choices: T[]): T => choices[Math.floor(next() * choices.length)]
  const roll = next()

  if (depth >= 3 || roll < 0.45) {
    const type = pick(['string', 'integer', 'number', 'boolean'])
    const schema: Doc = { type }
    if (type === 'string') {
      if (next() < 0.5) { schema.enum = ['a', 'b', 'c'].slice(0, 1 + Math.floor(next() * 3)) }
      if (next() < 0.4) { schema.minLength = Math.floor(next() * 4) }
      if (next() < 0.4) { schema.maxLength = 5 + Math.floor(next() * 10) }
      if (next() < 0.3) { schema.format = pick(['uuid', 'email', 'date-time']) }
    } else if (type !== 'boolean') {
      if (next() < 0.5) { schema.minimum = Math.floor(next() * 5) }
      if (next() < 0.5) { schema.maximum = 10 + Math.floor(next() * 90) }
    }
    if (next() < 0.2) { schema.nullable = true }
    return schema
  }

  if (roll < 0.65) {
    return {
      type: 'array',
      items: plainSchema(next, depth + 1),
      ...(next() < 0.5 ? { minItems: Math.floor(next() * 3) } : {}),
      ...(next() < 0.5 ? { maxItems: 5 + Math.floor(next() * 5) } : {})
    }
  }

  const properties: Doc = {}
  const required: string[] = []
  for (const name of ['a', 'b', 'c', 'd']) {
    if (next() < 0.6) {
      properties[name] = plainSchema(next, depth + 1)
      if (next() < 0.5) { required.push(name) }
    }
  }
  return {
    type: 'object',
    properties,
    ...(required.length > 0 ? { required } : {}),
    ...(next() < 0.4 ? { additionalProperties: false } : {})
  }
}

/** The same schema, letting through more: every bound wider, every list longer, every requirement fewer. */
function loosen (next: () => number, schema: Doc): Doc {
  const out: Doc = { ...schema }

  if (out.enum !== undefined) { out.enum = [...out.enum, 'zzz'] }
  if (typeof out.minimum === 'number') { out.minimum -= 1 }
  if (typeof out.maximum === 'number') { out.maximum += 1 }
  if (typeof out.minLength === 'number') { out.minLength = Math.max(0, out.minLength - 1) }
  if (typeof out.maxLength === 'number') { out.maxLength += 1 }
  if (typeof out.minItems === 'number') { out.minItems = Math.max(0, out.minItems - 1) }
  if (typeof out.maxItems === 'number') { out.maxItems += 1 }
  if (out.type === 'integer' && next() < 0.5) { out.type = 'number' }
  if (next() < 0.3) { out.nullable = true }
  if (next() < 0.5) { delete out.format }
  if (out.items !== undefined) { out.items = loosen(next, out.items) }
  if (out.properties !== undefined) {
    out.properties = Object.fromEntries(Object.entries(out.properties as Doc).map(([name, child]) => [name, loosen(next, child as Doc)]))
    if (out.required !== undefined) {
      out.required = (out.required as string[]).filter(() => next() < 0.5)
      if (out.required.length === 0) { delete out.required }
    }
    if (next() < 0.5) { delete out.additionalProperties }
  }

  return out
}

const asRequest = (schema: Doc): Doc => ({
  openapi: '3.0.3',
  info: { title: 't', version: '1' },
  paths: { '/x': { post: { requestBody: { required: true, content: { 'application/json': { schema } } }, responses: { 200: { description: 'ok' } } } } }
})

const asResponse = (schema: Doc): Doc => ({
  openapi: '3.0.3',
  info: { title: 't', version: '1' },
  paths: { '/x': { get: { responses: { 200: { description: 'ok', content: { 'application/json': { schema } } } } } } }
})

const reverseKeys = (document: Doc): Doc => JSON.parse(JSON.stringify(document), (_key, value: unknown) => {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).reverse())
    : value
})

const SEEDS = Array.from({ length: 250 }, (_, index) => index + 1)

/**
 * Each property walks 250 generated documents: about 300 ms on a developer machine, but on a shared CI runner that
 * is also running the real builds of this package in parallel, the first one measured over 5 s, the default limit,
 * and failed the run of `main` with every assertion still true. The limit is a budget for a loaded machine, not a
 * claim about the speed of `compareContracts`.
 */
const LOADED_RUNNER_BUDGET = 60_000

describe('compareContracts: properties of any document', { timeout: LOADED_RUNNER_BUDGET }, () => {
  it('finds no difference between a document and itself, however recursive it is', () => {
    for (const seed of SEEDS) {
      const document = anyDocument(seed)

      expect({ seed, findings: compare(document, document).findings }).toEqual({ seed, findings: [] })
    }
  })

  it('finds no difference between a document and its copy with the keys in the other order', () => {
    for (const seed of SEEDS) {
      const document = anyDocument(seed)

      expect({ seed, findings: compare(document, reverseKeys(document)).findings }).toEqual({ seed, findings: [] })
    }
  })

  it('finds the same differences whatever the order the keys are written in', () => {
    for (const seed of SEEDS) {
      const contract = anyDocument(seed)
      const derived = anyDocument(seed + 100000)
      const where = (document: Doc, other: Doc): string[][] => here(compare(document, other)).map(([kind, code, pointer]) => [kind, code, pointer])

      expect({ seed, found: where(reverseKeys(contract), reverseKeys(derived)) }).toEqual({ seed, found: where(contract, derived) })
    }
  })

  it('never reports a mismatch for a code that accepts more than the contract promises', () => {
    for (const seed of SEEDS) {
      const next = random(seed)
      const promised = plainSchema(next, 0)
      const accepted = loosen(next, promised)
      const bad = compare(asRequest(promised), asRequest(accepted)).findings.filter(({ kind }) => kind === 'mismatch' || kind === 'missing')

      expect({ seed, bad }).toEqual({ seed, bad: [] })
    }
  })

  it('never reports a mismatch for a code that produces less than the contract announces', () => {
    for (const seed of SEEDS) {
      const next = random(seed)
      const produced = plainSchema(next, 0)
      const announced = loosen(next, produced)
      const bad = compare(asResponse(announced), asResponse(produced)).findings.filter(({ kind }) => kind === 'mismatch' || kind === 'missing')

      expect({ seed, bad }).toEqual({ seed, bad: [] })
    }
  })

  it('does report it when the code asks for more than the contract promises, or produces more than it announces', () => {
    let drifts = 0
    let reported = 0

    for (const seed of SEEDS) {
      const next = random(seed)
      const narrow = plainSchema(next, 0)
      const wide = loosen(next, narrow)
      if (JSON.stringify(narrow) === JSON.stringify(wide)) { continue }

      drifts += 2
      reported += compare(asRequest(wide), asRequest(narrow)).findings.length > 0 ? 1 : 0
      reported += compare(asResponse(narrow), asResponse(wide)).findings.length > 0 ? 1 : 0
    }

    // A handful of loosenings change nothing a schema says (an exclusive bound with no bound), so
    // "nearly all", with the number written down: 99 percent when this was written.
    expect(drifts).toBeGreaterThan(300)
    expect(reported / drifts).toBeGreaterThan(0.97)
  })
})

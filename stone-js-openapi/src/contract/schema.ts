import { Context, Direction, report } from './findings'
import { byCodePoint, deref, escapeToken, isIgnored, isObject, JsonObject, Side, stable } from './json'
import { DecidedKeyword } from './types'

/** How deep two schemas are followed before the engine says it gave up, which also ends any loop. */
const MAX_DEPTH = 64

/** The numeric formats that only describe a width, which JavaScript and TypeScript cannot express. */
const NUMERIC_HINTS: ReadonlySet<string> = new Set(['int32', 'int64', 'float', 'double'])

/** Types a path or query value can carry as text. */
const WIRE_TYPES: ReadonlySet<string> = new Set(['integer', 'number', 'boolean'])

/** The keywords this engine decides. Any other keyword is compared for equality, never for inclusion. */
const DECIDED: ReadonlySet<string> = new Set([
  'type', 'nullable', 'enum', 'const', 'format', 'minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum',
  'minLength', 'maxLength', 'minItems', 'maxItems', 'required', 'properties', 'additionalProperties', 'items'
])

/** Keywords that combine schemas, and so can hold anything a schema can say. */
const COMPOSITES: ReadonlySet<string> = new Set(['allOf', 'anyOf', 'oneOf', 'not', 'if', 'then', 'else'])

/** Keywords holding a set of schemas, whose order means nothing. */
const SCHEMA_SETS: ReadonlySet<string> = new Set(['allOf', 'anyOf', 'oneOf'])
/** Keywords holding an ordered list of schemas. */
const SCHEMA_LISTS: ReadonlySet<string> = new Set(['prefixItems', 'items'])
/** Keywords holding one schema. */
const SCHEMA_ONES: ReadonlySet<string> = new Set([
  'not', 'if', 'then', 'else', 'contains', 'propertyNames', 'unevaluatedProperties', 'unevaluatedItems'
])
/** Keywords holding a map of schemas. */
const SCHEMA_MAPS: ReadonlySet<string> = new Set(['patternProperties', 'dependentSchemas'])

/** One end of a numeric range. */
interface Bound {
  readonly value: number
  readonly exclusive: boolean
}

/** The single-valued facts a schema states. */
interface Facts {
  readonly types: readonly string[]
  readonly values: readonly unknown[]
  readonly format: string
  readonly lower: Bound
  readonly upper: Bound
  readonly minLength: number
  readonly maxLength: number
  readonly minItems: number
  readonly maxItems: number
  readonly items: unknown
}

/** What a schema says about the keys an object may carry beyond the ones it names. */
interface Additional {
  readonly mode: 'open' | 'closed' | 'schema'
  readonly raw: unknown
}

/**
 * A schema, read into the one shape both OpenAPI dialects reduce to.
 *
 * `nullable: true` (3.0) and a `null` member of the type array (3.1) are the same fact here, the
 * 3.0 boolean bounds and the 3.1 numeric ones are the same range, and `const` is a one-value enum.
 * Children stay as written, and are read when they are compared, so a recursive type is never
 * expanded in advance.
 */
export interface Shape {
  readonly facts: Readonly<Partial<Facts>>
  /** Every property name the schema knows: the ones it declares and the ones it requires. */
  readonly names: ReadonlySet<string>
  readonly required: ReadonlySet<string>
  readonly properties: ReadonlyMap<string, unknown>
  readonly additional: Additional
  /** Keywords this engine does not decide, kept as written. */
  readonly undecided: ReadonlyMap<string, unknown>
}

/** A schema as read from one document. */
export interface Read {
  readonly shape: Shape
  /** The object the schema resolved to, as written, for reporting. */
  readonly node: JsonObject
  /** Every reference followed to get there, which is how a recursive type is told from a long one. */
  readonly refs: readonly string[]
  /** Keywords written next to a `$ref` that this engine cannot honour. */
  readonly siblings: readonly string[]
}

/** A reference that led nowhere. */
export interface Problem {
  readonly problem: 'ref.unresolved' | 'ref.cycle'
  readonly ref: string
}

/**
 * Whether reading a schema failed.
 *
 * @param value - The result of reading.
 * @returns True for a problem.
 */
export function isProblem (value: Read | Problem): value is Problem {
  return 'problem' in value
}

const NOTHING: Shape = {
  facts: {},
  names: new Set(),
  required: new Set(),
  properties: new Map(),
  additional: { mode: 'open', raw: undefined },
  undecided: new Map()
}

/**
 * The finite number that a value is, or nothing.
 *
 * @param value - Any value.
 * @returns The number.
 */
function finite (value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

/**
 * Drop what is undefined, so a shape carries only what the schema states.
 *
 * @param record - Candidate facts.
 * @returns The facts that are set.
 */
function defined (record: Record<string, unknown>): Partial<Facts> {
  return Object.fromEntries(Object.entries(record).filter(([, value]) => value !== undefined)) as Partial<Facts>
}

/**
 * The set of types a schema accepts, with `nullable` folded in.
 *
 * @param keywords - The schema's keywords.
 * @returns The sorted types, or nothing when the schema does not say.
 */
function typesOf (keywords: JsonObject): string[] | undefined {
  const declared = Array.isArray(keywords.type)
    ? keywords.type.filter((type): type is string => typeof type === 'string')
    : typeof keywords.type === 'string' ? [keywords.type] : undefined

  if (declared === undefined) { return undefined }

  return [...new Set(keywords.nullable === true ? [...declared, 'null'] : declared)].sort(byCodePoint)
}

/**
 * The allowed values of a schema, as a set: sorted and without duplicates.
 *
 * @param keywords - The schema's keywords.
 * @returns The values, or nothing when the schema does not restrict them.
 */
function valuesOf (keywords: JsonObject): unknown[] | undefined {
  const listed = Array.isArray(keywords.enum)
    ? keywords.enum as unknown[]
    : Object.hasOwn(keywords, 'const') ? [keywords.const] : undefined

  if (listed === undefined) { return undefined }

  const unique = new Map(listed.map((value) => [stable(value), value]))
  return [...unique].sort(([left], [right]) => byCodePoint(left, right)).map(([, value]) => value)
}

/**
 * One end of a numeric range, whichever way the dialect wrote it.
 *
 * OpenAPI 3.0 writes `minimum: 5, exclusiveMinimum: true`; 3.1 writes `exclusiveMinimum: 5`. Both
 * can be present, and the tighter one is the range.
 *
 * @param keywords - The schema's keywords.
 * @param inclusive - `minimum` or `maximum`.
 * @param exclusive - `exclusiveMinimum` or `exclusiveMaximum`.
 * @param direction - 1 for a lower bound, -1 for an upper bound.
 * @returns The bound, or nothing.
 */
function boundOf (keywords: JsonObject, inclusive: string, exclusive: string, direction: 1 | -1): Bound | undefined {
  const candidates: Bound[] = []
  const closed = finite(keywords[inclusive])
  const open = finite(keywords[exclusive])

  if (closed !== undefined) { candidates.push({ value: closed, exclusive: keywords[exclusive] === true }) }
  if (open !== undefined) { candidates.push({ value: open, exclusive: true }) }

  return candidates.sort((left, right) => {
    const difference = direction * (right.value - left.value)
    return difference !== 0 ? difference : Number(right.exclusive) - Number(left.exclusive)
  })[0]
}

/**
 * Read the keywords of one schema object into a shape.
 *
 * @param keywords - The schema's keywords, ignored ones already removed.
 * @returns The shape.
 */
function shapeOf (keywords: JsonObject): Shape {
  const types = typesOf(keywords)
  // A number every JavaScript integer satisfies is not a bound. `z.int()` writes it, and a contract
  // that says "integer" does not, so keeping it would report a difference nobody wrote.
  const integral = types?.includes('integer') === true && types.every((type) => type === 'integer' || type === 'null')
  const unlessSafeLimit = (bound: Bound | undefined, limit: number): Bound | undefined => {
    return integral && bound?.value === limit && !bound.exclusive ? undefined : bound
  }

  const properties = isObject(keywords.properties) ? new Map(Object.entries(keywords.properties)) : new Map<string, unknown>()
  const required = new Set(Array.isArray(keywords.required)
    ? keywords.required.filter((name): name is string => typeof name === 'string')
    : [])
  const written = keywords.additionalProperties
  const undecided = new Map(Object.entries(keywords).filter(([keyword]) => !DECIDED.has(keyword)))

  // An array under `items` is the old tuple form, which this engine does not decide.
  if (Array.isArray(keywords.items)) { undecided.set('items', keywords.items) }

  let mode: Additional['mode'] = 'open'
  if (written === false) { mode = 'closed' } else if (isObject(written)) { mode = 'schema' }

  return {
    facts: defined({
      types,
      values: valuesOf(keywords),
      format: typeof keywords.format === 'string' ? keywords.format : undefined,
      lower: unlessSafeLimit(boundOf(keywords, 'minimum', 'exclusiveMinimum', 1), -Number.MAX_SAFE_INTEGER),
      upper: unlessSafeLimit(boundOf(keywords, 'maximum', 'exclusiveMaximum', -1), Number.MAX_SAFE_INTEGER),
      minLength: finite(keywords.minLength),
      maxLength: finite(keywords.maxLength),
      minItems: finite(keywords.minItems),
      maxItems: finite(keywords.maxItems),
      items: isObject(keywords.items) || typeof keywords.items === 'boolean' ? keywords.items : undefined
    }),
    names: new Set([...properties.keys(), ...required]),
    required,
    properties,
    additional: { mode, raw: written },
    undecided
  }
}

/**
 * Whether a shape states nothing besides its facts.
 *
 * @param shape - The shape.
 * @returns True when no property, no `additionalProperties` and no undecided keyword is set.
 */
function bareOfStructure (shape: Shape): boolean {
  return shape.names.size === 0 && shape.additional.mode === 'open' && shape.undecided.size === 0
}

/**
 * Whether a schema says nothing at all: it accepts anything, so there is nothing to verify.
 *
 * @param shape - The shape.
 * @returns True for an empty schema.
 */
function isEmpty (shape: Shape): boolean {
  return Object.keys(shape.facts).length === 0 && bareOfStructure(shape)
}

/**
 * Add `null` to the types a shape accepts. A shape that does not say its type stays as it is.
 *
 * @param shape - The shape.
 * @returns The shape, nullable.
 */
function withNull (shape: Shape): Shape {
  const types = shape.facts.types
  if (types === undefined || types.includes('null')) { return shape }
  return { ...shape, facts: { ...shape.facts, types: [...types, 'null'].sort(byCodePoint) } }
}

/**
 * Combine the shapes of an `allOf`, when combining them cannot change what is accepted.
 *
 * Only the plain case: at most one shape says anything, or the shapes say different things about
 * different keys. A key stated twice differently, or a closed object next to another, is not merged,
 * because the result would not mean what the `allOf` means.
 *
 * @param shapes - The shape of the schema around the `allOf`, then of each member.
 * @returns The merged shape, or nothing when it cannot be done safely.
 */
function mergeShapes (shapes: readonly Shape[]): Shape | undefined {
  const contributing = shapes.filter((shape) => !isEmpty(shape))
  if (contributing.length <= 1) { return contributing[0] ?? NOTHING }
  if (contributing.some((shape) => shape.additional.mode !== 'open')) { return undefined }

  const facts: Record<string, unknown> = {}
  const properties = new Map<string, unknown>()
  const required = new Set<string>()
  const names = new Set<string>()
  const undecided = new Map<string, unknown>()

  for (const shape of contributing) {
    for (const [key, value] of Object.entries(shape.facts)) {
      if (Object.hasOwn(facts, key) && stable(facts[key]) !== stable(value)) { return undefined }
      facts[key] = value
    }
    for (const [name, child] of shape.properties) {
      if (properties.has(name)) { return undefined }
      properties.set(name, child)
    }
    for (const [keyword, value] of shape.undecided) {
      if (undecided.has(keyword) && stable(undecided.get(keyword)) !== stable(value)) { return undefined }
      undecided.set(keyword, value)
    }
    shape.required.forEach((name) => required.add(name))
    shape.names.forEach((name) => names.add(name))
  }

  return { facts: facts as Partial<Facts>, names, required, properties, additional: NOTHING.additional, undecided }
}

/**
 * Whether a schema is exactly `{ type: 'null' }`.
 *
 * @param shape - The shape.
 * @returns True for the null schema.
 */
function isOnlyNull (shape: Shape): boolean {
  return stable(shape.facts) === '{"types":["null"]}' && bareOfStructure(shape)
}

/**
 * `anyOf` (or `oneOf`) of a schema and `{ type: 'null' }` is that schema, nullable.
 *
 * It is how OpenAPI 3.1 writes what 3.0 writes `nullable: true`, and it is the one composite worth
 * undoing, because every nullable field would otherwise be undecidable. A `oneOf` is only folded
 * when the other branch does not already accept `null`, since then `null` would match both.
 *
 * @param side - The document being read.
 * @param keywords - The keywords of the schema around the composite.
 * @returns The shape of the nullable schema, or nothing when this is not that pattern.
 */
function foldNullable (side: Side, keywords: JsonObject): { shape: Shape, refs: readonly string[] } | undefined {
  const keys = Object.keys(keywords)
  const only = keys[0]
  if (keys.length !== 1 || (only !== 'anyOf' && only !== 'oneOf')) { return undefined }

  const members = keywords[only]
  if (!Array.isArray(members) || members.length !== 2) { return undefined }

  const reads = members.map((member) => readSchema(side, member, false))
  if (reads.some(isProblem)) { return undefined }

  const [first, second] = reads as Read[]
  const [nothing, other] = isOnlyNull(first.shape) ? [first, second] : [second, first]
  const types = other.shape.facts.types

  if (!isOnlyNull(nothing.shape) || types === undefined) { return undefined }
  if (only === 'oneOf' && types.includes('null')) { return undefined }

  return { shape: withNull(other.shape), refs: reads.flatMap((read) => (read as Read).refs) }
}

/**
 * Undo the composites that are only another way of writing a plain schema.
 *
 * @param side - The document being read.
 * @param keywords - The schema's keywords.
 * @param own - The shape of those keywords.
 * @returns The simpler shape, and the references it was made of.
 */
function simplify (side: Side, keywords: JsonObject, own: Shape): { shape: Shape, refs: readonly string[] } {
  const folded = foldNullable(side, keywords)
  if (folded !== undefined) { return folded }

  if (!Array.isArray(keywords.allOf)) { return { shape: own, refs: [] } }

  const reads = keywords.allOf.map((member: unknown) => readSchema(side, member, false))
  // Members that are themselves composites are the "deep" case, left as they are.
  if (reads.some(isProblem) || (reads as Read[]).some((read) => read.shape.undecided.has('allOf'))) {
    return { shape: own, refs: [] }
  }

  const undecided = new Map(own.undecided)
  undecided.delete('allOf')
  const merged = mergeShapes([{ ...own, undecided }, ...(reads as Read[]).map((read) => read.shape)])

  if (merged === undefined) { return { shape: own, refs: [] } }

  return { shape: merged, refs: (reads as Read[]).flatMap((read) => read.refs) }
}

/**
 * Read a schema: follow its references, fold the dialect differences, and reduce it to a shape.
 *
 * @param side - The document the schema belongs to.
 * @param input - The schema, as written.
 * @param flatten - Whether to resolve `allOf` and nullable composites. Members of those are read without it.
 * @returns The schema read, or the reference that could not be followed.
 */
export function readSchema (side: Side, input: unknown, flatten: boolean = true): Read | Problem {
  // OpenAPI 3.1 allows a schema to be a boolean.
  const written: unknown = input === true ? {} : input === false ? { not: {} } : input
  const resolved = deref(side.doc, written)

  if ('problem' in resolved) { return resolved }

  const head = isObject(written) ? written : {}
  const viaRef = resolved.refs.length > 0
  const siblings = viaRef
    ? Object.keys(head).filter((key) => key !== '$ref' && key !== 'nullable' && !isIgnored(side, key))
    : []
  const keywords = Object.fromEntries(Object.entries(resolved.node).filter(([key]) => !isIgnored(side, key)))
  const own = shapeOf(keywords)
  const simplified = flatten ? simplify(side, keywords, own) : { shape: own, refs: [] }
  const nullable = keywords.nullable === true || (viaRef && head.nullable === true)

  return {
    shape: nullable ? withNull(simplified.shape) : simplified.shape,
    node: resolved.node,
    siblings,
    refs: [...resolved.refs, ...simplified.refs]
  }
}

/**
 * A schema reduced to a value that is equal when two schemas mean the same thing.
 *
 * It is how undecided keywords are compared: an `oneOf` written with `$ref`s in one document and
 * inline in the other is still the same `oneOf`. A reference already being followed becomes a marker
 * of how far back it points, so a recursive type ends, and has the same value whatever it is called.
 *
 * @param side - The document the schema belongs to.
 * @param node - The schema.
 * @param trail - The references being followed.
 * @returns The canonical value.
 */
function canonicalSchema (side: Side, node: unknown, trail: readonly string[]): unknown {
  const read = readSchema(side, node)

  if (isProblem(read)) { return { [read.problem]: read.ref } }

  // Every reference this schema is made of counts, including the ones inside an `allOf` that was
  // merged: a type can come back to itself through them as well.
  const back = read.refs.map((ref) => trail.indexOf(ref)).filter((at) => at >= 0)
  if (back.length > 0) { return { $recursive: trail.length - Math.min(...back) } }

  const next = [...trail, ...read.refs]

  const { facts, required, properties, additional, undecided } = read.shape

  return {
    ...facts,
    ...(facts.items === undefined ? {} : { items: canonicalSchema(side, facts.items, next) }),
    required: [...required].sort(byCodePoint),
    properties: Object.fromEntries([...properties].map(([name, child]) => [name, canonicalSchema(side, child, next)])),
    additional: additional.mode === 'schema' ? canonicalSchema(side, additional.raw, next) : additional.mode,
    undecided: Object.fromEntries([...undecided].map(([keyword, value]) => [keyword, canonicalKeyword(side, keyword, value, next)]))
  }
}

/**
 * The canonical value of one undecided keyword.
 *
 * @param side - The document the keyword belongs to.
 * @param keyword - The keyword.
 * @param value - What it says.
 * @param trail - The references being followed.
 * @returns The canonical value.
 */
function canonicalKeyword (side: Side, keyword: string, value: unknown, trail: readonly string[]): unknown {
  if (SCHEMA_SETS.has(keyword) && Array.isArray(value)) {
    return value.map((member) => stable(canonicalSchema(side, member, trail))).sort(byCodePoint)
  }
  if (SCHEMA_LISTS.has(keyword) && Array.isArray(value)) {
    return value.map((member) => canonicalSchema(side, member, trail))
  }
  if (SCHEMA_ONES.has(keyword)) { return canonicalSchema(side, value, trail) }
  if (SCHEMA_MAPS.has(keyword) && isObject(value)) {
    return Object.fromEntries(Object.entries(value).map(([name, child]) => [name, canonicalSchema(side, child, trail)]))
  }
  // Anything else (`pattern`, `multipleOf`, `discriminator`...) is data, compared as written.
  return value
}

/**
 * Whether a bound lets through more than another one does.
 *
 * @param candidate - The bound to judge.
 * @param reference - The bound it is judged against.
 * @param direction - 1 for lower bounds, -1 for upper bounds.
 * @returns True when the candidate is the looser of the two.
 */
function isLooser (candidate: Bound, reference: Bound, direction: 1 | -1): boolean {
  const difference = direction * (candidate.value - reference.value)
  return difference < 0 || (difference === 0 && !candidate.exclusive && reference.exclusive)
}

/**
 * Whether every type the inner schema accepts is accepted by the outer one.
 *
 * @param inner - The types that must fit.
 * @param outer - The types they must fit in.
 * @param wire - Whether the value travels as text (a path or a query parameter), where `string` takes any scalar.
 * @returns True when they fit.
 */
function typesFit (inner: readonly string[], outer: readonly string[], wire: boolean): boolean {
  return inner.every((type) =>
    outer.includes(type) ||
    (type === 'integer' && outer.includes('number')) ||
    (wire && WIRE_TYPES.has(type) && outer.includes('string'))
  )
}

const COUNTS: ReadonlyArray<readonly ['minLength' | 'minItems' | 'maxLength' | 'maxItems', 1 | -1]> = [
  ['minLength', 1], ['maxLength', -1], ['minItems', 1], ['maxItems', -1]
]

/**
 * Compare two schemas, the one in the contract and the one derived from the code.
 *
 * The question is always inclusion, and its direction depends on what the schema describes. A
 * request: the code must accept everything the contract promises, so the contract's schema must fit
 * inside the code's. A response: the code must produce nothing the contract does not announce, so the
 * code's schema must fit inside the contract's.
 *
 * Whatever a side does not state is not a constraint, with two exceptions that read as silence being
 * information: a schema that states nothing at all, and a `type` one side states and the other does
 * not. Both are `unverified`, since a derived schema that says nothing is far more often a schema the
 * derivation could not read than a promise of "anything".
 *
 * @param context - The comparison in progress.
 * @param contractNode - The schema in the contract, as written.
 * @param derivedNode - The schema in the derived document, as written.
 * @param direction - Which side must fit inside the other.
 * @param pointer - Where the schema is, inside the operation.
 * @param wire - Whether the value travels as text.
 * @param depth - How deep the comparison already is.
 */
export function compareSchemas (
  context: Context,
  contractNode: unknown,
  derivedNode: unknown,
  direction: Direction,
  pointer: string,
  wire: boolean = false,
  depth: number = 0
): void {
  if (depth > MAX_DEPTH) {
    report(context, 'unverified', 'schema.depth.unverified', pointer)
    return
  }

  const contract = readSchema(context.contract, contractNode)
  const derived = readSchema(context.derived, derivedNode)

  if (isProblem(contract) || isProblem(derived)) {
    if (isProblem(contract)) { report(context, 'unverified', contract.problem, pointer, contract.ref) }
    if (isProblem(derived)) { report(context, 'unverified', derived.problem, pointer, undefined, derived.ref) }
    return
  }

  if (contract.siblings.length > 0) { report(context, 'unverified', 'ref.siblings', pointer, contract.siblings) }
  if (derived.siblings.length > 0) { report(context, 'unverified', 'ref.siblings', pointer, undefined, derived.siblings) }

  // Two references already being compared are assumed to agree, which is what ends a recursive type.
  // The first time round, the comparison goes through and reports; the second time it is the same
  // question, and asking it again would never end.
  const guarded = contract.refs.length > 0 && derived.refs.length > 0
  const key = `${direction}|${contract.refs.join('>')}|${derived.refs.join('>')}`

  if (guarded) {
    if (context.assumed.has(key)) { return }
    context.assumed.add(key)
  }

  compareShapes(context, contract, derived, direction, pointer, wire, depth)

  if (guarded) { context.assumed.delete(key) }
}

/**
 * Compare two schemas once they are read.
 *
 * @param context - The comparison in progress.
 * @param contract - The contract's schema, read.
 * @param derived - The derived schema, read.
 * @param direction - Which side must fit inside the other.
 * @param pointer - Where the schema is, inside the operation.
 * @param wire - Whether the value travels as text.
 * @param depth - How deep the comparison already is.
 */
function compareShapes (
  context: Context,
  contract: Read,
  derived: Read,
  direction: Direction,
  pointer: string,
  wire: boolean,
  depth: number
): void {
  const c = contract.shape
  const d = derived.shape
  const [inner, outer] = direction === 'request' ? [c, d] : [d, c]

  if (isEmpty(c) && isEmpty(d)) { return }
  if (isEmpty(c) || isEmpty(d)) {
    report(context, 'unverified', 'schema.unconstrained', pointer, contract.node, derived.node)
    return
  }

  let hidden = false

  for (const keyword of [...new Set([...c.undecided.keys(), ...d.undecided.keys()])].sort(byCodePoint)) {
    const expected = c.undecided.get(keyword)
    const observed = d.undecided.get(keyword)
    const canonical = (side: Side, value: unknown): string => {
      return value === undefined ? '' : stable(canonicalKeyword(side, keyword, value, []))
    }

    if (canonical(context.contract, expected) !== canonical(context.derived, observed)) {
      report(context, 'unverified', 'schema.keyword.unverified', `${pointer}/${escapeToken(keyword)}`, expected, observed)
      hidden = hidden || COMPOSITES.has(keyword)
    }
  }

  // A composite that differs can carry properties, types and bounds of its own. What is visible next
  // to it is then only a part of the schema, and judging a part would report differences that are not.
  if (hidden) { return }

  const contractTypes = c.facts.types
  const derivedTypes = d.facts.types

  if (contractTypes === undefined && derivedTypes === undefined) {
    // neither says: nothing to compare
  } else if (contractTypes === undefined || derivedTypes === undefined) {
    report(context, 'unverified', 'schema.type.unverified', `${pointer}/type`, contractTypes, derivedTypes)
  } else {
    const [innerTypes, outerTypes] = direction === 'request' ? [contractTypes, derivedTypes] : [derivedTypes, contractTypes]

    if (!typesFit(innerTypes, outerTypes, wire)) {
      report(context, 'mismatch', 'schema.type.mismatch', `${pointer}/type`, contractTypes, derivedTypes)
      return
    }
    // A text parameter typed differently on each side is judged by its type alone.
    if (wire && stable(contractTypes) !== stable(derivedTypes)) { return }
  }

  const mismatch = (keyword: DecidedKeyword, expected: unknown, observed: unknown): void => {
    report(context, 'mismatch', `schema.${keyword}.mismatch`, `${pointer}/${keyword}`, expected, observed)
  }

  const allowed = outer.facts.values
  if (allowed !== undefined) {
    const permitted = new Set(allowed.map((value) => stable(value)))
    if (inner.facts.values === undefined || !inner.facts.values.every((value) => permitted.has(stable(value)))) {
      mismatch('enum', c.facts.values, d.facts.values)
    }
  }

  const format = outer.facts.format
  if (format !== undefined && !NUMERIC_HINTS.has(format) && inner.facts.format !== format) {
    mismatch('format', c.facts.format, d.facts.format)
  }

  const lower = outer.facts.lower
  if (lower !== undefined && (inner.facts.lower === undefined || isLooser(inner.facts.lower, lower, 1))) {
    mismatch('minimum', c.facts.lower, d.facts.lower)
  }

  const upper = outer.facts.upper
  if (upper !== undefined && (inner.facts.upper === undefined || isLooser(inner.facts.upper, upper, -1))) {
    mismatch('maximum', c.facts.upper, d.facts.upper)
  }

  for (const [keyword, bound] of COUNTS) {
    const limit = outer.facts[keyword]
    const given = inner.facts[keyword]

    if (limit !== undefined && (given === undefined || bound * (given - limit) < 0)) {
      mismatch(keyword, c.facts[keyword], d.facts[keyword])
    }
  }

  compareProperties(context, contract, derived, direction, pointer, depth)

  const additionalInner = inner.additional
  const additionalOuter = outer.additional

  if (additionalOuter.mode !== 'open' && additionalInner.mode !== 'closed') {
    if (additionalInner.mode === 'open') {
      // The engine cannot tell a closed object from one that strips what it does not know.
      report(context, 'unverified', 'schema.additionalProperties.unverified', `${pointer}/additionalProperties`, c.additional.raw, d.additional.raw)
    } else if (additionalOuter.mode === 'closed') {
      mismatch('additionalProperties', c.additional.raw, d.additional.raw)
    } else {
      compareSchemas(context, c.additional.raw, d.additional.raw, direction, `${pointer}/additionalProperties`, false, depth + 1)
    }
  }

  if (c.facts.items !== undefined || d.facts.items !== undefined) {
    compareSchemas(context, c.facts.items ?? {}, d.facts.items ?? {}, direction, `${pointer}/items`, false, depth + 1)
  }
}

/**
 * Compare the properties of two object schemas, and which of them are required.
 *
 * @param context - The comparison in progress.
 * @param contract - The contract's schema, read.
 * @param derived - The derived schema, read.
 * @param direction - Which side must fit inside the other.
 * @param pointer - Where the schema is, inside the operation.
 * @param depth - How deep the comparison already is.
 */
function compareProperties (
  context: Context,
  contract: Read,
  derived: Read,
  direction: Direction,
  pointer: string,
  depth: number
): void {
  const c = contract.shape
  const d = derived.shape
  const [inner, outer] = direction === 'request' ? [c, d] : [d, c]

  for (const name of [...new Set([...c.names, ...d.names])].sort(byCodePoint)) {
    const at = `${pointer}/properties/${escapeToken(name)}`
    const expected = c.properties.get(name)
    const observed = d.properties.get(name)

    if (c.names.has(name) && !d.names.has(name)) {
      report(context, 'missing', 'schema.property.missing', at, expected ?? {})
    } else if (!c.names.has(name)) {
      // A contract that closes its object forbids the property outright; an open one merely does not know it.
      const forbidden = direction === 'response' && c.additional.mode === 'closed'
      report(context, forbidden ? 'mismatch' : 'extra', forbidden ? 'schema.property.forbidden' : 'schema.property.extra', at, undefined, observed ?? {})
    } else {
      if (expected !== undefined && observed !== undefined) {
        compareSchemas(context, expected, observed, direction, at, false, depth + 1)
      }
      if (outer.required.has(name) && !inner.required.has(name)) {
        report(context, 'mismatch', 'schema.required.mismatch', `${pointer}/required/${escapeToken(name)}`, c.required.has(name), d.required.has(name))
      }
    }
  }
}

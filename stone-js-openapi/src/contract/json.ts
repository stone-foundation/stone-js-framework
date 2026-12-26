/** A JSON object, as read from a document. */
export type JsonObject = Record<string, unknown>

/**
 * One document being read: its content (for local `$ref`) and the keys to leave out of every schema.
 */
export interface Side {
  readonly doc: JsonObject
  readonly ignored: ReadonlySet<string>
}

/**
 * Whether a value is a JSON object (not an array, not `null`).
 *
 * @param value - The value to test.
 * @returns True for a plain object.
 */
export function isObject (value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Order two strings by code point, so the same input sorts the same way on every machine.
 *
 * `localeCompare` depends on the locale of the machine, and a comparison that orders its findings
 * differently on a laptop and on CI is not deterministic.
 *
 * @param left - One string.
 * @param right - The other.
 * @returns A negative, zero or positive number.
 */
export function byCodePoint (left: string, right: string): number {
  if (left < right) { return -1 }
  return left > right ? 1 : 0
}

/**
 * Serialise a value with its object keys sorted, so two spellings of the same value compare equal.
 *
 * @param value - Any JSON value.
 * @returns The canonical text.
 */
export function stable (value: unknown): string {
  return JSON.stringify(value, (_key, inner: unknown) => {
    return isObject(inner)
      ? Object.fromEntries(Object.entries(inner).sort(([left], [right]) => byCodePoint(left, right)))
      : inner
  })
}

/**
 * Escape one token of a JSON pointer (RFC 6901).
 *
 * @param token - A property name or a key.
 * @returns The token, safe to put between two `/`.
 */
export function escapeToken (token: string): string {
  return token.replaceAll('~', '~0').replaceAll('/', '~1')
}

/**
 * Whether a key is left out of every schema before comparing.
 *
 * Vendor extensions (`x-...`) are always left out: they carry no validation meaning, by definition.
 *
 * @param side - The document being read.
 * @param key - A schema keyword.
 * @returns True when the keyword must not take part in the comparison.
 */
export function isIgnored (side: Side, key: string): boolean {
  return side.ignored.has(key) || key.startsWith('x-')
}

/**
 * Follow a local reference (`#/components/schemas/Task`) in a document.
 *
 * @param doc - The document the reference lives in.
 * @param ref - The reference.
 * @returns What it points at, or `undefined` when it is not local or points at nothing.
 */
export function resolveLocalRef (doc: JsonObject, ref: string): unknown {
  if (!ref.startsWith('#')) { return undefined }

  const path = ref.slice(1)
  if (path === '') { return doc }
  if (!path.startsWith('/')) { return undefined }

  let current: unknown = doc

  for (const raw of path.slice(1).split('/')) {
    let token: string
    try {
      token = decodeURIComponent(raw)
    } catch {
      return undefined // a malformed percent escape points at nothing
    }
    token = token.replaceAll('~1', '/').replaceAll('~0', '~')

    if (typeof current !== 'object' || current === null || !Object.hasOwn(current, token)) { return undefined }
    current = (current as Record<string, unknown>)[token]
  }

  return current
}

/** What following a chain of `$ref` ends with. */
export type Dereferenced =
  | { readonly node: JsonObject, readonly refs: readonly string[] }
  | { readonly problem: 'ref.unresolved' | 'ref.cycle', readonly ref: string }

/**
 * Follow `$ref` until something that is not a reference, detecting a chain that loops back on itself.
 *
 * A reference to a reference to a reference is legal, and a loop of them is not: without the guard it
 * would spin forever. Anything that is not an object comes back as an empty object, since a document
 * this engine cannot read says nothing at that place.
 *
 * @param doc - The document the references live in.
 * @param input - The node, possibly a `$ref`.
 * @returns The node it ends at (and every reference followed to get there), or what went wrong.
 */
export function deref (doc: JsonObject, input: unknown): Dereferenced {
  const seen = new Set<string>()
  let current: unknown = input

  while (isObject(current) && typeof current.$ref === 'string') {
    const target: string = current.$ref

    if (seen.has(target)) { return { problem: 'ref.cycle', ref: target } }
    seen.add(target)

    const resolved = resolveLocalRef(doc, target)
    if (!isObject(resolved)) { return { problem: 'ref.unresolved', ref: target } }

    current = resolved
  }

  return { node: isObject(current) ? current : {}, refs: [...seen] }
}

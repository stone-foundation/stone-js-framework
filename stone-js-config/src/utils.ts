/**
 * Internal, dependency-free helpers for the Config store.
 *
 * Replaces `lodash-es` (get/set/has) and `deepmerge` with small, auditable functions that:
 * - support dotted (`'a.b.c'`) and array (`['a','b']`) key paths;
 * - guard every write against prototype pollution (`__proto__`/`constructor`/`prototype`);
 * - preserve special objects (Date, Map, Set, RegExp, class instances) on merge/clone
 *   instead of flattening them to plain objects.
 */

/** Segment names that must never be written through (prototype pollution guard). */
const POLLUTION_KEYS = new Set<string>(['__proto__', 'constructor', 'prototype'])

/**
 * Normalize a key into path segments.
 *
 * @param key - A dotted string, an array of segments, or a single symbol/number/string.
 * @returns The path segments.
 */
export function toSegments (key: PropertyKey | PropertyKey[]): PropertyKey[] {
  if (Array.isArray(key)) { return key }
  if (typeof key === 'string' && (key.includes('.') || key.includes('['))) {
    // Support dotted and bracket notation: `a.b[0].c` and `a['b'][0]` → ['a','b','0','c'].
    return key
      .replace(/\[["']?([^"'\]]+)["']?\]/g, '.$1')
      .split('.')
      .filter((segment) => segment !== '')
  }
  return [key]
}

/**
 * Is the value a plain object (created from `{}`/`Object.create(null)`), not a special object?
 *
 * @param value - The value to test.
 * @returns True for plain objects only.
 */
export function isPlainObject (value: unknown): value is Record<PropertyKey, unknown> {
  if (value === null || typeof value !== 'object') { return false }
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

/**
 * Is the value object-like (any non-null object, including arrays and special objects)?
 *
 * @param value - The value to test.
 * @returns True for any non-null object.
 */
export function isObjectLike (value: unknown): value is object {
  return value !== null && typeof value === 'object'
}

/**
 * Copy a plain object or array, depth first, and give a cycle back to its own copy.
 *
 * `ancestors` holds the structures being copied on the way down to this one (not every structure
 * seen), so a shared sub-object is copied once per place it appears while a cycle ends where it
 * closes instead of recursing for ever.
 *
 * @param value - A plain object or an array.
 * @param ancestors - The sources being copied, each mapped to its copy.
 * @returns The copy.
 */
function copyStructure (value: unknown[] | Record<PropertyKey, unknown>, ancestors: Map<object, unknown>): unknown {
  const known = ancestors.get(value)
  if (known !== undefined) { return known }

  const out: any = Array.isArray(value) ? [] : {}
  ancestors.set(value, out)

  if (Array.isArray(value)) {
    value.forEach((item, index) => { out[index] = isStructure(item) ? copyStructure(item, ancestors) : item })
  } else {
    for (const key of Object.keys(value)) {
      if (POLLUTION_KEYS.has(key)) { continue }
      const item = value[key]
      out[key] = isStructure(item) ? copyStructure(item, ancestors) : item
    }
  }

  ancestors.delete(value)
  return out
}

/**
 * Is the value something `cloneValue` copies (an array or a plain object)?
 *
 * @param value - The value to test.
 * @returns True for arrays and plain objects.
 */
function isStructure (value: unknown): value is unknown[] | Record<PropertyKey, unknown> {
  return Array.isArray(value) || isPlainObject(value)
}

/**
 * Deep-clone plain objects and arrays; keep special objects (Date, Map, Set, class
 * instances, functions) and primitives by reference.
 *
 * A cycle made of plain objects and arrays is copied as a cycle.
 *
 * @param value - The value to clone.
 * @returns A structural clone.
 */
export function cloneValue<T> (value: T): T {
  return (isStructure(value) ? copyStructure(value, new Map()) : value) as T
}

/**
 * Read a value at a key path, returning a fallback when absent.
 *
 * @param obj - The source object.
 * @param key - The key path.
 * @param fallback - The value returned when the path is absent.
 * @returns The value or the fallback.
 */
export function getPath<T = unknown> (obj: unknown, key: PropertyKey | PropertyKey[], fallback?: T): T | undefined {
  let current: any = obj
  for (const seg of toSegments(key)) {
    if (current === null || current === undefined || typeof current !== 'object') { return fallback }
    current = current[seg]
  }
  return current === undefined ? fallback : current
}

/**
 * Does the object have an own value at the key path?
 *
 * @param obj - The source object.
 * @param key - The key path.
 * @returns True if every segment exists as an own property.
 */
export function hasPath (obj: unknown, key: PropertyKey | PropertyKey[]): boolean {
  let current: any = obj
  for (const seg of toSegments(key)) {
    if (current === null || current === undefined || typeof current !== 'object') { return false }
    if (!Object.prototype.hasOwnProperty.call(current, seg)) { return false }
    current = current[seg]
  }
  return true
}

/**
 * Write a value at a key path, creating intermediate plain objects, and refusing any
 * segment that would pollute the prototype chain.
 *
 * @param obj - The target object (mutated).
 * @param key - The key path.
 * @param value - The value to set.
 */
export function setPath (obj: object, key: PropertyKey | PropertyKey[], value: unknown): void {
  const segments = toSegments(key)
  let current: any = obj

  for (let i = 0; i < segments.length - 1; i++) {
    const seg = segments[i]
    if (typeof seg === 'string' && POLLUTION_KEYS.has(seg)) { return }
    if (current[seg] === null || current[seg] === undefined || typeof current[seg] !== 'object') {
      current[seg] = {}
    }
    current = current[seg]
  }

  const last = segments[segments.length - 1]
  if (typeof last === 'string' && POLLUTION_KEYS.has(last)) { return }
  current[last] = value
}

/**
 * Deep-merge two values. Plain objects merge recursively, arrays concatenate, and every
 * other value (Date, Map, Set, class instance, primitive) is replaced by the source
 * (cloned for plain structures, kept by reference otherwise). Pollution keys are skipped.
 *
 * What comes from `source` is always a copy, so the result never shares a plain object or an array
 * with it. What comes from `target` and is left untouched by the merge is shared with `target`.
 *
 * @param target - The base value.
 * @param source - The overriding value.
 * @returns The merged value.
 */
export function deepMerge<T> (target: T, source: unknown): T {
  if (Array.isArray(target) && Array.isArray(source)) {
    return [...target, ...cloneValue(source)] as unknown as T
  }

  if (isPlainObject(target) && isPlainObject(source)) {
    const out: Record<PropertyKey, unknown> = { ...target }
    for (const key of Object.keys(source)) {
      if (POLLUTION_KEYS.has(key)) { continue }
      const sourceValue = source[key]
      const targetValue = out[key]
      out[key] = (isPlainObject(targetValue) && isPlainObject(sourceValue)) || (Array.isArray(targetValue) && Array.isArray(sourceValue))
        ? deepMerge(targetValue, sourceValue)
        : cloneValue(sourceValue)
    }
    return out as unknown as T
  }

  return cloneValue(source) as T
}

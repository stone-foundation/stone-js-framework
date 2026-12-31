/**
 * The rules every head writer shares when it turns an attribute value into markup.
 *
 * `serializeHead` and `applyHeadToHtml` (an HTML string for the server), `applyHeadToDocument`
 * (the live document in the browser) and `HeadManager` (the nested heads they all start from) used
 * to each decide for themselves what a missing value is and what two heads that both name `class`
 * make of it. Deciding once, here, is what keeps the server and the client from drifting apart.
 *
 * This module is internal: the package entry point does not re-export it.
 */
import type { HeadContext } from './declarations'

/** A map of attributes for the `<html>` or `<body>` element. */
type AttributeMap = NonNullable<HeadContext['htmlAttributes']>

/** The characters HTML treats as whitespace between the tokens of a `class`. */
const CLASS_SEPARATOR = /[\t\n\f\r ]+/

/**
 * Whether a value stands for "no value". Such an attribute is left out, never written as the word
 * `undefined` or `null`. An empty string, `0` and `false` are values and are not unset.
 *
 * @param value - The attribute value.
 * @returns True for `undefined` and `null`.
 */
export function isUnset (value: unknown): value is undefined | null {
  return value === undefined || value === null
}

/** An object that says how it is written as a string, by something other than JavaScript's default. */
interface WithStringForm {
  toString: () => string
}

/**
 * Whether an object has a string form of its own: a `toString` other than the default one, or a
 * `Symbol.toPrimitive`. A `URL`, a `Date` or an array have one; a plain object, a class instance that
 * does not define one and an object with no prototype have none.
 *
 * @param value - The object.
 * @returns True when writing the object as a string gives more than `[object Object]`.
 */
function hasStringForm (value: object): value is WithStringForm {
  if (Symbol.toPrimitive in value) { return true }
  const toString: unknown = Reflect.get(value, 'toString')
  return typeof toString === 'function' && toString !== Object.prototype.toString
}

/**
 * An object that has a string form of its own, written as that string.
 *
 * @param value - The object, which `hasStringForm` accepted.
 * @returns Its string form.
 */
function writtenAs (value: WithStringForm): string {
  return String(value)
}

/**
 * Whether the application is running outside production, where a value the page left out is worth saying.
 *
 * Read from `process.env.NODE_ENV`, which a bundler replaces by its literal in a browser build. Where
 * nothing does and there is no `process` either (a page that loads this module as it is), there is
 * nobody to tell, and asking must not fail a render.
 *
 * @returns True outside production.
 */
function isDevelopment (): boolean {
  try {
    return process.env.NODE_ENV !== 'production'
  } catch {
    return false
  }
}

/**
 * Say, in development, that a value was left out of the page, so a head that is missing a tag is not a mystery.
 *
 * @param what - What the value is, for the message.
 */
function warnLeftOut (what: string): void {
  if (isDevelopment()) {
    console.warn(
      `[@stone-js/use-view] A head value was left out of the page: it is ${what}. ` +
      'Only strings, numbers, booleans and objects with a string form of their own (a URL, a Date) are written.'
    )
  }
}

/**
 * The string a value of a head descriptor is written as, or `undefined` when there is none to write.
 *
 * A missing value has no string. A string, a number or an object that has a string form of its own
 * (a `URL`, say) is that string. An object that has none would be written as JavaScript's default,
 * `[object Object]`, which no page means: it is the same as a missing value, so no attribute and no
 * text carries it, on the server and in the browser alike (and an object with no prototype, which
 * cannot be converted at all, no longer throws).
 *
 * A function is left out the same way, and never written as its source code: that text would publish
 * whatever the function names (a key, an internal address) in every page. In development the page
 * says so, because an object or a function in a head is a mistake the author wants to be told about.
 *
 * @param value - The value of the descriptor's field.
 * @returns The string to write, or `undefined` for none.
 */
export function stringFormOf (value: unknown): string | undefined {
  if (typeof value === 'function') {
    warnLeftOut(`the function ${value.name === '' ? '(anonymous)' : value.name}`)
    return undefined
  }
  if (typeof value === 'object') {
    if (value === null) { return undefined }
    if (hasStringForm(value)) { return writtenAs(value) }
    warnLeftOut('an object with no string form of its own')
    return undefined
  }
  // What is left is `undefined` (no value) or a primitive, and a primitive always has a string.
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ||
    typeof value === 'bigint' || typeof value === 'symbol'
    ? String(value)
    : undefined
}

/**
 * The text of an inline `<script>` or `<style>`: its content as a string, and nothing when it has none.
 *
 * @param content - The `content` of the descriptor.
 * @returns The text to write.
 */
export function headText (content: unknown): string {
  return stringFormOf(content) ?? ''
}

/**
 * What a `<meta>`, `<link>`, `<script>` or `<style>` attribute is written as.
 *
 * A missing value and `false` leave the attribute out, `true` writes it as a boolean attribute
 * (`<script async>`), anything else is its string (see {@link stringFormOf}: an object with no string
 * form of its own leaves the attribute out as well).
 *
 * @param value - The attribute value.
 * @returns `undefined` to leave the attribute out, `true` for a boolean attribute, or the string to write.
 */
export function headAttributeValue (value: unknown): string | true | undefined {
  if (isUnset(value) || value === false) { return undefined }
  return value === true ? true : stringFormOf(value)
}

/**
 * The value of a head element's attribute on a live element: the same as {@link headAttributeValue},
 * with a boolean attribute written as an empty value, which is how the DOM stores it.
 *
 * @param value - The attribute value.
 * @returns `undefined` to leave the attribute out, otherwise the string to set.
 */
export function liveAttributeValue (value: unknown): string | undefined {
  const written = headAttributeValue(value)
  return written === true ? '' : written
}

/**
 * Split a `class` value into its tokens.
 *
 * @param value - The `class` value.
 * @returns The non-empty tokens, in order, repeats included.
 */
export function splitClassTokens (value: string): string[] {
  return String(value).split(CLASS_SEPARATOR).filter(token => token !== '')
}

/**
 * Combine two `class` values: the tokens of the first, then the new ones of the second.
 *
 * @param first - The first `class` value.
 * @param second - The second `class` value.
 * @returns The tokens, each once, separated by a single space.
 */
export function joinClassValues (first: string, second: string): string {
  return [...new Set([...splitClassTokens(first), ...splitClassTokens(second)])].join(' ')
}

/**
 * Merge the attributes of a nested head onto the ones of the head around it.
 *
 * Names are matched case-insensitively. The nested value wins for every attribute except `class`,
 * whose tokens are combined (outer first, then inner, each token once, so the order is stable). An
 * attribute left without a value (`undefined` or `null`) is not an opinion and is dropped: the outer
 * value stays. An attribute on one side only is kept, and an overridden attribute keeps its place,
 * under the later spelling of its name. Two spellings of one name inside a single map are merged the
 * same way, the later one standing for the inner head.
 *
 * Neither argument is changed.
 *
 * @param outer - The attributes of the outer head.
 * @param inner - The attributes of the nested head.
 * @returns The merged attributes.
 */
export function mergeAttributeMaps (outer: AttributeMap | undefined, inner: AttributeMap): AttributeMap {
  const entries: Array<[string, string]> = []
  const position = new Map<string, number>()

  for (const [name, value] of [...Object.entries(outer ?? {}), ...Object.entries(inner)]) {
    if (isUnset(value)) { continue }

    const key = name.toLowerCase()
    const at = position.get(key)

    if (at === undefined) {
      position.set(key, entries.push([name, value]) - 1)
    } else {
      entries[at] = [name, key === 'class' ? joinClassValues(entries[at][1], value) : value]
    }
  }

  return Object.fromEntries(entries)
}

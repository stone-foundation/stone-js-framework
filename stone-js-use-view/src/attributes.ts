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

/**
 * What a `<meta>`, `<link>`, `<script>` or `<style>` attribute is written as.
 *
 * A missing value and `false` leave the attribute out, `true` writes it as a boolean attribute
 * (`<script async>`), anything else is its string.
 *
 * @param value - The attribute value.
 * @returns `undefined` to leave the attribute out, `true` for a boolean attribute, or the string to write.
 */
export function headAttributeValue (value: unknown): string | true | undefined {
  if (isUnset(value) || value === false) { return undefined }
  return value === true ? true : String(value)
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

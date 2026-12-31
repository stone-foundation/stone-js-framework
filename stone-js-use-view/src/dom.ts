/**
 * Framework-agnostic head application for the live DOM (CSR) and for an HTML string (SSR).
 *
 * The counterpart of {@link serializeHead}: where `serializeHead` builds a `<head>` fragment
 * for first render, these helpers reconcile a {@link HeadContext} against an already-live
 * document (client navigation) or splice it into a rendered HTML template (server response).
 *
 * Nothing here is React-specific — it uses only the standard DOM API and string operations —
 * so every Stone.js view engine (use-react today, use-vue next) shares the exact same head
 * behavior instead of re-implementing it. Elements Stone owns are tagged with
 * {@link STONE_HEAD_ATTR} so a client update only ever touches head nodes it created.
 */
import {
  HeadContext,
  MetaDescriptor,
  LinkDescriptor,
  StyleDescriptor,
  ScriptDescriptor
} from './declarations'
import { escapeHtml, serializeHead, sanitizeAttrName, serializeAttributes, replacePlaceholder } from './head'
import {
  isUnset,
  splitClassTokens,
  joinClassValues,
  liveAttributeValue,
  mergeAttributeMaps
} from './attributes'

/**
 * Marker attribute placed on every head element Stone.js manages, so client-side updates
 * only touch nodes Stone created (never the template's own tags).
 */
export const STONE_HEAD_ATTR = 'data-stone-head'

/**
 * Compute the effective document title from a head context, applying the title template.
 *
 * @param head - The head context.
 * @returns The resolved title, or `undefined` when no title is set.
 */
function resolveTitle (head: HeadContext): string | undefined {
  return head.titleTemplate !== undefined && head.title !== undefined
    ? head.titleTemplate.replace('%s', head.title)
    : head.title
}

/**
 * Bring one attribute of an element to a wanted value.
 *
 * @param el - The target element.
 * @param name - The attribute name.
 * @param wanted - The value to hold, or `undefined` for no such attribute.
 * @returns True when the element had to change.
 */
function syncAttribute (el: Element, name: string, wanted: string | undefined): boolean {
  const current = el.getAttribute(name)

  if (wanted === undefined) {
    if (current === null) { return false }
    el.removeAttribute(name)
    return true
  }

  if (current === wanted) { return false }
  el.setAttribute(name, wanted)
  return true
}

/**
 * Bring the attributes of a head element to the ones its descriptor names, by the same rules the
 * server serializes them with: names are sanitized the same way, a missing value and `false` mean no
 * attribute, `true` a boolean attribute, anything else its string. An element that already says it
 * is left untouched.
 *
 * @param el - The target element.
 * @param descriptor - The descriptor (`meta`, `link` or `script`) holding the attributes.
 * @param textKey - The key that is the element's text, not an attribute (`content` of a script).
 * @returns True when the element had to change.
 */
function syncAttributes (el: Element, descriptor: object, textKey?: string): boolean {
  let changed = false
  for (const [key, value] of Object.entries(descriptor)) {
    const name = sanitizeAttrName(key)
    if (name === '' || key === textKey) { continue }
    changed = syncAttribute(el, name, liveAttributeValue(value)) || changed
  }
  return changed
}

/**
 * The attributes a descriptor asks for, by lower-case name: the ones that have a value.
 *
 * @param descriptor - The descriptor holding the attributes.
 * @param textKey - The key that is the element's text, not an attribute.
 * @returns The attribute names and their values.
 */
function wantedAttributes (descriptor: object, textKey?: string): Map<string, string> {
  const wanted = new Map<string, string>()
  for (const [key, value] of Object.entries(descriptor)) {
    const name = sanitizeAttrName(key).toLowerCase()
    const written = liveAttributeValue(value)
    if (name !== '' && key !== textKey && written !== undefined) { wanted.set(name, written) }
  }
  return wanted
}

/**
 * The attributes an element carries, by lower-case name, other than the marker Stone.js adds.
 *
 * @param el - The element.
 * @returns The attribute names and their values.
 */
function attributesOf (el: Element): Map<string, string> {
  return new Map(Array.from(el.attributes).filter(a => a.name !== STONE_HEAD_ATTR).map(a => [a.name, a.value]))
}

/**
 * Whether an element carries exactly the attributes asked for (the marker apart).
 *
 * @param el - The element.
 * @param wanted - The attributes asked for.
 * @returns True when the element has these attributes and no other.
 */
function hasExactly (el: Element, wanted: Map<string, string>): boolean {
  const present = attributesOf(el)
  return present.size === wanted.size && [...wanted].every(([name, value]) => present.get(name) === value)
}

/**
 * Bring an element to exactly the attributes a descriptor asks for: those are set, every other
 * attribute (the marker apart) is removed. Only for an element Stone.js created itself, which holds
 * nothing but what an earlier descriptor gave it: the template's own elements are never given to it.
 *
 * @param el - The element.
 * @param descriptor - The descriptor holding the attributes.
 * @param textKey - The key that is the element's text, not an attribute.
 * @returns True when the element had to change.
 */
function replaceAttributes (el: Element, descriptor: object, textKey?: string): boolean {
  const wanted = wantedAttributes(descriptor, textKey)
  let changed = syncAttributes(el, descriptor, textKey)
  for (const name of attributesOf(el).keys()) {
    if (!wanted.has(name)) { el.removeAttribute(name); changed = true }
  }
  return changed
}

/**
 * Bring an element's text to a wanted content. A missing content is no text.
 *
 * Always through `textContent`, never `innerHTML`: the content is text and cannot become markup.
 *
 * @param el - The element.
 * @param content - The wanted content.
 * @returns True when the element had to change.
 */
function syncText (el: Element, content: unknown): boolean {
  const text = isUnset(content) ? '' : String(content)
  if (el.textContent === text) { return false }
  el.textContent = text
  return true
}

/**
 * Take over an element the server already wrote for a descriptor.
 *
 * A page rendered on the server arrives with its head in the markup, none of it marked. Applying the
 * same head again on the client would write each element a second time (and run an inline script a
 * second time). So an unmarked element in the head that has exactly the attributes and the text the
 * descriptor describes is marked as Stone.js' own and used, instead of adding a twin. An element that
 * differs in any attribute or in its text is not touched (the template's own tags stay theirs).
 *
 * @param document - The target document.
 * @param tag - The tag name.
 * @param wanted - The attributes the descriptor asks for.
 * @param text - The text the element holds.
 * @param taken - Elements an earlier descriptor of the same head already stands for.
 * @param marker - The value of the marker attribute to set.
 * @returns The element taken over, if any.
 */
function adoptServerRendered (
  document: Document,
  tag: string,
  wanted: Map<string, string>,
  text: string,
  taken: ReadonlySet<Element> = new Set(),
  marker: string = ''
): HTMLElement | undefined {
  const found = Array.from(document.head.querySelectorAll<HTMLElement>(`${tag}:not([${STONE_HEAD_ATTR}])`))
    .find(el => !taken.has(el) && hasExactly(el, wanted) && el.textContent === text)

  found?.setAttribute(STONE_HEAD_ATTR, marker)
  return found
}

/**
 * Find the `<meta>` element a descriptor stands for, by the identity the server dedupes by (see
 * `HeadManager.meta`):
 * - `charset`: one per document, whatever its value, and whoever wrote it (the template included);
 * - `name`, else `property`, else `http-equiv`: the element Stone.js made with that value;
 * - anything else that has an `itemprop`: the element whose attributes are the very same.
 *
 * @param document - The target document.
 * @param meta - The meta descriptor.
 * @returns `null` for a descriptor nothing identifies, otherwise the element found, or `undefined` for none yet.
 */
function findMeta (document: Document, meta: MetaDescriptor): HTMLMetaElement | undefined | null {
  if (typeof meta.charset === 'string') { return document.head.querySelector<HTMLMetaElement>('meta[charset]') ?? undefined }

  const managed = Array.from(document.head.querySelectorAll<HTMLMetaElement>(`meta[${STONE_HEAD_ATTR}]`))
  const key = (['name', 'property', 'http-equiv'] as const).find(attribute => typeof meta[attribute] === 'string')

  if (key !== undefined) { return managed.find(el => el.getAttribute(key) === meta[key]) }
  if (typeof meta.itemprop === 'string') { return managed.find(el => hasExactly(el, wantedAttributes(meta))) }

  return null
}

/**
 * Apply (create or update) a `<meta>` tag in the document head.
 *
 * Every field of the descriptor becomes an attribute, as the server writes them (`name`, `property`,
 * `charset`, `http-equiv`, `itemprop`, `content` and any other). A second head that names the same
 * element replaces it, attributes the new descriptor leaves out included. A `charset` is the
 * exception to "only Stone.js' own tags": a document has one, so if it already has one it is kept.
 *
 * @param document - The target document.
 * @param meta - The meta descriptor.
 */
export function applyMeta (document: Document, meta: MetaDescriptor): void {
  const existing = findMeta(document, meta)

  if (existing === null) { return }

  if (existing === undefined) {
    if (adoptServerRendered(document, 'meta', wantedAttributes(meta), '') !== undefined) { return }
    const el = document.createElement('meta')
    syncAttributes(el, meta)
    el.setAttribute(STONE_HEAD_ATTR, '')
    document.head.appendChild(el)
  } else if (existing.hasAttribute(STONE_HEAD_ATTR)) {
    replaceAttributes(existing, meta)
  }
}

/**
 * Apply (create or update) a `<link>` tag in the document head.
 *
 * The link Stone.js made for the same `rel` and `href` is updated in place, attributes the new
 * descriptor leaves out removed. A link of the template is never touched.
 *
 * @param document - The target document.
 * @param link - The link descriptor.
 */
export function applyLink (document: Document, link: LinkDescriptor): void {
  const existing = Array.from(document.head.querySelectorAll<HTMLLinkElement>(`link[${STONE_HEAD_ATTR}]`))
    .find(el => el.getAttribute('rel') === String(link.rel) && el.getAttribute('href') === String(link.href))

  if (existing !== undefined) {
    replaceAttributes(existing, link)
  } else if (adoptServerRendered(document, 'link', wantedAttributes(link), '') === undefined) {
    const el = document.createElement('link')
    syncAttributes(el, link)
    el.setAttribute(STONE_HEAD_ATTR, '')
    document.head.appendChild(el)
  }
}

/**
 * Find the `<script>` element Stone.js made for a descriptor.
 *
 * A script with a `src` is the one with that `src`. An inline script is identified by its
 * attributes (everything but its content), so a changed content updates the same element instead of
 * adding another. When a head holds several inline scripts of one shape, each takes the next element
 * of that shape that no earlier one of the same head has taken: they keep their order from one head
 * to the next.
 *
 * @param document - The target document.
 * @param script - The script descriptor.
 * @param taken - The elements an earlier descriptor of the same head already stands for.
 * @returns The element found, if any.
 */
function findScript (document: Document, script: ScriptDescriptor, taken: ReadonlySet<Element>): HTMLScriptElement | undefined {
  const wanted = wantedAttributes(script, 'content')
  const text = isUnset(script.content) ? '' : String(script.content)

  const managed = isUnset(script.src)
    // `data-stone-head=""` is what scripts carry; JSON-LD blocks carry `"true"` and are not scripts of the head.
    ? Array.from(document.head.querySelectorAll<HTMLScriptElement>(`script[${STONE_HEAD_ATTR}=""]:not([src])`))
      .find(el => !taken.has(el) && hasExactly(el, wanted))
    : Array.from(document.head.querySelectorAll<HTMLScriptElement>(`script[${STONE_HEAD_ATTR}]`))
      .find(el => el.getAttribute('src') === String(script.src))

  return managed ?? adoptServerRendered(document, 'script', wanted, text, taken) as HTMLScriptElement | undefined
}

/**
 * Apply one script descriptor, recording the element it stands for.
 *
 * @param document - The target document.
 * @param script - The script descriptor.
 * @param taken - The elements the descriptors of the same head already stand for (added to).
 */
function applyScriptOnce (document: Document, script: ScriptDescriptor, taken: Set<Element>): void {
  const existing = findScript(document, script, taken)

  if (existing !== undefined) {
    taken.add(existing)
    replaceAttributes(existing, script, 'content')
    syncText(existing, script.content)
    return
  }

  // The text goes in before the element reaches the document: a browser runs an inline script when
  // it is inserted, and it must find its code there.
  const el = document.createElement('script')
  syncAttributes(el, script, 'content')
  syncText(el, script.content)
  el.setAttribute(STONE_HEAD_ATTR, '')
  document.head.appendChild(el)
  taken.add(el)
}

/**
 * Apply (create or update) a `<script>` tag in the document head.
 *
 * The `content` of the descriptor is the text of the script (as the server writes it), set with
 * `textContent`. A script with no `type`, or a JavaScript one, is **run by the browser when it is
 * inserted**: the content is code the application wrote in its own head, exactly as on the server.
 * A data type such as `application/ld+json` stays inert. A script that is already in the document is
 * not run again when its text changes.
 *
 * @param document - The target document.
 * @param script - The script descriptor.
 */
export function applyScript (document: Document, script: ScriptDescriptor): void {
  applyScriptOnce(document, script, new Set())
}

/**
 * Apply an inline `<style>` tag in the document head (deduplicated by content).
 *
 * Every attribute of the descriptor is written (`type`, `media`, `nonce`, `id` and any other), named
 * and valued as the server writes them. A style Stone.js already made with the same content is
 * updated in place, attributes the new descriptor leaves out removed.
 *
 * @param document - The target document.
 * @param style - The style descriptor.
 */
export function applyStyle (document: Document, style: StyleDescriptor): void {
  const text = isUnset(style.content) ? '' : String(style.content)
  const existing = Array.from(document.head.querySelectorAll<HTMLStyleElement>(`style[${STONE_HEAD_ATTR}]`))
    .find(s => s.textContent === text)

  if (existing !== undefined) {
    replaceAttributes(existing, style, 'content')
  } else if (adoptServerRendered(document, 'style', wantedAttributes(style, 'content'), text) === undefined) {
    const el = document.createElement('style')
    syncAttributes(el, style, 'content')
    syncText(el, text)
    el.setAttribute(STONE_HEAD_ATTR, '')
    document.head.appendChild(el)
  }
}

/**
 * Apply the `<base>` of a head: one per document, as the server writes it (`href`, and `target` when
 * there is one). Nothing is written without an `href`. A `<base>` of the template is left alone, as a
 * `charset` is: the document keeps the one it has, unless it is exactly what the head describes, in
 * which case Stone.js takes it over so a later head can update it. The one Stone.js made is updated
 * in place, a `target` the new base leaves out removed.
 *
 * @param document - The target document.
 * @param base - The base of the head.
 */
function applyBase (document: Document, base: NonNullable<HeadContext['base']>): void {
  if (base.href === undefined) { return }

  const existing = document.head.querySelector<HTMLBaseElement>('base')

  if (existing === null) {
    const el = document.createElement('base')
    syncAttributes(el, base)
    el.setAttribute(STONE_HEAD_ATTR, '')
    document.head.appendChild(el)
  } else if (existing.hasAttribute(STONE_HEAD_ATTR)) {
    replaceAttributes(existing, base)
  } else if (hasExactly(existing, wantedAttributes(base))) {
    existing.setAttribute(STONE_HEAD_ATTR, '')
  }
}

/**
 * Add a JSON-LD structured-data block to the document head, once: a block already there with the
 * same content is not added again, so applying a head on every navigation does not pile them up.
 *
 * @param document - The target document.
 * @param data - The JSON-LD object.
 */
export function applyJsonLd (document: Document, data: Record<string, unknown>): void {
  const json = JSON.stringify(data)
  // The server writes `<` as `\u003C` in a block, so a block it wrote (and that was taken over) holds that text.
  const served = json.replaceAll('<', String.raw`\u003C`)
  const present = Array.from(document.head.querySelectorAll(`script[type="application/ld+json"][${STONE_HEAD_ATTR}="true"]`))

  if (present.some(el => el.textContent === json || el.textContent === served)) { return }
  if (adoptServerRendered(document, 'script', new Map([['type', 'application/ld+json']]), served, new Set(), 'true') !== undefined) { return }

  const script = document.createElement('script')
  script.setAttribute('type', 'application/ld+json')
  script.setAttribute(STONE_HEAD_ATTR, 'true')
  script.textContent = json
  document.head.appendChild(script)
}

/**
 * Where the `class` tokens Stone.js added to an element are remembered, so the next head can take
 * back what the previous one added without touching a token the template already had.
 *
 * It lives behind a registered symbol rather than in this module's own scope: a bundle that carries
 * two copies of this package would otherwise keep two separate lists, and the second copy would
 * never know what the first one added.
 */
const ADDED_CLASS_TOKENS = Symbol.for('@stone-js/use-view:added-class-tokens')

/**
 * @returns The tokens Stone.js added to each element's `class`, by element.
 */
function addedClassTokens (): WeakMap<Element, string[]> {
  const registry = globalThis as unknown as Record<symbol, WeakMap<Element, string[]> | undefined>
  const existing = registry[ADDED_CLASS_TOKENS]
  if (existing !== undefined) { return existing }

  const created = new WeakMap<Element, string[]>()
  registry[ADDED_CLASS_TOKENS] = created
  return created
}

/**
 * Make an element's `class` carry the tokens of a head, on top of the ones it already has.
 *
 * Tokens a previous head added and this one no longer names are removed; every other token the
 * element has (the template's own) stays, and a token already there is not written again, so an
 * unchanged head changes nothing. The first time Stone.js writes to an element, a token it finds
 * already there counts as added by the head: that is what a server-rendered page looks like, where
 * the server has already merged the head into the markup.
 *
 * @param element - The target element.
 * @param value - The head's `class` value.
 */
function applyClassTokens (element: Element, value: string): void {
  const wanted = splitClassTokens(value)
  const added = addedClassTokens()
  const previous = added.get(element)
  const live = new Set(element.classList)

  const stale = (previous ?? []).filter(token => live.has(token) && !wanted.includes(token))
  const missing = wanted.filter(token => !live.has(token))

  if (stale.length > 0) { element.classList.remove(...stale) }
  if (missing.length > 0) { element.classList.add(...missing) }

  added.set(element, wanted.filter(token => previous === undefined || previous.includes(token) || !live.has(token)))
}

/**
 * Apply an attribute map to an element (used for `<html>` / `<body>` attributes).
 *
 * The same rules as the server's merge of the head into the template, on the live element:
 * - an attribute whose value is `undefined` or `null` is left out: the element keeps its own;
 * - `class` adds its tokens to the element's, the template's first, each token once. A later call
 *   that names `class` takes back the tokens the earlier one added and adds its own, so a
 *   navigation does not pile classes up, and a token the element had before stays;
 * - any other attribute is set, the last value winning for a name (case-insensitive).
 *
 * A call that does not name `class` leaves the element's `class` alone, tokens added earlier
 * included.
 *
 * @param element - The target element (no-op when null).
 * @param attributes - The attribute map (no-op when undefined).
 */
export function applyElementAttributes (element: Element | null, attributes?: HeadContext['htmlAttributes']): void {
  if (element === null || attributes === undefined) { return }

  for (const [name, value] of Object.entries(mergeAttributeMaps(undefined, attributes))) {
    if (name.toLowerCase() === 'class') {
      applyClassTokens(element, String(value))
    } else {
      element.setAttribute(name, String(value))
    }
  }
}

/**
 * Reconcile a {@link HeadContext} against the live document head (client-side rendering).
 *
 * Title, description, metas, links, styles, scripts, JSON-LD and `<html>`/`<body>` attributes
 * are all applied. Existing Stone-managed nodes are updated in place; new ones are created and
 * tagged with {@link STONE_HEAD_ATTR}.
 *
 * @param document - The target document.
 * @param head - The head context to apply.
 */
export function applyHeadToDocument (document: Document, head: HeadContext): void {
  const title = resolveTitle(head)
  if (typeof title === 'string' && document.title !== title) { document.title = title }

  const metas = [...(head.metas ?? [])]
  if (typeof head.description === 'string') {
    metas.push({ name: 'description', content: head.description })
  }

  if (head.base !== undefined) { applyBase(document, head.base) }
  metas.forEach(v => applyMeta(document, v))
  head.links?.forEach(v => applyLink(document, v))
  head.styles?.forEach(v => applyStyle(document, v))
  const taken = new Set<Element>()
  head.scripts?.forEach(v => applyScriptOnce(document, v, taken))
  head.jsonLd?.forEach(v => applyJsonLd(document, v))

  applyElementAttributes(document.documentElement, head.htmlAttributes)
  if (document.body !== null) { applyElementAttributes(document.body, head.bodyAttributes) }
}

/**
 * One attribute found on an opening tag of the template, with the exact span it occupies in the
 * source so it can be replaced or removed without touching the rest of the tag.
 */
interface TemplateAttribute {
  /** The name as written in the template. */
  name: string
  /** The value as written (still HTML-escaped, quotes removed); empty when the attribute has none. */
  value: string
  /** Offset of the first character of the attribute in the document. */
  start: number
  /** Offset just after the last character of the attribute in the document. */
  end: number
}

/** The opening tag of an element of the template, as located by {@link parseOpeningTag}. */
interface OpeningTag {
  /** Offset just after the tag name, where the attributes begin. */
  attributesStart: number
  /** Offset of the closing `>`. */
  end: number
  /** The attributes, in source order. */
  attributes: TemplateAttribute[]
}

/** One text replacement over the document. */
interface Splice {
  start: number
  end: number
  text: string
}

/** Where an opening tag begins: the tag name followed by whitespace, `/` or `>` (so `<html-x` is not `<html`). */
const OPENING_TAG: Record<'html' | 'body', RegExp> = {
  html: /<html(?=[\t\n\f\r />])/i,
  body: /<body(?=[\t\n\f\r />])/i
}

/** The characters HTML treats as whitespace between the parts of a tag. */
const isSpace = (char: string | undefined): boolean => char === ' ' || char === '\t' || char === '\n' || char === '\f' || char === '\r'

/**
 * The offset of the first character at or after `from` that is not whitespace.
 *
 * @param html - The HTML string.
 * @param from - Where to start.
 * @returns The offset (the end of the string when only whitespace is left).
 */
function skipSpaces (html: string, from: number): number {
  let at = from
  while (isSpace(html[at])) { at++ }
  return at
}

/**
 * The offset where an attribute name ends: at whitespace, `/`, `>` or `=`, or at the end of the string.
 *
 * @param html - The HTML string.
 * @param from - Where to start, after the first character of the name.
 * @returns The offset just after the name.
 */
function endOfAttributeName (html: string, from: number): number {
  let at = from
  while (at < html.length && !isSpace(html[at]) && html[at] !== '/' && html[at] !== '>' && html[at] !== '=') { at++ }
  return at
}

/**
 * Read the value that may follow an attribute name: after an `=` (whitespace allowed on both sides),
 * double-quoted, single-quoted or unquoted. An attribute with no `=` has no value and ends with its name.
 *
 * @param html - The HTML string.
 * @param nameEnd - The offset just after the attribute name.
 * @returns The value as written and the offset just after the attribute, or `undefined` for a quote that never closes.
 */
function readAttributeValue (html: string, nameEnd: number): { value: string, end: number } | undefined {
  const equals = skipSpaces(html, nameEnd)
  if (html[equals] !== '=') { return { value: '', end: nameEnd } }

  const cursor = skipSpaces(html, equals + 1)
  const quote = html[cursor]

  if (quote === '"' || quote === "'") {
    const close = html.indexOf(quote, cursor + 1)
    return close === -1 ? undefined : { value: html.slice(cursor + 1, close), end: close + 1 }
  }

  let end = cursor
  while (end < html.length && !isSpace(html[end]) && html[end] !== '>') { end++ }
  return { value: html.slice(cursor, end), end }
}

/**
 * Read the attribute that begins at an offset of an opening tag.
 *
 * @param html - The HTML string.
 * @param start - The offset of the first character of the attribute.
 * @returns The attribute, or `undefined` when its value opens a quote that never closes.
 */
function readAttribute (html: string, start: number): TemplateAttribute | undefined {
  // The first character of the name is taken whatever it is, so a stray `=` starts a name as it does in a browser.
  const nameEnd = endOfAttributeName(html, start + 1)
  const read = readAttributeValue(html, nameEnd)
  return read === undefined ? undefined : { name: html.slice(start, nameEnd), value: read.value, start, end: read.end }
}

/**
 * Locate the first opening tag of an element in an HTML string and read its attributes.
 *
 * The scan follows the HTML tokenizer's rules for an opening tag: an attribute value may be
 * double-quoted, single-quoted or unquoted, `=` may be surrounded by whitespace, and a `>` inside a
 * quoted value does not end the tag. It is a single left-to-right pass over the characters (no
 * pattern with nested repetition, no backtracking), so a large or hostile template costs time
 * proportional to its length, the same standard as the `<title>` replacement.
 *
 * @param html - The HTML string.
 * @param tag - The element to find.
 * @returns The opening tag, or `undefined` when there is none or it never closes.
 */
function parseOpeningTag (html: string, tag: 'html' | 'body'): OpeningTag | undefined {
  const found = OPENING_TAG[tag].exec(html)
  if (found === null) { return undefined }

  const attributesStart = found.index + tag.length + 1
  const attributes: TemplateAttribute[] = []
  let at = attributesStart

  while (at < html.length) {
    const char = html[at]
    if (char === '>') { return { attributesStart, end: at, attributes } }
    if (isSpace(char) || char === '/') { at++; continue }

    const attribute = readAttribute(html, at)
    if (attribute === undefined) { return undefined }

    attributes.push(attribute)
    at = attribute.end
  }

  return undefined
}

/**
 * Serialize one attribute the way {@link serializeAttributes} does (same name sanitizing, same
 * escaping, same rendering of any value), without its leading space.
 *
 * @param name - The attribute name.
 * @param value - The attribute value.
 * @returns The serialized attribute, or an empty string when the name is not safe to write.
 */
function serializeAttribute (name: string, value: string): string {
  return serializeAttributes(Object.fromEntries([[name, value]])).trimStart()
}

/**
 * Merge a head `class` value into the `class` the template already carries.
 *
 * The template's tokens come first, then the head's, each token once. Template tokens are already
 * HTML source and are kept as written (only a `"` is escaped, since the result is double-quoted);
 * head tokens go through {@link escapeHtml}.
 *
 * @param attribute - The template's `class` attribute.
 * @param headValue - The head's `class` value.
 * @returns The replacement attribute, or `undefined` when the head adds no token (so the template's own text stays).
 */
function mergeClass (attribute: TemplateAttribute, headValue: string): string | undefined {
  const tokens = new Set(splitClassTokens(attribute.value).map(t => t.replaceAll('"', '&quot;')))
  const known = tokens.size

  for (const token of splitClassTokens(headValue)) { tokens.add(escapeHtml(token)) }

  return tokens.size === known ? undefined : `${attribute.name}="${[...tokens].join(' ')}"`
}

/**
 * The attributes a head asks to write on an element, by lower-case name, each with the spelling it was
 * given. A value that is missing (`undefined` or `null`) is not written, so the template's own stays;
 * two spellings of `class` are joined, the later one's tokens after the earlier one's.
 *
 * @param attributes - The head's attribute map.
 * @returns The name as spelled and the value, by lower-case name.
 */
function wantedElementAttributes (attributes: NonNullable<HeadContext['htmlAttributes']>): Map<string, [string, string]> {
  const wanted = new Map<string, [string, string]>()

  for (const [name, value] of Object.entries(attributes)) {
    const key = sanitizeAttrName(name).toLowerCase()
    if (key === '' || isUnset(value)) { continue }

    const earlier = wanted.get(key)
    wanted.set(key, [name, key === 'class' && earlier !== undefined ? joinClassValues(earlier[1], value) : value])
  }

  return wanted
}

/**
 * Group the attributes of an opening tag by lower-case name, in source order.
 *
 * @param attributes - The attributes of the tag.
 * @returns The attributes that share a name, by that name.
 */
function groupByName (attributes: TemplateAttribute[]): Map<string, TemplateAttribute[]> {
  const present = new Map<string, TemplateAttribute[]>()

  for (const attribute of attributes) {
    const key = attribute.name.toLowerCase()
    const same = present.get(key)
    if (same === undefined) { present.set(key, [attribute]) } else { same.push(attribute) }
  }

  return present
}

/**
 * The text replacement that removes an attribute the template repeats, with the space before it.
 *
 * @param html - The HTML string.
 * @param repeat - The repeated attribute.
 * @returns The replacement.
 */
function removalOf (html: string, repeat: TemplateAttribute): Splice {
  let start = repeat.start
  while (isSpace(html[start - 1])) { start-- }
  return { start, end: repeat.end, text: '' }
}

/**
 * Decide what the head changes in the opening tag: which attributes of the template are replaced or
 * removed, and which ones the template does not have and are added.
 *
 * @param html - The HTML string.
 * @param wanted - The attributes the head asks for.
 * @param present - The attributes of the template's tag, by lower-case name.
 * @returns The replacements over the tag and the attributes to add at its end.
 */
function planElementEdits (
  html: string,
  wanted: Map<string, [string, string]>,
  present: Map<string, TemplateAttribute[]>
): { splices: Splice[], added: Array<[string, string]> } {
  const splices: Splice[] = []
  const added: Array<[string, string]> = []

  for (const [key, [name, value]] of wanted) {
    const [first, ...repeats] = present.get(key) ?? []
    if (first === undefined) { added.push([name, value]); continue }

    const text = key === 'class' ? mergeClass(first, value) : serializeAttribute(name, value)
    if (text !== undefined) { splices.push({ start: first.start, end: first.end, text }) }

    // A name the template repeats is invalid and ignored after its first use: remove the repeats.
    for (const repeat of repeats) { splices.push(removalOf(html, repeat)) }
  }

  return { splices, added }
}

/**
 * Write the planned edits into the HTML string: the replacements in source order, then the added
 * attributes at the end of the opening tag.
 *
 * @param html - The HTML string.
 * @param open - The opening tag the edits are for.
 * @param edits - The replacements and the attributes to add.
 * @returns The HTML string with the tag edited.
 */
function writeElementEdits (html: string, open: OpeningTag, edits: ReturnType<typeof planElementEdits>): string {
  let out = ''
  let cursor = 0

  for (const splice of edits.splices.sort((a, b) => a.start - b.start)) {
    out += html.slice(cursor, splice.start) + splice.text
    cursor = splice.end
  }

  return out + html.slice(cursor, open.end) + serializeAttributes(Object.fromEntries(edits.added)) + html.slice(open.end)
}

/**
 * Write an attribute map onto the first opening tag of an element in an HTML string.
 *
 * Attributes are merged by name (case-insensitive) rather than appended, so the document never
 * carries a name twice (browsers keep the first, which would be the template's, not the page's):
 * - an attribute the head names replaces the template's value in place;
 * - `class` is the exception and merges, template tokens first, each token once;
 * - attributes only the template has are left as written;
 * - attributes only the head has are added at the end of the tag, exactly as {@link serializeAttributes} writes them.
 *
 * A template that does not clash with the head gets the same bytes it always did. Anything but the
 * attributes involved (quoting style, spacing, line breaks) is left as written.
 *
 * @param html - The HTML string.
 * @param tag - The element to write on.
 * @param attributes - The attribute map to write (nothing happens when absent or empty).
 * @returns The HTML string, unchanged when the element is absent or its tag is malformed.
 */
function mergeElementAttributes (html: string, tag: 'html' | 'body', attributes: HeadContext['htmlAttributes']): string {
  if (attributes === undefined) { return html }

  const wanted = wantedElementAttributes(attributes)
  if (wanted.size === 0) { return html }

  const open = parseOpeningTag(html, tag)
  if (open === undefined) { return html }

  return writeElementEdits(html, open, planElementEdits(html, wanted, groupByName(open.attributes)))
}

/**
 * Splice a {@link HeadContext} into a rendered HTML string (server-side rendering).
 *
 * The `<title>` is replaced in place; everything else is rendered by the agnostic
 * {@link serializeHead} (which escapes attribute names/values) and injected at the
 * `<!--app-head-->` placeholder. Optional `<html>`/`<body>` attributes are merged into the
 * template's own by name: a head value replaces the template's for the same attribute, `class`
 * tokens are combined, and the rest of the tag is kept as written (so a template that already says
 * `<html lang="en">` and a page that says `lang: 'fr'` give `<html lang="fr">`, not two `lang`s).
 * All replacements use literal replacers so content containing `$&`/`$'`/`$1` is inserted
 * verbatim rather than interpreted as a `String.replace` pattern.
 *
 * @param head - The head context to apply.
 * @param html - The HTML template/string to inject into.
 * @returns The HTML string with the head applied.
 */
export function applyHeadToHtml (head: HeadContext, html: string): string {
  if (html === undefined || html === null || html === '') { return html }
  if (head === undefined || head === null || Object.keys(head).length === 0) { return html }

  const title = resolveTitle(head)
  if (typeof title === 'string') {
    // Linear, backtracking-free match ([^<]* instead of .*?) so a large/adversarial template
    // cannot trigger super-linear (ReDoS) scanning. Title text never legitimately contains '<'.
    html = html.replace(/<title>[^<]*<\/title>/i, () => `<title>${escapeHtml(title)}</title>`)
  }

  // Title is handled above; exclude it (and html/body attrs) so serializeHead does not duplicate it.
  const { title: _t, titleTemplate: _tt, htmlAttributes, bodyAttributes, ...rest } = head

  // Merge the element attributes before the head is injected, so text the head carries (an inline
  // script that mentions `<body>`, say) can never be mistaken for the document's own tags.
  html = mergeElementAttributes(html, 'html', htmlAttributes)
  html = mergeElementAttributes(html, 'body', bodyAttributes)

  const headString = serializeHead(rest).concat('\n<!--app-head-->')
  return replacePlaceholder(html, '<!--app-head-->', headString)
}

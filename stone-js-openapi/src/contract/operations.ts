import { byCodePoint, deref, escapeToken, isObject, JsonObject, Side } from './json'

/** The HTTP methods an OpenAPI path item can carry an operation for. */
const METHODS: readonly string[] = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace']

/** Headers an OpenAPI document must not declare as parameters: the specification says to ignore them. */
const RESERVED_HEADERS: ReadonlySet<string> = new Set(['accept', 'content-type', 'authorization'])

/** A success status, or a success range. */
const SUCCESS = /^2(?:\d\d|XX)$/

/** One parameter, in a place. */
export interface ParameterView {
  readonly required: boolean
  readonly schema: unknown
}

/** A set of media types, each with the schema it carries (when it carries one). */
export type MediaView = ReadonlyMap<string, unknown>

/** A request body. */
export interface BodyView {
  readonly required: boolean
  readonly media: MediaView
}

/** One operation, as the engine reads it from either document. */
export interface OperationView {
  readonly key: string
  readonly operationId?: string
  /** Keyed by `<in>:<name>`; header names in lower case. */
  readonly parameters: ReadonlyMap<string, ParameterView>
  readonly body?: BodyView
  /** Success responses only, keyed by status (`200`, `2XX`). */
  readonly responses: ReadonlyMap<string, MediaView>
  /** Whether the operation declares a `default` response. */
  readonly fallback: boolean
}

/** Something that could not be read because a reference led nowhere. */
export interface Notice {
  readonly operation: string
  readonly pointer: string
  readonly code: 'ref.unresolved' | 'ref.cycle'
  readonly ref: string
}

/**
 * Write a path the one way, so two spellings of the same route meet.
 *
 * A router writes `/tasks/:id`, a contract writes `/tasks/{id}`.
 *
 * @param path - A path, as written.
 * @returns The path with `{name}` segments.
 */
export function normalisePath (path: string): string {
  return path.replace(/(^|\/):([A-Za-z_]\w*)(?=\/|$)/g, '$1{$2}')
}

/**
 * Write a media type the one way: lower case, without its parameters (`; charset=utf-8`).
 *
 * @param type - A media type, as written.
 * @returns The normalised media type.
 */
function normaliseMedia (type: string): string {
  return type.split(';')[0].trim().toLowerCase()
}

/**
 * Read the media types of a `content` object.
 *
 * @param content - The `content` object.
 * @returns Each media type with its schema.
 */
function mediaOf (content: unknown): MediaView {
  const media = new Map<string, unknown>()

  if (isObject(content)) {
    for (const [type, entry] of Object.entries(content)) {
      media.set(normaliseMedia(type), isObject(entry) ? entry.schema : undefined)
    }
  }

  return media
}

/**
 * Read the parameters of a path item or an operation, following references.
 *
 * @param side - The document.
 * @param list - The `parameters` array.
 * @param operation - The operation they belong to, for a notice.
 * @param notices - Where to say a reference led nowhere.
 * @param into - The parameters read so far. A later one replaces an earlier one of the same name and place.
 */
function readParameters (
  side: Side,
  list: unknown,
  operation: string,
  notices: Notice[],
  into: Map<string, ParameterView>
): void {
  if (!Array.isArray(list)) { return }

  for (const entry of list) {
    const resolved = deref(side.doc, entry)

    if ('problem' in resolved) {
      notices.push({ operation, pointer: `/parameters/${escapeToken(resolved.ref)}`, code: resolved.problem, ref: resolved.ref })
      continue
    }

    const { name, in: place } = resolved.node
    if (typeof name !== 'string' || typeof place !== 'string') { continue }

    const lower = name.toLowerCase()
    if (place === 'header' && RESERVED_HEADERS.has(lower)) { continue }

    // A path parameter is always required, and a header name is case-insensitive.
    into.set(`${place}:${place === 'header' ? lower : name}`, {
      required: place === 'path' || resolved.node.required === true,
      schema: resolved.node.schema
    })
  }
}

/**
 * Read one operation.
 *
 * @param side - The document.
 * @param key - The operation key.
 * @param item - The path item it belongs to.
 * @param node - The operation object.
 * @param notices - Where to say a reference led nowhere.
 * @returns The operation.
 */
function readOperation (side: Side, key: string, item: JsonObject, node: JsonObject, notices: Notice[]): OperationView {
  // The operation's own parameters replace the path item's when they name the same thing.
  const parameters = new Map<string, ParameterView>()
  readParameters(side, item.parameters, key, notices, parameters)
  readParameters(side, node.parameters, key, notices, parameters)

  let body: BodyView | undefined
  if (node.requestBody !== undefined) {
    const resolved = deref(side.doc, node.requestBody)

    if ('problem' in resolved) {
      notices.push({ operation: key, pointer: '/requestBody', code: resolved.problem, ref: resolved.ref })
    } else {
      body = { required: resolved.node.required === true, media: mediaOf(resolved.node.content) }
    }
  }

  const responses = new Map<string, MediaView>()
  const declared = isObject(node.responses) ? node.responses : {}

  for (const [status, entry] of Object.entries(declared)) {
    const normalised = status.trim().toUpperCase()
    if (!SUCCESS.test(normalised)) { continue }

    const resolved = deref(side.doc, entry)

    if ('problem' in resolved) {
      notices.push({ operation: key, pointer: `/responses/${normalised}`, code: resolved.problem, ref: resolved.ref })
    } else {
      responses.set(normalised, mediaOf(resolved.node.content))
    }
  }

  return {
    key,
    ...(typeof node.operationId === 'string' ? { operationId: node.operationId } : {}),
    parameters,
    ...(body === undefined ? {} : { body }),
    responses,
    fallback: Object.hasOwn(declared, 'default')
  }
}

/**
 * Read every operation of a document, keyed by `METHOD /path`.
 *
 * Well-formed documents are assumed, and what cannot be read is left out: a document this engine
 * cannot read says nothing at that place, and a reference that leads nowhere is reported as a notice.
 *
 * @param side - The document.
 * @returns The operations, and what could not be followed.
 */
export function readOperations (side: Side): { operations: Map<string, OperationView>, notices: Notice[] } {
  const operations = new Map<string, OperationView>()
  const notices: Notice[] = []
  const paths = isObject(side.doc.paths) ? side.doc.paths : {}

  for (const [written, entry] of Object.entries(paths)) {
    const path = normalisePath(written)
    const resolved = deref(side.doc, entry)

    if ('problem' in resolved) {
      notices.push({ operation: `* ${path}`, pointer: '', code: resolved.problem, ref: resolved.ref })
      continue
    }

    for (const method of METHODS) {
      const node = resolved.node[method]
      if (!isObject(node)) { continue }

      const key = `${method.toUpperCase()} ${path}`
      operations.set(key, readOperation(side, key, resolved.node, node, notices))
    }
  }

  return { operations, notices }
}

/**
 * Pair what two documents declare under keys that may be spelled differently.
 *
 * Equal keys pair first; then a key that covers another (`*` or a range) pairs with the first one it
 * covers. What is left over belongs to one document only.
 *
 * @param contract - The contract's keys.
 * @param derived - The derived document's keys.
 * @param covers - Whether one key covers another (`*\/*` covers `application/json`, `2XX` covers `200`).
 * @returns The pairs, and the keys left on each side, all sorted.
 */
export function pairKeys (
  contract: Iterable<string>,
  derived: Iterable<string>,
  covers: (pattern: string, key: string) => boolean
): { pairs: Array<readonly [string, string]>, contractOnly: string[], derivedOnly: string[] } {
  const restContract = new Set([...contract].sort(byCodePoint))
  const restDerived = new Set([...derived].sort(byCodePoint))
  const pairs: Array<readonly [string, string]> = []

  for (const key of restContract) {
    if (restDerived.has(key)) {
      pairs.push([key, key])
      restContract.delete(key)
      restDerived.delete(key)
    }
  }

  for (const key of restContract) {
    const other = [...restDerived].find((candidate) => covers(key, candidate) || covers(candidate, key))
    if (other !== undefined) {
      pairs.push([key, other])
      restContract.delete(key)
      restDerived.delete(other)
    }
  }

  return { pairs, contractOnly: [...restContract], derivedOnly: [...restDerived] }
}

/**
 * Whether a media type pattern covers a media type.
 *
 * @param pattern - A media type, possibly `*\/*` or `application/*`.
 * @param type - A media type.
 * @returns True when the pattern covers it.
 */
export function coversMedia (pattern: string, type: string): boolean {
  return pattern === '*/*' || (pattern.endsWith('/*') && type.startsWith(pattern.slice(0, -1)))
}

/**
 * Whether a status range covers a status.
 *
 * @param pattern - A status or a range (`2XX`).
 * @param status - A status.
 * @returns True when the range covers it.
 */
export function coversStatus (pattern: string, status: string): boolean {
  return pattern.endsWith('XX') && status.startsWith(pattern[0])
}

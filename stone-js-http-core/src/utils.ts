import { addMetadata, SetupError } from '@stone-js/core'
import { HTTP_BAD_REQUEST, HTTP_INTERNAL_SERVER_ERROR, RESPONSE_KEY } from './constants'
import send from 'send'
import Busboy from 'busboy'
import typeIs from 'type-is'
import { tmpdir } from 'node:os'
import contentType from 'content-type'
import { randomUUID } from 'node:crypto'
import { extname, join } from 'node:path'
import ipRangeCheck from 'ip-range-check'
import { rm } from 'node:fs/promises'
import { createWriteStream, type WriteStream } from 'node:fs'
import { IncomingHttpHeaders, IncomingMessage, OutgoingMessage } from 'node:http'
import { StreamFileOptions } from './declarations'
import { UploadLimitError, UploadLimitName } from './errors/UploadLimitError'
import { NotFoundError } from './errors/NotFoundError'
import { BadRequestError } from './errors/BadRequestError'
import { OutgoingHttpResponse } from './OutgoingHttpResponse'
import { InternalServerError } from './errors/InternalServerError'
import { File, UploadedFile, FilesystemError } from '@stone-js/filesystem'

/**
 * Record, on the class, the status the decorated method answers with.
 *
 * The decorator already knows it: the author wrote `@JsonHttpResponse(201)` once. Without this the
 * knowledge lived only inside the wrapped function, so anything reading the class, a generated
 * contract above all, had to assume `200` and contradicted the code it was derived from.
 *
 * Declaring it changes nothing at run time. It is what makes "the code is the single description"
 * true for the status as well as for the payload.
 *
 * @param context - The method decorator context.
 * @param statusCode - The status the method answers with.
 */
export function declareResponseStatus (
  context: ClassMethodDecoratorContext,
  statusCode: number
): void {
  addMetadata(context, RESPONSE_KEY, { action: context.name, statusCode })
}

/**
 * Decorator response callback.
 *
 * The callback may answer with the response itself or with a promise of it: the wrapper awaits it
 * either way, so a callback that merely builds a response does not have to be `async`. A factory that
 * throws is no different from one that rejects: the caller of the decorated method receives a rejected
 * promise in both cases, because the throw happens inside the wrapper's own `async` function.
 *
 * @param target - The target function.
 * @param responseCallback - Builds the response from what the target returned.
 * @returns The function with the response callback.
 */
export function decoratorResponseCallback<TTarget, TFunction, UReturn extends OutgoingHttpResponse> (
  target: TTarget,
  responseCallback: (content: any) => UReturn | Promise<UReturn>
): TFunction {
  return async function (this: TTarget, ...args: any[]): Promise<UReturn> {
    const content = await (target as Function).apply(this, args)
    return await responseCallback(content)
  } as TFunction
}

/**
 * Check if multipart message.
 *
 * @param value - The incoming message or content type string.
 * @returns True if the content type is multipart.
 */
export function isMultipart (value: IncomingMessage | string): boolean {
  return typeof value === 'string'
    ? typeIs.is(value, ['multipart']) === 'multipart'
    : typeIs(value, ['multipart']) === 'multipart'
}

/**
 * Get message content type.
 *
 * @param value - The incoming message or content type string.
 * @param fallback - Fallback content type if parsing fails.
 * @returns The content type of the message.
 */
export function getType (value: IncomingMessage | string, fallback: string = 'text/plain'): string {
  try {
    return contentType.parse(value).type
  } catch {
    return fallback
  }
}

/**
 * Get message content charset.
 *
 * @param value - The incoming message or content type string.
 * @param fallback - Fallback charset when the content type names none, or cannot be parsed.
 * @returns The charset of the message.
 */
export function getCharset (value: IncomingMessage | string, fallback: string = 'utf-8'): string {
  try {
    return contentType.parse(value).parameters.charset ?? fallback
  } catch {
    return fallback
  }
}

/**
 * Check if IP is trusted or not.
 *
 * @param trusted - Array of trusted IPs or wildcard.
 * @param untrusted - Array of untrusted IPs or wildcard.
 * @returns A function to verify if a given IP is trusted.
 */
export function isIpTrusted (trusted: string | string[], untrusted: string | string[] = []): (ip: string) => boolean {
  return (ip: string): boolean => {
    if (untrusted.includes('*') || ipRangeCheck(ip, untrusted)) {
      return false
    }

    return trusted.includes('*') || ipRangeCheck(ip, trusted)
  }
}

/**
 * Get protocol.
 *
 * @param ip - The IP address of the request.
 * @param headers - The headers from the incoming request.
 * @param encrypted - Whether the connection is encrypted (HTTPS).
 * @param options - Options for trusted and untrusted IPs.
 * @returns The protocol (http or https).
 */
export function getProtocol (
  ip: string,
  headers: IncomingHttpHeaders,
  encrypted: boolean,
  { trustedIp, untrustedIp }: { trustedIp: string[], untrustedIp: string[] }
): string {
  let protocol = encrypted ? 'https' : 'http'

  if (isIpTrusted(trustedIp, untrustedIp)(ip)) {
    // Incoming header names are always lower-cased (Node, Fetch Headers). The old mixed-case
    // read (`X-Forwarded-Proto`) was dead code.
    protocol = (headers['x-forwarded-proto'] as string)?.split(',').shift()?.trim() ?? protocol
  }

  return protocol
}

/**
 * Validate hostname.
 *
 * @param hostname - The hostname to validate.
 * @returns True if the hostname is valid, false otherwise.
 */
export function isValidHostname (hostname: string): boolean {
  // Allow IPv6 literals in brackets
  if (/^\[([0-9a-fA-F:]+)\]$/.test(hostname)) return true

  // Reject purely numeric strings (e.g., "12345")
  if (/^\d+$/.test(hostname)) return false

  // Reject if too long
  if (hostname.length > 255) return false

  // Reject if it ends with a dot (in normalized form)
  if (hostname.endsWith('.')) return false

  // Safe hostname pattern
  return /^(?!-)[a-zA-Z0-9-]{1,63}(?:\.(?!-)[a-zA-Z0-9-]{1,63})*$/.test(hostname)
}

/**
 * Get hostname.
 *
 * @param ip - The IP address of the request.
 * @param headers - The headers from the incoming request.
 * @param options - Options for trusted IPs, fallback, etc.
 * @returns The hostname from the request.
 */
export function getHostname (
  ip: string,
  headers: IncomingHttpHeaders,
  options: { trusted: Array<string | RegExp>, trustedIp: string[], untrustedIp: string[] }
): string | undefined {
  return readHost(ip, headers, options)?.hostname
}

/**
 * What decides which host a request is for: the hosts the application trusts, and the proxies it
 * believes when they say which host the client asked for.
 */
interface HostOptions { trusted: Array<string | RegExp>, trustedIp: string[], untrustedIp: string[] }

/**
 * The host a request asked for, checked: its name, and the port the client wrote with it.
 *
 * @param ip - The IP address of the request.
 * @param headers - The headers from the incoming request.
 * @param options - Options for trusted hosts and trusted proxies.
 * @returns The hostname and its port, or `undefined` when the request names no host at all.
 * @throws {BadRequestError} When the host is not a host, or is not one the application trusts.
 */
function readHost (
  ip: string,
  headers: IncomingHttpHeaders,
  { trusted, trustedIp, untrustedIp }: HostOptions
): { hostname: string, port?: string } | undefined {
  let hostname = headers.host

  if (isIpTrusted(trustedIp, untrustedIp)(ip)) {
    // Header names are always lower-cased; the mixed-case reads were dead code.
    hostname = (headers['x-forwarded-host'] as string)?.split(',').shift() ?? hostname
  }

  if (hostname === undefined) return undefined

  // The bracketed literal must be the whole value, with an optional port. Searched for anywhere in it,
  // `evil.com[::1]` was read as `[::1]` and what stood around the bracket was thrown away.
  hostname = hostname.trim()
  const match = /^\[([0-9a-fA-F:]+)\](?::(\d+))?$/.exec(hostname) ?? undefined
  let port: string | undefined

  if (match !== undefined) {
    hostname = `[${match[1]}]`
    port = match[2]
  } else {
    port = /:(\d+)$/.exec(hostname)?.[1]
    hostname = hostname.replace(/:\d+$/, '').toLowerCase()
  }

  if (!isValidHostname(hostname)) {
    throw new BadRequestError(`SuspiciousOperation: Invalid Host ${hostname} with ip(${ip})`)
  }

  if (trusted?.length > 0) {
    const isValid = trusted.some((pattern) => (pattern instanceof RegExp && pattern.test(hostname)) || pattern === hostname)

    if (!isValid) {
      throw new BadRequestError(`SuspiciousOperation: Untrusted Host ${hostname} with ip(${ip})`)
    }
  }

  return { hostname, port }
}

/** The highest port a URL can carry. */
const LAST_PORT = 65_535

/**
 * The URL of a request, from the host it asked for and the target of its request line.
 *
 * Every HTTP adapter builds it here, so that they all read the same request the same way:
 *
 * - **The host is the one the client's `Host` header names**, checked (`isValidHostname`,
 *   `stone.http.hosts.trusted`), with the port the client wrote and the scheme the connection (or a
 *   trusted proxy) says. It is never taken from the request line: `GET //evil.example/x` and
 *   `GET http://evil.example/x` put a host there, and a URL parser reads it as the host of the
 *   request, which went around the list of trusted hosts and the routing by sub-domain.
 * - **The request line is a path and a query**, nothing else. A target that names another origin,
 *   another scheme or credentials is not one: it is refused with a `400`, as an unreadable `Host` is.
 *   An absolute form that names the host of the request is the same request as its path.
 * - **A request with no host** is refused too, unless the platform gives a `fallbackHost`. The host
 *   used to be the text `undefined`.
 *
 * @param source - What the request says about itself:
 *   `ip`, the address of the peer that sent it, which decides whether the `X-Forwarded-*` headers are believed;
 *   `headers`, lower-cased; `target`, the request target as the platform delivered it, path and query
 *   (`/a?b=1`, empty is the root); `encrypted`, whether the connection is; and `fallbackHost`, the host to
 *   use when there is no `Host` header (HTTP/1.0 does not require one), checked like a `Host` header is.
 * @param options - The trusted hosts and trusted proxies.
 * @returns The URL of the request.
 * @throws {BadRequestError} `400` when the host or the request target cannot be one.
 */
export function resolveRequestUrl (
  { ip, headers, target, encrypted, fallbackHost }: {
    ip: string
    headers: IncomingHttpHeaders
    target?: string
    encrypted: boolean
    fallbackHost?: string
  },
  options: { trusted: Array<string | RegExp>, trustedIp: string[], untrustedIp: string[] }
): URL {
  const named = headers.host === undefined && fallbackHost !== undefined ? { ...headers, host: fallbackHost } : headers
  const host = readHost(ip, named, options)

  if (host === undefined) {
    throw new BadRequestError(`SuspiciousOperation: The request names no Host with ip(${ip})`)
  }

  if (host.port !== undefined && Number(host.port) > LAST_PORT) {
    throw new BadRequestError(`SuspiciousOperation: Invalid Host port ${host.port} with ip(${ip})`)
  }

  const protocol = getProtocol(ip, named, encrypted, options)
  const authority = host.port === undefined ? host.hostname : `${host.hostname}:${host.port}`
  let base: URL

  try {
    base = new URL(`${protocol}://${authority}`)
  } catch (cause) {
    throw new BadRequestError(`SuspiciousOperation: Invalid Host ${authority} with ip(${ip})`, { cause: cause as Error })
  }

  if (target === undefined || target === '') { return base }

  const refuse = (cause?: Error): BadRequestError => new BadRequestError(
    `SuspiciousOperation: Invalid request target ${JSON.stringify(target.slice(0, 200))} with ip(${ip}): ` +
    'the request line is the path and the query of a request, never its host',
    { cause }
  )

  let url: URL

  try {
    url = new URL(target, base)
  } catch (cause) {
    throw refuse(cause as Error)
  }

  if (url.origin !== base.origin || url.username !== '' || url.password !== '') { throw refuse() }

  return url
}

/**
 * The only methods a request is allowed to be overridden TO. Overriding to GET, HEAD or any other
 * method is never permitted: it would let a form bypass what a safe method promises.
 */
const OVERRIDABLE_METHODS = new Set(['PUT', 'PATCH', 'DELETE'])

/**
 * The method a form asks for, when it may have it: the one rule of the method override, for the
 * adapters whose events are not Node requests.
 *
 * An HTML form can send `GET` and `POST` only, so a `POST` may declare the method it stands for, in
 * the `X-HTTP-Method-Override` header or in a `$method$` field of its body. Honoured without a
 * condition, any request could turn itself into a `DELETE` and go around the checks that look at the
 * method (CSRF above all). It is honoured only when ALL of these hold:
 *
 * - the application turned it on (`stone.http.allowMethodOverride`, `false` by default: it is an opt-in), and
 * - the method the request was sent with is `POST`, never an upgrade of a `GET`, and
 * - the method it asks for is `PUT`, `PATCH` or `DELETE`, in any case.
 *
 * The header wins over the field.
 *
 * @param request - What decides it:
 *   `allowed`, the value of `stone.http.allowMethodOverride`; `method`, the method the request was sent with;
 *   `headers`, its headers, lower-cased; and `bodyOverride`, the `$method$` of its parsed body, if it has one.
 * @returns The method to use (upper-case), or `undefined` to keep the one the request was sent with.
 */
export function resolveHttpMethodOverride (
  { allowed, method, headers, bodyOverride }: {
    allowed: boolean
    method: string | undefined
    headers: Record<string, string | string[] | undefined>
    bodyOverride?: unknown
  }
): string | undefined {
  if (!allowed || String(method ?? '').toUpperCase() !== 'POST') { return undefined }

  const headerOverride = headers['x-http-method-override']
  // The header, or its first value when it came more than once, wins over the field. Only text names a
  // method: a number, an object or a list from a parsed body is not one, and is never written as one.
  const asked = (Array.isArray(headerOverride) ? headerOverride[0] : headerOverride) ?? bodyOverride
  const candidate = (typeof asked === 'string' ? asked : '').toUpperCase()

  return OVERRIDABLE_METHODS.has(candidate) ? candidate : undefined
}

/** The last status a response can carry as an error: 4xx and 5xx are the only ones that mean one. */
const LAST_ERROR_STATUS = 599

/**
 * Is this value a status an error can stand for?
 *
 * An integer from 400 to 599. A success, a redirect or a number no server sends is not one of them:
 * `res.statusCode = 200` on a failure answers success, and a number outside 100 to 999 makes Node
 * throw from inside the handler that exists to not throw.
 *
 * @param value - The status an error claims.
 * @returns True when the value is an error status.
 */
function isErrorStatus (value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= HTTP_BAD_REQUEST && value <= LAST_ERROR_STATUS
}

/**
 * The status an HTTP adapter answers an error with.
 *
 * One rule for every adapter, so that the same failure is the same status whichever platform
 * answers it. A typed HTTP error declares its own `statusCode` (`BadRequestError` is a 400), and a
 * failure that wraps another one (a body that cannot be parsed) carries the cause's, as `statusCode`
 * or as the `status` that the body-parsing libraries set. In order:
 *
 * 1. `error.statusCode`
 * 2. `error.cause.statusCode`
 * 3. `error.cause.status`
 * 4. the status of the error's `name`, for the classes the default error handler answers by name
 * 5. the fallback, `500` unless the caller says otherwise.
 *
 * Only an error status is believed (see `isErrorStatus`): a place that claims anything else is
 * skipped and the next one is read, so a stray `200` never turns a failure into a success.
 *
 * @param error - The error being answered. Anything may be thrown, so it is not assumed to be an `Error`.
 * @param fallback - The status when no one declares a usable one.
 * @returns The status to answer with.
 */
export function errorStatusCode (error: unknown, fallback: number = HTTP_INTERNAL_SERVER_ERROR): number {
  const failure = error as { name?: unknown, statusCode?: unknown, cause?: { statusCode?: unknown, status?: unknown } } | null | undefined
  const claims = [failure?.statusCode, failure?.cause?.statusCode, failure?.cause?.status]

  return claims.find(isErrorStatus) ?? STATUS_BY_NAME[String(failure?.name)] ?? fallback
}

/**
 * The status of the errors the default HTTP error handler answers by name, for the ones that
 * declare none.
 *
 * That handler tells `NotFoundError`, `ForbiddenError`, `BadRequestError`, `UnauthorizedError` and
 * `MethodNotAllowedError` apart by `name`, so a class of another library that goes by one of them
 * (the `ForbiddenError` of CASL, which `@stone-js/authz` re-exports) is answered with its status
 * there. An adapter that reads the status off the error got `500` for the same error.
 */
const STATUS_BY_NAME: Record<string, number | undefined> = Object.assign(Object.create(null), {
  BadRequestError: 400,
  UnauthorizedError: 401,
  ForbiddenError: 403,
  NotFoundError: 404,
  MethodNotAllowedError: 405
})

/**
 * The units a size can be written in, and what each one is worth in bytes.
 */
const SIZE_UNITS: Record<string, number> = { b: 1, kb: 1024, mb: 1024 ** 2, gb: 1024 ** 3 }

/**
 * A size written as text: a number, then an optional unit (`1kb`, `2MB`, `1.5gb`, `512`).
 */
const SIZE_PATTERN = /^(\d+(?:\.\d+)?)\s*(b|kb|mb|gb)?$/i

/**
 * The defaults of an upload, applied to every limit the application leaves out.
 *
 * A multipart upload is NOT bounded by the global `body.limit`, so without these a client could
 * stream an arbitrarily large file and exhaust the disk or the memory. They are also written in the
 * blueprint (`stone.http.files.upload.limits`), where the application finds and overrides them.
 */
const DEFAULT_UPLOAD_LIMITS = {
  fileSize: 10 * SIZE_UNITS.mb,
  fieldSize: SIZE_UNITS.mb,
  fieldNameSize: 100,
  files: 20,
  fields: 1000,
  parts: 1020
}

/**
 * Read a size: a number of bytes, or a string such as `'1kb'`, `'2MB'` or `'1.5gb'`.
 *
 * Anything else throws. The parser used to take a string it could not read as "no limit", and the
 * limit was lifted without a word: the one value that is a mistake must not be the one that turns the
 * protection off.
 *
 * @param value - The configured value.
 * @param key - The configuration key, named in the error.
 * @returns The size in bytes.
 * @throws {SetupError} When the value is neither a size nor a number of bytes.
 */
function readSize (value: unknown, key: string): number {
  if (typeof value === 'number' && value >= 0) { return Math.floor(value) }

  const match = typeof value === 'string' ? SIZE_PATTERN.exec(value.trim()) : null

  if (match !== null) { return Math.floor(Number(match[1]) * SIZE_UNITS[(match[2] ?? 'b').toLowerCase()]) }

  throw new SetupError(
    `Invalid \`${key}\`: ${JSON.stringify(value)}. ` +
    "Use a number of bytes or a size such as '512kb', '10mb' or '1.5gb' (units: b, kb, mb, gb)."
  )
}

/**
 * Read a count: a whole number, or a string holding one (an environment variable is always a string).
 *
 * @param value - The configured value.
 * @param key - The configuration key, named in the error.
 * @returns The count.
 * @throws {SetupError} When the value is not a whole number.
 */
function readCount (value: unknown, key: string): number {
  if (typeof value === 'number' && value >= 0) { return value }

  if (typeof value === 'string' && /^\d+$/.test(value.trim())) { return Number(value) }

  throw new SetupError(`Invalid \`${key}\`: ${JSON.stringify(value)}. Use a whole number.`)
}

/**
 * The default `stone.http.body.limit`: the one the Node HTTP and the serverless HTTP adapters apply.
 */
const DEFAULT_BODY_LIMIT = '100kb'

/**
 * Resolve the largest request body an adapter accepts, from `stone.http.body`.
 *
 * The same key and the same default (`'100kb'`) for every HTTP adapter, so that an application is
 * bounded the same way wherever it is deployed. A value that is not a size throws, so that a
 * misconfiguration is never read as "no limit".
 *
 * @param body - The configured body options, `stone.http.body`.
 * @returns The limit, in bytes.
 * @throws {SetupError} When `limit` is neither a size nor a number of bytes.
 */
export function resolveBodyLimit (body: { limit?: unknown } = {}): number {
  return readSize(body.limit ?? DEFAULT_BODY_LIMIT, 'stone.http.body.limit')
}

/**
 * Resolve the limits of an upload: what the application configured, in bytes and counts, and the
 * defaults for what it left out.
 *
 * Sizes are written as a number of bytes or as a string (`'1kb'`, `'2mb'`, `'1.5gb'`, any case).
 * A value that cannot be read throws, so that an application whose configuration is wrong refuses
 * to start instead of running without the limit it thought it had.
 *
 * @param limits - The configured limits, from `stone.http.files.upload.limits`.
 * @returns The limits handed to the parser. Keys that are not known here pass through untouched.
 * @throws {SetupError} When a configured limit cannot be read.
 */
export function resolveUploadLimits (limits: Record<string, unknown> = {}): Record<string, number> {
  const key = (name: string): string => `stone.http.files.upload.limits.${name}`
  const read = (name: keyof typeof DEFAULT_UPLOAD_LIMITS, reader: (value: unknown, key: string) => number): number =>
    limits[name] === undefined || limits[name] === null ? DEFAULT_UPLOAD_LIMITS[name] : reader(limits[name], key(name))

  return {
    ...limits as Record<string, number>,
    fileSize: read('fileSize', readSize),
    fieldSize: read('fieldSize', readSize),
    fieldNameSize: read('fieldNameSize', readSize),
    files: read('files', readCount),
    fields: read('fields', readCount),
    parts: read('parts', readCount)
  }
}

/**
 * Get file uploads.
 *
 * Get streamed or pre-read(not streamed) file upload.
 *
 * Every limit is enforced: a request that goes beyond one is refused with `413`, the temporary files
 * already written for it are removed, and nothing is truncated on the way. The limits come from
 * `options.limits` and are read by {@link resolveUploadLimits}.
 *
 * @param event - The incoming event containing the file data.
 * @param options - The options for file upload limits.
 * @returns A promise that resolves with the uploaded files and fields.
 * @throws {SetupError} When a configured limit cannot be read.
 * @throws {UploadLimitError} `413` when the request goes beyond a limit, naming the limit it went beyond.
 */
export async function getFilesUploads (
  event: IncomingMessage | { headers: IncomingHttpHeaders, body: unknown },
  options: Record<string, any>
): Promise<{ files: Record<string, UploadedFile[]>, fields: Record<string, string> }> {
  // Resolved before anything is read, and not written back into `options`: that object is the
  // blueprint's own, shared by every request.
  const limits = resolveUploadLimits(options.limits)

  return await new Promise((resolve, reject) => {
    let failed = false
    const createdFiles: string[] = []
    const writeStreams: WriteStream[] = []
    const writePromises: Array<Promise<void>> = []
    const busboy = Busboy({ headers: event.headers, ...options, limits })
    const result: { files: Record<string, UploadedFile[]>, fields: Record<string, string> } = { files: {}, fields: {} }

    // The moment a stream is closed, however it got there. `once(stream, 'close')` is not that: it
    // rejects as soon as the stream emits `error`, and a stream destroyed while a chunk is still being
    // written does emit one (`ERR_STREAM_DESTROYED`), before it closes. That rejection belonged to nobody
    // once the upload had failed, so it surfaced as an unhandled one after the client was answered, and
    // the cleanup that awaited it stopped waiting before the stream had closed.
    // The error of a stream is handled where the stream is listened to, below.
    const closing = async (stream: WriteStream): Promise<void> => {
      await new Promise<void>((resolve) => stream.once('close', () => resolve()))
    }

    // Best-effort removal of every temp file already written, so a failed/aborted upload never
    // leaks files on disk (combined with the limits above, prevents disk exhaustion). A stream is
    // closed first: a file is created when its stream opens, which may be after the failure, and a
    // file removed before that would be created behind the cleanup and stay.
    const removeQuietly = async (path: string): Promise<void> => { await rm(path, { force: true }).catch(() => {}) }
    const closeStream = async (stream: WriteStream): Promise<void> => {
      if (stream.closed) { return }
      const closed = closing(stream)
      stream.destroy()
      await closed
    }
    const cleanup = async (): Promise<void> => {
      await Promise.all(writeStreams.map(closeStream))
      await Promise.all(createdFiles.map(removeQuietly))
    }
    const fail = (error: Error): void => {
      if (failed) { return }
      failed = true
      // Stop feeding the parser: whatever the client still sends is not going to be used.
      if (event instanceof IncomingMessage) { event.unpipe(busboy) }
      void cleanup().finally(() => reject(error))
    }
    // The limit that was crossed travels with the error: the adapter tells the application which key to raise.
    const tooLarge = (limit: UploadLimitName, message: string): void => fail(new UploadLimitError(message, limit, limits[limit]))

    busboy
      .on('field', (fieldname, value, info) => {
        // Busboy cuts a value at its limit and says so here, it does not throw: kept as it is, a form
        // field was silently truncated. (A multipart field name is never cut: `fieldNameSize` bounds
        // the names of urlencoded forms only.)
        if (info.valueTruncated) {
          tooLarge('fieldSize', `Form field "${fieldname}" exceeds the allowed size limit.`)
        } else {
          result.fields[fieldname] = value
        }
      })
      .on('file', (fieldname, file, { filename, mimeType }) => {
        // A file that arrives after the upload failed must not be written: nothing would remove it.
        if (failed) { file.resume(); return }

        result.files[fieldname] ??= []
        // eslint-disable-next-line @typescript-eslint/strict-boolean-expressions
        const originalExt = extname(filename) || '.tmp'
        const filepath = join(tmpdir(), `${String(options.prefix ?? 'file')}-${randomUUID()}${originalExt}`)
        const writeStream = createWriteStream(filepath)
        createdFiles.push(filepath)
        writeStreams.push(writeStream)

        const writePromise = closing(writeStream).then(() => {
          // A file of a failed upload is removed: nothing is left to hand to the application.
          if (!failed) { result.files[fieldname].push(UploadedFile.createFile(filepath, filename, mimeType)) }
        })

        writePromises.push(writePromise)

        file.pipe(writeStream)

        // Busboy emits `limit` on the file stream when `fileSize` is exceeded: reject loudly.
        file.on('limit', () => tooLarge('fileSize', `Uploaded file "${filename}" exceeds the allowed size limit.`))
        file.on('error', error => fail(new FilesystemError(error.message, { cause: error })))
        writeStream.on('error', error => fail(new FilesystemError(error.message, { cause: error })))
      })
      .on('filesLimit', () => tooLarge('files', 'Too many files uploaded.'))
      .on('fieldsLimit', () => tooLarge('fields', 'Too many form fields.'))
      .on('partsLimit', () => tooLarge('parts', 'Too many multipart parts.'))
      .on('error', (error: any) => fail(new FilesystemError(error.message, { cause: error })))
      .on('close', () => {
        Promise
          .all(writePromises)
          // A request that failed meanwhile is rejected once the files it had written are gone, never
          // resolved with what is left of it.
          .then(() => { if (!failed) { resolve(result) } })
          .catch((error: any) => fail(new FilesystemError('Error while completing file writes', { cause: error })))
      })

    if (event instanceof IncomingMessage) { // Handle streamed file uploads.
      event.pipe(busboy)
      event.on('error', (error: any) => fail(new InternalServerError(error.message, { cause: error })))
    } else { // Handle pre-read file uploads.
      busboy.write(event.body)
      busboy.end()
    }
  })
}

/**
 * Stream files from the file system as an HTTP response.
 *
 * Only for node http server.
 *
 * The file is the one the application, or the static file middleware, chose: `send` is given its
 * absolute path, and that path is trusted whole. `send` refuses every path part that starts with a
 * dot (`dotfiles: 'ignore'`) and checks the whole path it is given, so a file that lives under
 * `/srv/.app/dist` or `.output/public` could never be sent: the dot of the folder it was deployed in
 * was taken for a dotfile that a client asked for. The `dotfiles` option is therefore not passed on,
 * and it is applied where a client chooses a path: `StaticFileMiddleware` reads it for the path of
 * the request.
 *
 * @param message - The incoming message.
 * @param response - The outgoing response.
 * @param fileResponse - The binary file response to be streamed.
 * @param options - The options for streaming.
 * @returns A promise that resolves when the file streaming is complete.
 */
export async function streamFile (
  message: IncomingMessage,
  response: OutgoingMessage,
  fileResponse: File,
  options: StreamFileOptions
): Promise<void> {
  return await new Promise((resolve, reject) => {
    const file = send(message, fileResponse.getEncodedPath(), { ...options, dotfiles: 'allow' })

    response
      .on('finish', resolve)
      .on('close', (): void => reject(new BadRequestError('Request aborted by client.')))

    file
      .on('error', (error: any): void => reject(new InternalServerError(error.message, { cause: error })))
      .on('headers', (resp) => Object.entries(options.headers ?? {}).forEach(([key, value]) => resp.setHeader(key, value)))
      .on('directory', () => reject(new NotFoundError('EISDIR, read')))
      .on('end', resolve)
      .pipe(response)
  })
}

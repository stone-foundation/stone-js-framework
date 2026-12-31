/**
 * Where the request limits are documented: the page of the Node HTTP adapter, at its section on them.
 *
 * It is written once, here, because it is the address every refusal says it will find the way to raise
 * the limit at. The website's checks fail when the page or the section it names is not in the
 * documentation, so renaming one means changing this line.
 */
const REQUEST_LIMITS_DOCS_URL = 'https://stonejs.dev/docs/adapters/node-http#request-limits'

/**
 * The units a size is written in, the largest first, and what each is worth in bytes.
 */
const SIZE_UNITS = [['gb', 1024 ** 3], ['mb', 1024 ** 2], ['kb', 1024]] as const

/**
 * What a refusal by a default limit is told with: the status, why, and what to do about it.
 */
export interface RefusalNotice {
  /** The status the client is answered with. */
  status: number
  /** What the request did, and the limit it went beyond with its configuration key. */
  reason: string
  /** What the application does to accept such a request. */
  advice: string
}

/**
 * A refusal by a limit that is a number: a count, or a size in bytes.
 */
export interface LimitRefusal {
  /** The status the client is answered with. */
  status: number
  /** What the request did: `it carries 101 headers`, `a file is too large`. */
  what: string
  /** The configuration key of the limit that refused it: `stone.http.limits.maxHeaders`. */
  key: string
  /** What the limit allows: a count, or a number of bytes when `unit` is `'bytes'`. */
  limit: number
  /** What `limit` counts. A count by default. */
  unit?: 'count' | 'bytes'
  /** Whether `0` turns the check off: true for the header and cookie limits only. */
  canDisable?: boolean
}

/**
 * A number of bytes as an application writes a size: `'512b'`, `'1.5kb'`, `'10mb'`.
 *
 * @param value - A number of bytes.
 * @returns The size, in the largest unit it fills at least once, with at most two decimals.
 */
function writeSize (value: number): string {
  const [unit, scale] = SIZE_UNITS.find(([, scale]) => value >= scale) ?? ['b', 1]

  return `${Math.round((value / scale) * 100) / 100}${unit}`
}

/**
 * The line an application reads when a default limit refuses a request.
 *
 * The limits are defaults, chosen so that an application that never thought about them is protected,
 * and a refusal that says only "too many headers" sends its author reading the framework to find where the
 * number comes from. This line is written, at the `info` level, next to the refusal: which limit, the key
 * that holds it, how to raise it, and where the documentation is. It is one line, so that a log search
 * finds it, and it carries counts and key names only: never a header, a cookie or any other value of
 * the request.
 *
 * It goes to the log and never to the client: a response that named a configuration key would tell whoever
 * sends the request how the server is set up. Whether it is shown depends on `stone.logger.level`, which
 * shows errors only unless the application lowers it to `info`.
 *
 * @param notice - The status, the reason and the advice.
 * @returns The line to log.
 */
export function refusalNotice ({ status, reason, advice }: RefusalNotice): string {
  return `Request refused with ${status}: ${reason}. ${advice} Documentation: ${REQUEST_LIMITS_DOCS_URL}`
}

/**
 * The line for a limit that is a number: it names the limit and its value, and advises the shortest way
 * to raise it, `blueprint.set(key, value)` with twice the limit as the value, which raises it whatever it is now.
 *
 * @param refusal - The status, what the request did, the key and the value of the limit.
 * @returns The line to log, see {@link refusalNotice}.
 */
export function limitRefusalNotice ({ status, what, key, limit, unit = 'count', canDisable = false }: LimitRefusal): string {
  const shown = unit === 'bytes' ? writeSize(limit) : String(limit)
  const raised = unit === 'bytes' ? `'${writeSize(limit * 2)}'` : String(limit * 2)
  const off = canDisable ? ', or set it to 0 to turn the check off' : ''

  return refusalNotice({
    status,
    reason: `${what} (limit ${key}: ${shown})`,
    advice: `Raise the limit with blueprint.set('${key}', ${raised}) in a configuration step${off}.`
  })
}

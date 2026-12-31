/** The number of rows a list is cut to when the request does not say. */
export const DEFAULT_LIMIT = 10

/** The most a list is ever cut to, whatever the request asks for. */
export const MAX_LIMIT = 100

/**
 * Reads the `limit` of a list.
 *
 * A query string is text: `?limit=2` is the string `'2'`, not the number 2, and a database or an
 * API that is handed a string where it expects a number may ignore it and answer every row. So the
 * value is turned into a whole number here, once, and kept between 1 and `MAX_LIMIT`.
 *
 * - `'2'` and `2` give 2; `'0'` gives 1; `'101'` and `'1000000'` give `MAX_LIMIT`.
 * - Anything that is not a whole number gives `DEFAULT_LIMIT`: nothing at all, an empty value,
 *   `'abc'`, `'-5'`, `'2.5'`, `'1e9'`, `false`, `null`.
 *
 * Read it from where it really comes from: the query string for a request (`event.query.get('limit')`),
 * the options the operator typed for a command.
 *
 * @param value - The raw value, as it arrived.
 * @returns A whole number from 1 to `MAX_LIMIT`.
 */
export function parseLimit (value: unknown): number {
  const count = typeof value === 'string' && /^\d+$/.test(value) ? Math.min(Number(value), MAX_LIMIT) : value

  if (typeof count !== 'number' || !Number.isInteger(count) || count < 0) {
    return DEFAULT_LIMIT
  }

  return Math.min(Math.max(count, 1), MAX_LIMIT)
}

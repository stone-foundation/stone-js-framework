import { isNotEmpty } from '@stone-js/core'
import type { IncomingHttpEvent } from '@stone-js/http-core'

/**
 * Does the request want JSON rather than a page?
 *
 * Decided from the request alone, the way the HTTP layer negotiates, with one difference: when the
 * client states no preference the answer is a page, because that is what a browser navigation, a
 * crawler and a bare `curl` expect from an application that renders pages. In order:
 *
 * 1. An `Accept` header that prefers JSON to HTML. Listing HTML first makes a wildcard or a missing
 *    header resolve to HTML, so only an explicit preference for JSON wins.
 * 2. An `Accept` header that prefers HTML: a page.
 * 3. No preference (no header, a wildcard, or only types that are neither): a request that sends a
 *    JSON body, or says it is an XMLHttpRequest, is not a navigation.
 *
 * One rule, two callers: the server's response hook answers a request the kernel has understood, and
 * the adapter's error handler answers one that failed before the kernel was reached. A client must
 * get the same representation of an error from either, so neither keeps a copy of the rule. Only a
 * server has a client to answer, which is why it lives here and not with what a browser runs.
 *
 * @param request - The incoming HTTP event.
 * @returns True when the client wants JSON.
 */
export function wantsJson (request: IncomingHttpEvent): boolean {
  if (request.acceptsTypes('html', 'json') === 'json') { return true }
  if (request.acceptsTypes('json', 'html') === 'html') { return false }

  return request.isType('json') !== false || request.isXhr
}

/**
 * The message a client gets for an error, in a JSON error body.
 *
 * It is the message the HTTP layer gives a client for the same status: the status text of an error
 * that declares one, the error's own message for a client error, and for a server error nothing but
 * "Internal Server Error", because a message can name a table, a host or a file.
 *
 * @param error - The error that is being answered.
 * @param statusCode - The status the response carries.
 * @returns The message to put in `{ error }`.
 */
export function jsonErrorMessage (error: { message?: string, statusMessage?: string }, statusCode: number): string {
  const message = error.statusMessage ?? (statusCode < 500 ? error.message : undefined)

  return isNotEmpty<string>(message) ? message : 'Internal Server Error'
}

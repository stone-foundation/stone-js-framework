import { IContainer, ILogger, isNotEmpty } from '@stone-js/core'
import type { IncomingHttpEvent, OutgoingHttpResponse } from '@stone-js/http-core'
import { OnPreparingResponseOptions, onPreparingResponse } from '../UseReactPageHooks'

/**
 * Options for the server's onPreparingResponse hook.
 *
 * On a server platform the event is the HTTP request the adapter received and the response is the
 * HTTP response going back, which is what the shared hook has always been given there, even though
 * its own options name the browser's event.
 */
export interface OnPreparingServerResponseOptions {
  container: IContainer
  event: IncomingHttpEvent
  response: OutgoingHttpResponse
}

/**
 * Hook that runs just before preparing the response, on a server.
 *
 * An error page is for a client that asked for a page. A client that asked for JSON is an
 * application talking to an API, and a page of HTML is the one answer it cannot use: the body its
 * controller or its error handler produced (a 422 listing the invalid fields, a 404 naming the
 * missing resource) is kept as it is. Only an error nothing answered, which reaches the shared
 * error page handler and so describes an error rather than a body, is turned into a JSON error.
 * Everything else, and every client that wants a page, goes to the shared hook.
 *
 * Which route failed does not matter: a failing `@Page` is answered like a failing controller, by
 * what the request asked for.
 *
 * This is the server's hook, not the shared one, because only a server has a client to answer: a
 * browser or a native event is not a request, has no `Accept`, and keeps the hook it always had.
 * The snapshot the shared hook checks first (an error rendered by the server and read back by the
 * browser) starts empty on a server, so there is nothing of it to read here.
 *
 * @param options - The context of the hook.
 */
export async function onPreparingServerResponse (options: OnPreparingServerResponseOptions): Promise<void> {
  const { event, response, container } = options

  if (response.isError() && wantsJson(event)) {
    const error = errorOf(response)

    if (error !== undefined) { answerWithJsonError(event, response, error, container) }

    return
  }

  // The shared hook reads only what every event has (its fingerprint, its pathname) and renders
  // the page, which is why it has always served the HTTP events of a server.
  await onPreparingResponse(options as unknown as OnPreparingResponseOptions)
}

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
 * @param event - The incoming HTTP event.
 * @returns True when the client wants JSON.
 */
function wantsJson (event: IncomingHttpEvent): boolean {
  if (event.acceptsTypes('html', 'json') === 'json') { return true }
  if (event.acceptsTypes('json', 'html') === 'html') { return false }

  return event.isType('json') !== false || event.isXhr
}

/**
 * The error an error response describes, when it describes one.
 *
 * @param response - The error response.
 * @returns The error, or nothing when the body is not a description of an error.
 */
function errorOf (response: OutgoingHttpResponse): (Error & { statusMessage?: string }) | undefined {
  const { error } = (response.content ?? {}) as { error?: unknown }

  return error instanceof Error ? error : undefined
}

/**
 * Replace the description of an error with a JSON error.
 *
 * The body is `{ error }` with the message the HTTP layer gives a client for the same status: the
 * status text of an error that declares one, the error's own message for a client error, and for a
 * server error nothing but "Internal Server Error", because a message can name a table, a host or
 * a file. The status was chosen by the error handler and is not touched.
 *
 * Nothing else reports the failure once the page is not rendered, so it is logged here, with the
 * error itself (and so its stack), as the error page renderer does.
 *
 * @param event - The incoming event.
 * @param response - The error response, which carries the error.
 * @param error - The error the response describes.
 * @param container - The service container.
 */
function answerWithJsonError (
  event: IncomingHttpEvent,
  response: OutgoingHttpResponse,
  error: Error & { statusMessage?: string },
  container: IContainer
): void {
  const message = error.statusMessage ?? (Number(response.statusCode) < 500 ? error.message : undefined)

  try {
    container
      .make<ILogger>('logger')
      .error(`Answering ${String(event.pathname)} with a JSON error: ${String(error.message)}`, { error })
  } catch {
    // Failing a response because logging failed would be the worse of the two outcomes.
  }

  // The type first: once the content is set it is already a string, and a string is not JSON to the response.
  response
    .setContentType('json')
    .setContent({ error: isNotEmpty<string>(message) ? message : 'Internal Server Error' })
}

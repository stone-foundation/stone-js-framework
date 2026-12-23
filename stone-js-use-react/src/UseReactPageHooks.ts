import type { IncomingHttpEvent, OutgoingHttpResponse } from '@stone-js/http-core'
import { IncomingBrowserEvent } from '@stone-js/browser-core'
import { IContainer, ILogger, isFunction, isNotEmpty } from '@stone-js/core'
import { prepareFallbackErrorPage, prepareErrorPage, preparePage } from './UseReactPageRenderer'
import { ReactOutgoingResponse, ResponseSnapshotType, getResponseSnapshot } from '@stone-js/use-react-core'

/**
 * Options for onPreparingResponse hook.
 */
export interface OnPreparingResponseOptions {
  container: IContainer
  event: IncomingBrowserEvent
  response: ReactOutgoingResponse
}

/**
 * Hook that runs just before preparing the response.
 *
 * @param context - The context of the hook.
*/
export async function onPreparingResponse (
  { event, response, container }: OnPreparingResponseOptions
): Promise<void> {
  const snapshot = getResponseSnapshot(event, container)

  if (isNotEmpty(snapshot.error)) {
    await prepareFallbackErrorPage(event, response, container, snapshot)
  } else if (response.isError()) {
    await answerError(event, response, container, snapshot)
  } else if (isFunction(response.content?.module)) {
    await preparePage(event, response, container, snapshot)
  }
}

/**
 * Answer an error response.
 *
 * An error page is for a client that asked for a page. A client that asked for JSON is an
 * application talking to an API, and a page of HTML is the one answer it cannot use: the body its
 * controller or its error handler produced (a 422 listing the invalid fields, a 404 naming the
 * missing resource) is kept as it is. Only an error nothing answered, which reaches the shared
 * error page handler and so describes an error rather than a body, is turned into a JSON error.
 *
 * Which route failed does not matter: a failing `@Page` is answered like a failing controller,
 * by what the request asked for.
 *
 * @param event - The incoming event.
 * @param response - The error response.
 * @param container - The service container.
 * @param snapshot - The response snapshot.
 */
async function answerError (
  event: IncomingBrowserEvent,
  response: ReactOutgoingResponse,
  container: IContainer,
  snapshot: ResponseSnapshotType
): Promise<void> {
  if (!wantsJson(event)) {
    await prepareErrorPage(event, response, container, snapshot)
  } else if (response.content?.error instanceof Error) {
    answerWithJsonError(event, response, container)
  }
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
 * Only an HTTP event can say so: a browser or native event has no `Accept`, and keeps its pages.
 *
 * @param event - The incoming event.
 * @returns True when the client wants JSON.
 */
function wantsJson (event: IncomingBrowserEvent): boolean {
  const http = event as unknown as Partial<IncomingHttpEvent>

  if (!isFunction(http.acceptsTypes) || !isFunction(http.isType)) { return false }
  if (http.acceptsTypes('html', 'json') === 'json') { return true }
  if (http.acceptsTypes('json', 'html') === 'html') { return false }

  return http.isType('json') !== false || http.isXhr === true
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
 * @param container - The service container.
 */
function answerWithJsonError (
  event: IncomingBrowserEvent,
  response: ReactOutgoingResponse,
  container: IContainer
): void {
  const error = response.content.error
  const message = error.statusMessage ?? (Number(response.statusCode) < 500 ? error.message : undefined)

  try {
    container
      .make<ILogger>('logger')
      .error(`Answering ${String(event.pathname)} with a JSON error: ${String(error.message)}`, { error })
  } catch {
    // Failing a response because logging failed would be the worse of the two outcomes.
  }

  // The type first: once the content is set it is already a string, and a string is not JSON to the response.
  (response as OutgoingHttpResponse)
    .setContentType('json')
    .setContent({ error: isNotEmpty<string>(message) ? message : 'Internal Server Error' })
}

import { IContainer, ILogger } from '@stone-js/core'
import { jsonErrorMessage, wantsJson } from './negotiation'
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
 * What the client gets depends on its `Accept` header, so an error response says so (`Vary:
 * Accept`): a cache must not hand the JSON of one client to a browser asking for the same URL, or
 * the page to an API client. It is added to what the response already varies on (CORS and
 * compression add their own), never in place of it. A page that renders has no other
 * representation and is left alone.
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

  if (response.isError()) {
    response.addVary('Accept')

    if (wantsJson(event)) {
      const error = errorOf(response)

      if (error !== undefined) { answerWithJsonError(event, response, error, container) }

      return
    }
  }

  // The shared hook reads only what every event has (its fingerprint, its pathname) and renders
  // the page, which is why it has always served the HTTP events of a server.
  await onPreparingResponse(options as unknown as OnPreparingResponseOptions)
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
 * The body is `{ error }` with the message the HTTP layer gives a client for the same status (see
 * `jsonErrorMessage`: a server error never says more than "Internal Server Error"). The status was
 * chosen by the error handler and is not touched.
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
    .setContent({ error: jsonErrorMessage(error, Number(response.statusCode)) })
}

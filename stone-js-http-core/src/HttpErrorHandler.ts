import {
  createHttpResponse,
  notFoundHttpResponse,
  forbiddenHttpResponse,
  badRequestHttpResponse,
  serverErrorHttpResponse,
  unauthorizedHttpResponse,
  methodNotAllowedHttpResponse
} from './HttpResponse'
import statuses from 'statuses'
import { HttpError } from './errors/HttpError'
import { IncomingHttpEvent } from './IncomingHttpEvent'
import { OutgoingHttpResponse } from './OutgoingHttpResponse'
import { IntegrationError, ILogger, IErrorHandler } from '@stone-js/core'

/**
 * HttpErrorHandler options.
 */
export interface HttpErrorHandlerOptions {
  logger: ILogger
}

/**
 * Class representing an HttpErrorHandler.
 */
export class HttpErrorHandler implements IErrorHandler<IncomingHttpEvent, OutgoingHttpResponse> {
  private readonly logger: ILogger

  /**
   * Create an HttpErrorHandler.
   *
   * @param options - HttpErrorHandler options.
   */
  constructor ({ logger }: HttpErrorHandlerOptions) {
    if (logger === undefined) {
      throw new IntegrationError('Logger is required to create an HttpErrorHandler instance.')
    }

    this.logger = logger
  }

  /**
   * Handle an error.
   *
   * @param error - The error to handle.
   * @param event - The incoming http event.
   * @returns The outgoing http response.
   */
  public handle (error: Error, event: IncomingHttpEvent): OutgoingHttpResponse {
    // The kernel's default error handler is one for the whole app, and an app may stack contexts over
    // one domain: an HTTP service and a console, say. This handler answers HTTP events. An event of
    // another context (a command, a queued job) has nothing to negotiate, so the error goes on as it
    // was raised, to the error handler of its own adapter. That is what an app with no default
    // handler does, and what this handler did not do: it failed on `event.preferredType` and the
    // error the command raised was replaced by a `TypeError`.
    if (typeof event?.preferredType !== 'function') {
      throw error
    }

    const httpError = error as HttpError
    const types = ['json', 'html', 'xml', 'text']
    const message = (error: string): string | { error: string } => {
      return event.preferredType(types, 'html') === 'json' ? { error } : error
    }

    const response = {
      NotFoundError: () => notFoundHttpResponse(message('Not Found')),
      ForbiddenError: () => forbiddenHttpResponse(message('Forbidden')),
      BadRequestError: () => badRequestHttpResponse(message('Bad Request')),
      UnauthorizedError: () => unauthorizedHttpResponse(message('Unauthorized')),
      MethodNotAllowedError: () => methodNotAllowedHttpResponse(message('Method Not Allowed')),
      HttpError: () => createHttpResponse(message(httpError.statusMessage), httpError.statusCode, httpError.headers)
    }[error.name] ?? this.fromDeclaredStatus(httpError, message)

    const outgoing = response()

    // The detail of a failure goes to the log, and what it says depends on whose fault it is: a 4xx is what
    // the client sent (one `info` line, no stack, and not the error object, whose cause can carry the
    // request), a 5xx is the server's (the message and the error, with its stack).
    if ((outgoing.statusCode as number) >= 500) {
      this.logger.error(error.message, { error })
    } else {
      this.logger.info(error.message)
    }

    return outgoing
  }

  /**
   * The status an error declared, when this handler does not know its name.
   *
   * A platform-agnostic module cannot import this package, so it says what it means on the error
   * itself: `AuthorizationError` carries `403`, a limiter's error carries `429`. Keyed only by name,
   * every one of those answered `500`, which turns a deliberate refusal into a bug report and tells
   * the caller to retry an operation that was never going to succeed. Honouring the declaration is
   * what lets a module choose its status without knowing which platform is answering.
   *
   * Nothing else changes: an error that declares no usable status is still an internal error, and a
   * name this handler knows is still matched first.
   *
   * What a 5xx tells the client is the standard text of its status, never the message of the error:
   * that message is written for the log, and says what failed inside (`connect ECONNREFUSED
   * db.internal:5432`). A 4xx keeps the message the error was thrown with, because the one who threw
   * it chose to tell the client.
   *
   * @param error - The error, read for a declared status and headers.
   * @param message - How to render the body for the negotiated type.
   * @returns The response builder.
   */
  private fromDeclaredStatus (
    error: HttpError,
    message: (error: string) => string | { error: string }
  ): () => OutgoingHttpResponse {
    const statusCode = error.statusCode

    if (typeof statusCode !== 'number' || statusCode < 400 || statusCode > 599) {
      return () => serverErrorHttpResponse(message('Internal Server Error'))
    }

    // A server error says what the status says: the message stays in the log.
    const text = statusCode >= 500
      ? statuses.message[statusCode] ?? 'Internal Server Error'
      : error.statusMessage ?? error.message

    return () => createHttpResponse(message(text), statusCode, error.headers ?? {})
  }
}

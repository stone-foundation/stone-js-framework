import { ErrorOptions, RuntimeError } from '@stone-js/core'

/**
 * Thrown when no route matches the event.
 *
 * Carries `statusCode = 404`, so a handler that reads the status off the error answers what the
 * default one does. The router's own error handler matches this error by name and answers `404`; a
 * handler registered for the same name replaces it, and an error that declares nothing is an
 * internal error to it. A custom not-found page, for instance, would have answered `500`.
 */
export class RouteNotFoundError extends RuntimeError {
  /** Declared as a `number`, not as `404`, so a subclass may stand for another status. */
  readonly statusCode: number = 404

  constructor (message: string, options: ErrorOptions = {}) {
    super(message, options)
    this.name = 'RouteNotFoundError'
  }
}

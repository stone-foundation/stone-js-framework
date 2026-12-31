import { ErrorOptions, RuntimeError } from '@stone-js/core'

/**
 * Thrown when a route matches the path but not the method.
 *
 * Carries `statusCode = 405`, for the same reason {@link RouteNotFoundError} carries `404`: a
 * handler registered for this error's name replaces the router's, and must not turn a refused
 * method into an internal error.
 */
export class MethodNotAllowedError extends RuntimeError {
  /** Declared as a `number`, not as `405`, so a subclass may stand for another status. */
  readonly statusCode: number = 405

  constructor (message: string, options: ErrorOptions = {}) {
    super(message, options)
    this.name = 'MethodNotAllowedError'
  }
}

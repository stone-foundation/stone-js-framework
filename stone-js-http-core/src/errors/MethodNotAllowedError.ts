import { ErrorOptions, RuntimeError } from '@stone-js/core'

/**
 * MethodNotAllowed http error.
 *
 * Carries `statusCode = 405`, so a handler that reads the status off the error answers what the
 * default HTTP error handler does. That one tells the classes apart by name, and a handler registered
 * for the same name replaces it, a server-rendered application's error page for one. An error that
 * declares no status is an internal error to such a handler, and `throw new MethodNotAllowedError(...)`
 * answered `500`. Declared as a `number`, not as `405`, so a subclass may stand for another status.
 */
export class MethodNotAllowedError extends RuntimeError {
  readonly statusCode: number = 405

  constructor (message: string, options: ErrorOptions = {}) {
    super(message, options)
    this.name = 'MethodNotAllowedError'
  }
}

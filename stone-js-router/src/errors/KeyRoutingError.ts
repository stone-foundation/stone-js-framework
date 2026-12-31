import { ErrorOptions, IntegrationError } from '@stone-js/core'

/**
 * Thrown by the light key router: a key has no registered handler, a handler is malformed, or the
 * router is misconfigured (e.g. used alongside the full `@Routing`).
 *
 * Its `name` is the key of an adapter error handler (`stone.adapter.errorHandlers.KeyRoutingError`).
 */
export class KeyRoutingError extends IntegrationError {
  constructor (message: string, options: ErrorOptions = {}) {
    super(message, options)
    this.name = 'KeyRoutingError'
  }
}

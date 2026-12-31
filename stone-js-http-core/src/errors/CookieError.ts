import { ErrorOptions, RuntimeError } from '@stone-js/core'

/**
 * Options of a {@link CookieError}.
 */
export interface CookieErrorOptions extends ErrorOptions {
  /**
   * The status a client is answered when the error comes from what the client sent.
   *
   * Left out, the error is an internal one: signing a value with a weak secret is a mistake of the
   * application, and answers `500`.
   */
  statusCode?: number
}

/**
 * Custom error for cookie operations.
 *
 * A cookie that arrives with a signature that does not verify is not an internal error, it is a
 * request somebody tampered with, and it declares `statusCode = 400` the way the other HTTP errors
 * of this package declare theirs. Every other cookie error stays an internal error and declares none.
 */
export class CookieError extends RuntimeError {
  readonly statusCode?: number

  constructor (message: string, { statusCode, ...options }: CookieErrorOptions = {}) {
    super(message, options)
    this.name = 'CookieError'
    this.statusCode = statusCode
  }
}

import { ErrorOptions, IntegrationError } from '@stone-js/core'

/**
 * Custom error for AWS Lambda adapter operations.
 */
export class AwsLambdaHttpAdapterError extends IntegrationError {
  /**
   * The HTTP status the client is answered with, when the error is the client's doing
   * (an unreadable or oversized body) and not a failure of the server.
   * The error handler reads it before it falls back to a `500`.
   */
  readonly statusCode?: number

  constructor (message: string, options?: ErrorOptions & { statusCode?: number }) {
    super(message, options)
    this.name = 'AwsLambdaHttpAdapterError'
    this.statusCode = options?.statusCode
  }
}

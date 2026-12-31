import { ErrorHandler } from '@stone-js/core'
import { ValidationError } from '@stone-js/validation'

/**
 * A body that failed validation is the caller's mistake: 422, with what was wrong.
 */
@ErrorHandler({ error: ['ValidationError'] })
export class RefusedErrorHandler {
  handle (error: ValidationError): { statusCode: number, content: unknown } {
    return { statusCode: 422, content: { message: error.message, errors: error.toIssuesRecord() } }
  }
}

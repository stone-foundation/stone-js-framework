import { ValidationFailureBody } from './schemas'
import { ValidationError } from '@stone-js/validation'
import { ErrorHandler, IErrorHandler, Promiseable } from '@stone-js/core'
import { HTTP_UNPROCESSABLE_ENTITY, IncomingHttpEvent } from '@stone-js/http-core'

/**
 * ValidationErrorHandler
 *
 * Answers a failed schema with the 422 the contract advertises: a message and the issues keyed by
 * field (`body.title`). The validation module throws a `ValidationError` and says nothing about HTTP,
 * so the status is this application's decision, and it is stated here once.
 */
@ErrorHandler({ error: ['ValidationError'] })
export class ValidationErrorHandler implements IErrorHandler<IncomingHttpEvent> {
  handle (error: ValidationError, _event: IncomingHttpEvent): Promiseable<unknown> {
    const content: ValidationFailureBody = {
      message: 'The given data failed validation.',
      errors: error.toIssuesRecord()
    }

    return { statusCode: HTTP_UNPROCESSABLE_ENTITY, content }
  }
}

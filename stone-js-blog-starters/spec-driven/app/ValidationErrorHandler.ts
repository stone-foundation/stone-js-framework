import { ValidationError } from '@stone-js/validation'
import { ErrorHandler, IErrorHandler } from '@stone-js/core'
import { HTTP_UNPROCESSABLE_ENTITY, IncomingHttpEvent } from '@stone-js/http-core'

/**
 * ValidationErrorHandler
 *
 * The `422` row of the spec, written down instead of left to a default: a refused request answers
 * `422` with the reasons listed per place, in the shape `ValidationProblem` publishes in the contract.
 * It stays right if the framework one day answers `422` by itself, because an error handler of the
 * application wins over the default.
 */
@ErrorHandler({ error: ['ValidationError'] })
export class ValidationErrorHandler implements IErrorHandler<IncomingHttpEvent> {
  handle (error: ValidationError): unknown {
    return {
      statusCode: HTTP_UNPROCESSABLE_ENTITY,
      content: { message: error.message, errors: error.toIssuesRecord() }
    }
  }
}

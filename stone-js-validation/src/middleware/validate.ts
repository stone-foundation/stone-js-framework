import { Validator } from '../Validator'
import { validateEvent, ValidationRules } from '../validateEvent'
import { IncomingEvent, OutgoingResponse, FunctionalMiddleware, NextMiddleware } from '@stone-js/core'

/**
 * Builds a route middleware that validates the event's inputs before the handler runs.
 *
 * Attach it to any route's `middleware`, declarative
 * (`@Post('/users', { middleware: [validate({ body: CreateUserSchema })] })`) or imperative
 * (route definition `middleware: [validate({ ... })]`). On failure it throws a
 * `ValidationError`, which an HTTP application answers with `422` by default (add an error handler
 * for `ValidationError` to change the format, for instance a problem+json body with the field
 * errors); on success the handler runs untouched. The same schema works on the frontend via the
 * `Validator` service: one schema, both sides.
 *
 * A key is either a whole source of the request (`body`, `query` or `params`) or the name of one
 * input of the event (`{ email: EmailSchema }`, read with `event.get('email')`). The route
 * parameters are those of the request being served, because the router gives them to the route
 * before its middleware run.
 *
 * @param rules - The validation rules (event key → schema).
 * @returns A functional middleware.
 */
export function validate (rules: ValidationRules): FunctionalMiddleware<IncomingEvent, OutgoingResponse> {
  const validator = Validator.create()

  return async (event: IncomingEvent, next: NextMiddleware<IncomingEvent, OutgoingResponse>): Promise<OutgoingResponse> => {
    validateEvent(event, rules, validator)
    return await next(event)
  }
}

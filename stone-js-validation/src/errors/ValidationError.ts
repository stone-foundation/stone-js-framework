import { ValidationIssue } from '../declarations'
import { IntegrationError } from '@stone-js/core'
import type { ErrorOptions } from '@stone-js/core'

/**
 * Options for a {@link ValidationError}.
 */
export interface ValidationErrorOptions extends ErrorOptions {
  /** The normalised validation issues. */
  issues: ValidationIssue[]
}

/**
 * Thrown when a value fails validation.
 *
 * It carries the normalised {@link ValidationIssue}s so any layer can render them (an HTTP error
 * handler into problem+json, a CLI into a table, a form into field errors).
 *
 * It also carries `statusCode = 422`, the way `AuthorizationError` carries `403`: a deliberate
 * refusal of the input is not an internal error. An HTTP application therefore answers
 * `422 Unprocessable Entity` with no code of its own; an `@ErrorHandler` for `ValidationError` is
 * for changing the format (for instance a problem+json body with the field errors), and it wins
 * over the default. The number is a declaration, not an import: this package stays agnostic and
 * depends on no HTTP vocabulary.
 */
export class ValidationError extends IntegrationError {
  /** What a platform that has statuses answers by default: `422 Unprocessable Entity`. */
  readonly statusCode = 422

  /** The normalised validation issues. */
  readonly issues: ValidationIssue[]

  /**
   * @param message - The error message.
   * @param options - The error options, including the issues.
   */
  constructor (message: string, options: ValidationErrorOptions) {
    super(message, { code: 'VALIDATION_FAILED', ...options })
    this.name = 'ValidationError'
    this.issues = options.issues
  }

  /**
   * A plain, serialisable representation (suitable as a problem+json `errors` payload).
   *
   * @returns The issues keyed by dotted path.
   */
  toIssuesRecord (): Record<string, string[]> {
    return this.issues.reduce<Record<string, string[]>>((acc, issue) => {
      const key = issue.path.length > 0 ? issue.path.join('.') : '_'
      acc[key] = acc[key] ?? []
      acc[key].push(issue.message)
      return acc
    }, {})
  }
}

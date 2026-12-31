import { Validator } from './Validator'
import { readSource } from './sources'
import { ValidationError } from './errors/ValidationError'
import { IValidator, SchemaInput, ValidationIssue } from './declarations'

/**
 * A map of what to validate to the schema that validates it.
 *
 * A key is either one of the three whole sources of a request, `body`, `query` or `params`, or the
 * name of one input of the event.
 *
 * @example
 * ```ts
 * { body: NewTaskSchema, query: PageSchema }  // whole sources
 * { email: EmailSchema, age: AgeSchema }      // inputs of the event
 * ```
 */
export type ValidationRules = Record<string, SchemaInput>

/**
 * The minimal event shape the validator reads from, platform-agnostic.
 *
 * `get` is every event's generic accessor. `body`, `query` and `params` are what an event with a
 * request carries (an HTTP event, a browser event), and are read as wholes.
 */
export interface ReadableEvent {
  get: <T>(key: string) => T | undefined
  body?: unknown
  query?: unknown
  params?: unknown
  getBody?: <T>() => T | undefined
}

/**
 * Validates several inputs of an event at once against their schemas.
 *
 * For each `[key, schema]` it reads what the key names and collects every issue (each issue's path
 * is prefixed with its key). If any input fails, it throws a single {@link ValidationError}
 * carrying all the issues, so the caller sees the full picture, not just the first failure.
 *
 * What a key names matters. `body`, `query` and `params` are the whole sources of a request, read as
 * wholes, because a schema validates the payload, not one field of it: `{ body: NewTask }` validates
 * the body. `event.get('body')` would look for a field *named* body inside the body, which is a
 * different question and rejects every valid body. Any other key is one input, read with
 * `event.get(key)`, which is what a CLI argument or a message attribute is.
 *
 * Platform-agnostic: the event only needs a `get(key)` method, so it works for HTTP, CLI, browser
 * or any other context.
 *
 * Returns the **parsed** values, keyed as the rules were. A schema does not only accept or reject,
 * it coerces and strips: `z.coerce.number()` turns `"42"` into `42`, and a strict object drops the
 * keys you did not declare. Throwing the parsed value away and reading the raw input again is how
 * an application ends up validating one value and using another.
 *
 * @param event - The incoming event (anything with `get`; an HTTP or browser event also has its sources).
 * @param rules - The validation rules.
 * @param validator - The validator to use (defaults to a fresh stateless one).
 * @returns The parsed value for each rule.
 * @throws {ValidationError} When any input fails validation.
 */
export function validateEvent (
  event: ReadableEvent,
  rules: ValidationRules,
  validator: IValidator = Validator.create()
): Record<string, unknown> {
  const issues: ValidationIssue[] = []
  const parsed: Record<string, unknown> = {}

  for (const [key, schema] of Object.entries(rules)) {
    const result = validator.validate(schema, readSource(event, key))
    if (result.success) {
      parsed[key] = result.value
    } else {
      for (const issue of result.issues) {
        issues.push({ ...issue, path: [key, ...issue.path] })
      }
    }
  }

  if (issues.length > 0) {
    throw new ValidationError('The given data failed validation.', { issues })
  }

  return parsed
}

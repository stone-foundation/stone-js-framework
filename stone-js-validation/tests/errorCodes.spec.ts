import { IntegrationError } from '@stone-js/core'
import { ValidationError } from '../src/errors/ValidationError'

/**
 * `code` is the part of an error an application can match on without importing its class, and its
 * values are published: they do not change with the wording of a message.
 */
describe('the stable code of a validation failure', () => {
  const issues = [{ path: ['email'], message: 'Invalid email', code: 'invalid_string' }] as any

  it('is `VALIDATION_FAILED`, and the error is still an IntegrationError that carries its issues', () => {
    const error = new ValidationError('Validation failed', { issues })

    expect(error.code).toBe('VALIDATION_FAILED')
    expect(error.name).toBe('ValidationError')
    expect(error.statusCode).toBe(422)
    expect(error.issues).toEqual(issues)
    expect(error).toBeInstanceOf(IntegrationError)
  })

  it('lets the caller state a more precise code', () => {
    expect(new ValidationError('Validation failed', { issues, code: 'MORE_PRECISE' }).code).toBe('MORE_PRECISE')
  })
})

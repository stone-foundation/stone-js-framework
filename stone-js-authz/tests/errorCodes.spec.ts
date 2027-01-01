import { IntegrationError } from '@stone-js/core'
import { AuthorizationError } from '../src/errors/AuthorizationError'

/**
 * `code` is the part of an error an application can match on without importing its class, and its
 * values are published: they do not change with the wording of a message.
 */
describe('the stable codes of the errors of this module', () => {
  it('AuthorizationError carries the stable code `AUTHORIZATION_DENIED`, and is still an IntegrationError', () => {
    const error = new AuthorizationError('something happened')

    expect(error.code).toBe('AUTHORIZATION_DENIED')
    expect(error.name).toBe('AuthorizationError')
    expect(error).toBeInstanceOf(IntegrationError)
  })

  it('AuthorizationError lets the caller state a more precise code', () => {
    expect(new AuthorizationError('something happened', { code: 'MORE_PRECISE' }).code).toBe('MORE_PRECISE')
  })
})

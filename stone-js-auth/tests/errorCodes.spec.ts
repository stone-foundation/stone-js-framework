import { IntegrationError } from '@stone-js/core'
import { AuthenticationError, InsufficientScopeError, AuthConfigurationError } from '../src/errors/AuthErrors'

/**
 * `code` is the part of an error an application can match on without importing its class, and its
 * values are published: they do not change with the wording of a message.
 */
describe('the stable codes of the errors of this module', () => {
  it('AuthenticationError carries the stable code `AUTHENTICATION_FAILED`, and is still an IntegrationError', () => {
    const error = new AuthenticationError('something happened')

    expect(error.code).toBe('AUTHENTICATION_FAILED')
    expect(error.name).toBe('AuthenticationError')
    expect(error).toBeInstanceOf(IntegrationError)
  })

  it('AuthenticationError lets the caller state a more precise code', () => {
    expect(new AuthenticationError('something happened', { code: 'MORE_PRECISE' }).code).toBe('MORE_PRECISE')
  })

  it('InsufficientScopeError carries the stable code `INSUFFICIENT_SCOPE`, and is still an IntegrationError', () => {
    const error = new InsufficientScopeError('something happened')

    expect(error.code).toBe('INSUFFICIENT_SCOPE')
    expect(error.name).toBe('InsufficientScopeError')
    expect(error).toBeInstanceOf(IntegrationError)
  })

  it('InsufficientScopeError lets the caller state a more precise code', () => {
    expect(new InsufficientScopeError('something happened', { code: 'MORE_PRECISE' }).code).toBe('MORE_PRECISE')
  })

  it('AuthConfigurationError carries the stable code `AUTH_CONFIGURATION_ERROR`, and is still an IntegrationError', () => {
    const error = new AuthConfigurationError('something happened')

    expect(error.code).toBe('AUTH_CONFIGURATION_ERROR')
    expect(error.name).toBe('AuthConfigurationError')
    expect(error).toBeInstanceOf(IntegrationError)
  })

  it('AuthConfigurationError lets the caller state a more precise code', () => {
    expect(new AuthConfigurationError('something happened', { code: 'MORE_PRECISE' }).code).toBe('MORE_PRECISE')
  })
})

import { IntegrationError } from '@stone-js/core'
import { RateLimitConfigurationError } from '../src/errors/RateLimitConfigurationError'

/**
 * `code` is the part of an error an application can match on without importing its class, and its
 * values are published: they do not change with the wording of a message.
 */
describe('the stable codes of the errors of this module', () => {
  it('RateLimitConfigurationError carries the stable code `RATE_LIMIT_CONFIGURATION_ERROR`, and is still an IntegrationError', () => {
    const error = new RateLimitConfigurationError('something happened')

    expect(error.code).toBe('RATE_LIMIT_CONFIGURATION_ERROR')
    expect(error.name).toBe('RateLimitConfigurationError')
    expect(error).toBeInstanceOf(IntegrationError)
  })

  it('RateLimitConfigurationError lets the caller state a more precise code', () => {
    expect(new RateLimitConfigurationError('something happened', { code: 'MORE_PRECISE' }).code).toBe('MORE_PRECISE')
  })
})

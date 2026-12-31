import { IntegrationError } from '@stone-js/core'
import { CacheError } from '../src/errors/CacheError'

/**
 * `code` is the part of an error an application can match on without importing its class, and its
 * values are published: they do not change with the wording of a message.
 */
describe('the stable codes of the errors of this module', () => {
  it('CacheError carries the stable code `CACHE_ERROR`, and is still an IntegrationError', () => {
    const error = new CacheError('something happened')

    expect(error.code).toBe('CACHE_ERROR')
    expect(error.name).toBe('CacheError')
    expect(error).toBeInstanceOf(IntegrationError)
  })

  it('CacheError lets the caller state a more precise code', () => {
    expect(new CacheError('something happened', { code: 'MORE_PRECISE' }).code).toBe('MORE_PRECISE')
  })
})

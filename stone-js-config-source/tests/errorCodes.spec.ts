import { IntegrationError } from '@stone-js/core'
import { ConfigSourceError } from '../src/errors/ConfigSourceError'

/**
 * `code` is the part of an error an application can match on without importing its class, and its
 * values are published: they do not change with the wording of a message.
 */
describe('the stable codes of the errors of this module', () => {
  it('ConfigSourceError carries the stable code `CONFIG_SOURCE_ERROR`, and is still an IntegrationError', () => {
    const error = new ConfigSourceError('something happened')

    expect(error.code).toBe('CONFIG_SOURCE_ERROR')
    expect(error.name).toBe('ConfigSourceError')
    expect(error).toBeInstanceOf(IntegrationError)
  })

  it('ConfigSourceError lets the caller state a more precise code', () => {
    expect(new ConfigSourceError('something happened', { code: 'MORE_PRECISE' }).code).toBe('MORE_PRECISE')
  })
})

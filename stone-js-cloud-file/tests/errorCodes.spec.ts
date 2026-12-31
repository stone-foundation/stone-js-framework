import { IntegrationError } from '@stone-js/core'
import { CloudFileError } from '../src/errors/CloudFileError'

/**
 * `code` is the part of an error an application can match on without importing its class, and its
 * values are published: they do not change with the wording of a message.
 */
describe('the stable codes of the errors of this module', () => {
  it('CloudFileError carries the stable code `CLOUD_FILE_ERROR`, and is still an IntegrationError', () => {
    const error = new CloudFileError('something happened')

    expect(error.code).toBe('CLOUD_FILE_ERROR')
    expect(error.name).toBe('CloudFileError')
    expect(error).toBeInstanceOf(IntegrationError)
  })

  it('CloudFileError lets the caller state a more precise code', () => {
    expect(new CloudFileError('something happened', { code: 'MORE_PRECISE' }).code).toBe('MORE_PRECISE')
  })
})

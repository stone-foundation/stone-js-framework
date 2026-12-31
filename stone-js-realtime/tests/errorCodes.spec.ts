import { IntegrationError } from '@stone-js/core'
import { RealtimeError } from '../src/errors/RealtimeError'

/**
 * `code` is the part of an error an application can match on without importing its class, and its
 * values are published: they do not change with the wording of a message.
 */
describe('the stable codes of the errors of this module', () => {
  it('RealtimeError carries the stable code `REALTIME_ERROR`, and is still an IntegrationError', () => {
    const error = new RealtimeError('something happened')

    expect(error.code).toBe('REALTIME_ERROR')
    expect(error.name).toBe('RealtimeError')
    expect(error).toBeInstanceOf(IntegrationError)
  })

  it('RealtimeError lets the caller state a more precise code', () => {
    expect(new RealtimeError('something happened', { code: 'MORE_PRECISE' }).code).toBe('MORE_PRECISE')
  })
})

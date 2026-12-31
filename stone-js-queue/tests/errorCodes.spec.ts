import { IntegrationError } from '@stone-js/core'
import { QueueError } from '../src/errors/QueueError'

/**
 * `code` is the part of an error an application can match on without importing its class, and its
 * values are published: they do not change with the wording of a message.
 */
describe('the stable codes of the errors of this module', () => {
  it('QueueError carries the stable code `QUEUE_ERROR`, and is still an IntegrationError', () => {
    const error = new QueueError('something happened')

    expect(error.code).toBe('QUEUE_ERROR')
    expect(error.name).toBe('QueueError')
    expect(error).toBeInstanceOf(IntegrationError)
  })

  it('QueueError lets the caller state a more precise code', () => {
    expect(new QueueError('something happened', { code: 'MORE_PRECISE' }).code).toBe('MORE_PRECISE')
  })
})

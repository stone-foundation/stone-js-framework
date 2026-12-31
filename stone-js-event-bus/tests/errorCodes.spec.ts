import { IntegrationError } from '@stone-js/core'
import { EventBusError } from '../src/errors/EventBusError'

/**
 * `code` is the part of an error an application can match on without importing its class, and its
 * values are published: they do not change with the wording of a message.
 */
describe('the stable codes of the errors of this module', () => {
  it('EventBusError carries the stable code `EVENT_BUS_ERROR`, and is still an IntegrationError', () => {
    const error = new EventBusError('something happened')

    expect(error.code).toBe('EVENT_BUS_ERROR')
    expect(error.name).toBe('EventBusError')
    expect(error).toBeInstanceOf(IntegrationError)
  })

  it('EventBusError lets the caller state a more precise code', () => {
    expect(new EventBusError('something happened', { code: 'MORE_PRECISE' }).code).toBe('MORE_PRECISE')
  })
})

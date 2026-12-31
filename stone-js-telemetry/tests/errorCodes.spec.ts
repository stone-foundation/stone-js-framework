import { IntegrationError } from '@stone-js/core'
import { TelemetryError } from '../src/errors/TelemetryError'

/**
 * `code` is the part of an error an application can match on without importing its class, and its
 * values are published: they do not change with the wording of a message.
 */
describe('the stable codes of the errors of this module', () => {
  it('TelemetryError carries the stable code `TELEMETRY_ERROR`, and is still an IntegrationError', () => {
    const error = new TelemetryError('something happened')

    expect(error.code).toBe('TELEMETRY_ERROR')
    expect(error.name).toBe('TelemetryError')
    expect(error).toBeInstanceOf(IntegrationError)
  })

  it('TelemetryError lets the caller state a more precise code', () => {
    expect(new TelemetryError('something happened', { code: 'MORE_PRECISE' }).code).toBe('MORE_PRECISE')
  })
})

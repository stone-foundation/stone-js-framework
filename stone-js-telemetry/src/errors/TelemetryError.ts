import { ErrorOptions, IntegrationError } from '@stone-js/core'

/**
 * Error thrown by the telemetry module.
 */
export class TelemetryError extends IntegrationError {
  constructor (message: string, options: ErrorOptions = {}) {
    super(message, { code: 'TELEMETRY_ERROR', ...options })
    this.name = 'TelemetryError'
  }
}

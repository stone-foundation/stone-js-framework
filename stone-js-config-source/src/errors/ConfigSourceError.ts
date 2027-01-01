import { IntegrationError } from '@stone-js/core'
import type { ErrorOptions } from '@stone-js/core'

/**
 * Thrown when a config source cannot load, a driver SDK is missing, or a value cannot be parsed.
 */
export class ConfigSourceError extends IntegrationError {
  constructor (message: string, options: ErrorOptions = {}) {
    super(message, { code: 'CONFIG_SOURCE_ERROR', ...options })
    this.name = 'ConfigSourceError'
  }
}

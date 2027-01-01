import { IntegrationError } from '@stone-js/core'
import { I18nError } from '../src/errors/I18nError'

/**
 * `code` is the part of an error an application can match on without importing its class, and its
 * values are published: they do not change with the wording of a message.
 */
describe('the stable codes of the errors of this module', () => {
  it('I18nError carries the stable code `I18N_ERROR`, and is still an IntegrationError', () => {
    const error = new I18nError('something happened')

    expect(error.code).toBe('I18N_ERROR')
    expect(error.name).toBe('I18nError')
    expect(error).toBeInstanceOf(IntegrationError)
  })

  it('I18nError lets the caller state a more precise code', () => {
    expect(new I18nError('something happened', { code: 'MORE_PRECISE' }).code).toBe('MORE_PRECISE')
  })
})

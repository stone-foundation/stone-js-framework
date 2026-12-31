import { IntegrationError } from '@stone-js/core'
import { ResourceContractError } from '../src/errors/ResourceContractError'

/**
 * Every error a Stone.js module raises is an `IntegrationError` and carries a stable `code`: an
 * application catches the family once and matches the code without importing the class.
 */
describe('the contract error of a resource', () => {
  it('is an IntegrationError with the stable code `RESOURCE_CONTRACT_VIOLATION`', () => {
    const error = new ResourceContractError('The data breaks its contract', { issues: [{ message: 'Required', path: ['id'] }] })

    expect(error).toBeInstanceOf(IntegrationError)
    expect(error.code).toBe('RESOURCE_CONTRACT_VIOLATION')
    expect(error.name).toBe('ResourceContractError')
    expect(error.issues).toEqual([{ message: 'Required', path: ['id'] }])
  })

  it('lets the caller state a more precise code', () => {
    expect(new ResourceContractError('The data breaks its contract', { code: 'MORE_PRECISE' }).code).toBe('MORE_PRECISE')
  })
})

import { Service } from '@stone-js/core'
import { createTestApp, discoverAppModules } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'

/** Replaces the application's `taxService` with a service that adds a thousand instead of 20 percent. */
@Service({ alias: 'taxService' })
class ThousandTaxService {
  withTax (amount: number): number {
    return amount + 1000
  }
}

const receipt = async (amount: number, replacement?: unknown): Promise<any> => {
  const modules = await discoverAppModules()
  const app = await createTestApp({ modules: replacement === undefined ? modules : [...modules, replacement] })
  return await app.send(makeIncomingHttpEvent({ method: 'GET', url: `/receipts/${amount}` }))
}

describe('GET /receipts/:amount', () => {
  it.each([[100, 120], [50, 60], [0, 0]])('answers the total of %d with its tax: %d', async (amount, total) => {
    const response = await receipt(amount)

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ amount, total })
  })

  it('computes the total with the taxService of the container', async () => {
    const response = await receipt(100, ThousandTaxService)

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ amount: 100, total: 1100 })
  })
})

import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'

describe('Application', () => {
  it('adds the tax to an amount', async () => {
    const app = await createTestApp()

    const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/receipts/100' }))

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ amount: 100, total: 120 })
  })
})

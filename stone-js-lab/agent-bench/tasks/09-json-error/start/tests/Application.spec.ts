import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'

describe('Application', () => {
  it('answers an order that exists', async () => {
    const app = await createTestApp()

    const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/orders/ord-1' }))

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ id: 'ord-1', total: 42 })
  })
})

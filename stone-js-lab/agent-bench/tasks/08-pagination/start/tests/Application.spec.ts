import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'

describe('Application', () => {
  it('answers the items', async () => {
    const app = await createTestApp()

    const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/items' }))

    expect(response.statusCode).toBe(200)
    expect(response.json()).toHaveLength(120)
  })
})

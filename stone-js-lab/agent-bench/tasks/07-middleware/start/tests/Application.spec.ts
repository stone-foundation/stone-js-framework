import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'

describe('Application', () => {
  it('answers the ping', async () => {
    const app = await createTestApp()

    const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/ping' }))

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ pong: true })
  })
})

import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'

describe('Application', () => {
  it('answers anyone on /public', async () => {
    const app = await createTestApp()

    const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/public' }))

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ open: true })
  })
})

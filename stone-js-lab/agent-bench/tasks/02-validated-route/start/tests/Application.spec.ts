import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'

describe('Application', () => {
  it('lists the tasks', async () => {
    const app = await createTestApp()

    const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/tasks' }))

    expect(response.statusCode).toBe(200)
    expect(response.json()).toHaveLength(1)
  })
})

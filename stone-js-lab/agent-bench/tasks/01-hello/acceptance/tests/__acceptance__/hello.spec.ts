import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'

describe('GET /hello', () => {
  it('answers 200 with the greeting as JSON', async () => {
    const app = await createTestApp()

    const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/hello' }))

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ message: 'Hello from Stone.js' })
  })

  it('answers 404 on any other path', async () => {
    const app = await createTestApp()

    const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/goodbye' }))

    expect(response.statusCode).toBe(404)
  })

  it('answers 404 on the root', async () => {
    const app = await createTestApp()

    const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/' }))

    expect(response.statusCode).toBe(404)
  })
})

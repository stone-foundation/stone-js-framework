import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'

/**
 * One application, two kinds of answer: a rendered page and a route, through the same kernel.
 */
describe('Pages and routes of one application (integration)', () => {
  it('renders the page', async () => {
    const app = await createTestApp()

    const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/' }))

    expect(response.statusCode).toBe(200)
    expect(response.html()).toContain('Pages and routes, one application')
  })

  it('answers the route of the controller with JSON', async () => {
    const app = await createTestApp()

    const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/tasks' }))

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ tasks: [{ id: 1, title: 'Read the lab' }] })
  })

  it('answers a route over a method the page does not have', async () => {
    const app = await createTestApp()

    const response = await app.send(makeIncomingHttpEvent({ method: 'POST', url: '/tasks', body: {} }))

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ created: true })
  })
})

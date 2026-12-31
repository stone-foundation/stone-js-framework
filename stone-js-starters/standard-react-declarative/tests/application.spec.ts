import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'

/**
 * The whole application, booted in memory and asked a real question.
 *
 * Nothing is mocked and nothing is listed: `createTestApp()` discovers `app/**`, and the event goes
 * through the same kernel production runs. If this passes the application works; if it fails the
 * application is broken. That is the only kind of test worth shipping in a starter — the previous one
 * stubbed out the framework's own decorators, which meant it could pass while nothing worked.
 */
describe('Pages', () => {
  it('renders the home page, data included', async () => {
    const app = await createTestApp()

    const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/?name=Ada' }))

    expect(response.statusCode).toBe(200)
    // A page is a handler, so a rendered page is a response whose body is HTML. Query that HTML with
    // whatever you already use (happy-dom, jsdom, Testing Library): none is bundled here.
    expect(response.html()).toContain('Ada')
  })

  it('renders the name in the path, as the route says', async () => {
    const app = await createTestApp()

    const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/Grace' }))

    expect(response.statusCode).toBe(200)
    expect(response.html()).toContain('Grace')
  })

  it('does not take the name from a body: a request does not get to name itself that way', async () => {
    const app = await createTestApp()

    const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/', body: { name: 'Mallory' } }))

    expect(response.statusCode).toBe(200)
    expect(response.html()).toContain('World')
    expect(response.html()).not.toContain('Mallory')
  })

  it('renders without a name', async () => {
    const app = await createTestApp()

    const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/' }))

    expect(response.statusCode).toBe(200)
  })
})

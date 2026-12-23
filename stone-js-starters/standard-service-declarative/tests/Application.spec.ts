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
describe('Application', () => {
  it('answers the caller', async () => {
    const app = await createTestApp()

    const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/?name=Ada' }))

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({ message: expect.stringContaining('Ada') })
  })

  it('greets the name in the path, as the route says, and the name in the query string too', async () => {
    const app = await createTestApp()

    const inPath = await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/Grace' }))
    const inQuery = await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/?name=Ada' }))

    expect(inPath.json()).toMatchObject({ message: expect.stringContaining('Grace') })
    expect(inQuery.json()).toMatchObject({ message: expect.stringContaining('Ada') })
  })

  it('does not take the name from a body: a request does not get to name itself that way', async () => {
    const app = await createTestApp()

    const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/', body: { name: 'Mallory' } }))

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({ message: expect.stringContaining('World') })
    expect(JSON.stringify(response.json())).not.toContain('Mallory')
  })

  it('answers when nobody says who they are', async () => {
    const app = await createTestApp()

    const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/' }))

    expect(response.statusCode).toBe(200)
  })
})

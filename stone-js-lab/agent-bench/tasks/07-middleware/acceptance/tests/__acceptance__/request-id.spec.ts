import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'

const ask = async (url: string, headers: Record<string, string> = {}): Promise<any> => {
  const app = await createTestApp()
  return await app.send(makeIncomingHttpEvent({ method: 'GET', url, headers }))
}

describe('the x-request-id header', () => {
  it('echoes the id the request came with', async () => {
    const response = await ask('/ping', { 'x-request-id': 'abc-123' })

    expect(response.statusCode).toBe(200)
    expect(response.getHeader('x-request-id')).toBe('abc-123')
  })

  it('is a new unique id when the request had none', async () => {
    const first = (await ask('/ping')).getHeader('x-request-id')
    const second = (await ask('/ping')).getHeader('x-request-id')

    expect(typeof first).toBe('string')
    expect(first.length).toBeGreaterThan(7)
    expect(second).not.toBe(first)
  })

  it('is also on the answer to a path that does not exist', async () => {
    const response = await ask('/nowhere', { 'x-request-id': 'lost-1' })

    expect(response.statusCode).toBe(404)
    expect(response.getHeader('x-request-id')).toBe('lost-1')
  })

  it('leaves the existing route as it was', async () => {
    const response = await ask('/ping')

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ pong: true })
  })
})

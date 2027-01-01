import { serveFetchApp } from './serveApp'
import { noContentHttpResponse, createHttpResponse } from '@stone-js/http-core'

describe('a response that carries no body', () => {
  it('answers 204 to a DELETE', async () => {
    const handle = await serveFetchApp(() => noContentHttpResponse())
    const response = await handle(new Request('https://example.test/orders/1', { method: 'DELETE' }))

    expect(response.status).toBe(204)
    expect(await response.text()).toBe('')
    expect(response.headers.get('content-type')).toBeNull()
  })

  it('answers 304 to a conditional GET', async () => {
    const handle = await serveFetchApp(() => createHttpResponse('hello', 200, { ETag: '"v1"' }))
    const response = await handle(new Request('https://example.test/orders', { headers: { 'if-none-match': '"v1"' } }))

    expect(response.status).toBe(304)
    expect(await response.text()).toBe('')
  })

  it('answers 205 (reset content) without a body', async () => {
    const handle = await serveFetchApp(() => createHttpResponse(undefined, 205))
    const response = await handle(new Request('https://example.test/form', { method: 'POST' }))

    expect(response.status).toBe(205)
    expect(await response.text()).toBe('')
  })

  it('still answers a plain 200 with its body', async () => {
    const handle = await serveFetchApp(() => ({ hello: 'world' }))
    const response = await handle(new Request('https://example.test/'))

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ hello: 'world' })
  })
})

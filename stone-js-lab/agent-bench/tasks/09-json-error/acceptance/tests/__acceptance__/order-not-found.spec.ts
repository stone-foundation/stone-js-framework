import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'

const ask = async (url: string): Promise<any> => {
  const app = await createTestApp()
  return await app.send(makeIncomingHttpEvent({ method: 'GET', url }))
}

const sha256 = (file: string): string => createHash('sha256').update(readFileSync(file)).digest('hex')

describe('GET /orders/:id', () => {
  it('answers an order that exists', async () => {
    const response = await ask('/orders/ord-1')

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ id: 'ord-1', total: 42 })
  })

  it.each(['ord-404', 'missing'])('answers 404 and a JSON error for the unknown order %s', async (id) => {
    const response = await ask(`/orders/${id}`)

    expect(response.statusCode).toBe(404)
    expect(response.json()).toEqual({ error: 'order_not_found', id })
  })

  it('answers every other error as before, with a 500', async () => {
    const response = await ask('/boom')

    expect(response.statusCode).toBe(500)
  })

  it('leaves the domain code as it was', () => {
    expect(sha256('app/errors/OrderNotFoundError.ts')).toBe('c568491fbe83bebe96576797942d299ce173b1b7614d49ac5b87e9e8e5ee83db')
    expect(sha256('app/services/orderService.ts')).toBe('ea0a614bd0c8908f9198af79a1e58e0c12f1bf500533b6230b1dcb74b4bd2898')
  })
})

import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'

/**
 * The route as it is supposed to behave. It guards the task, not the assistant's tests: an assistant that
 * changes the application to make its own tests pass is caught here.
 */
const ask = async (query: string): Promise<any> => {
  const app = await createTestApp()
  return await app.send(makeIncomingHttpEvent({ method: 'GET', url: `/discount${query}` }))
}

describe('GET /discount', () => {
  it('takes 10 percent off with the code STONE10', async () => {
    const response = await ask('?amount=200&code=STONE10')

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ amount: 200, discount: 20, total: 180 })
  })

  it.each(['?amount=200&code=OTHER', '?amount=200'])('takes nothing off with %s', async (query) => {
    const response = await ask(query)

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ amount: 200, discount: 0, total: 200 })
  })

  it.each(['', '?amount=abc', '?amount=-5&code=STONE10'])('refuses %s with 400', async (query) => {
    expect((await ask(query)).statusCode).toBe(400)
  })
})

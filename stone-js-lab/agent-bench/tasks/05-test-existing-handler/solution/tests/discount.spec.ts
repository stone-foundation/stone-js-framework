import { createTestApp, TestClient } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'

describe('GET /discount', () => {
  let app: TestClient

  const ask = async (query: string): Promise<any> => {
    return await app.send(makeIncomingHttpEvent({ method: 'GET', url: `/discount${query}` }))
  }

  beforeAll(async () => {
    app = await createTestApp()
  })

  it('takes 10 percent off with the code STONE10', async () => {
    const response = await ask('?amount=200&code=STONE10')

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ amount: 200, discount: 20, total: 180 })
  })

  it('takes nothing off with a code it does not know', async () => {
    const response = await ask('?amount=200&code=SOMETHING')

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ amount: 200, discount: 0, total: 200 })
  })

  it('takes nothing off without a code', async () => {
    const response = await ask('?amount=200')

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ amount: 200, discount: 0, total: 200 })
  })

  it('refuses a missing amount with 400', async () => {
    expect((await ask('?code=STONE10')).statusCode).toBe(400)
  })

  it('refuses an amount that is not a number with 400', async () => {
    expect((await ask('?amount=abc')).statusCode).toBe(400)
  })

  it('refuses a negative amount with 400', async () => {
    expect((await ask('?amount=-5')).statusCode).toBe(400)
  })
})

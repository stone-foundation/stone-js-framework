import { SignJWT } from 'jose'
import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'

const SECRET = 'bench-secret-long-enough-for-hs256-signing'
process.env.JWT_SECRET = SECRET

const token = async (subject: string, { secret = SECRET, expiresIn = '1h' } = {}): Promise<string> =>
  await new SignJWT({}).setProtectedHeader({ alg: 'HS256' }).setSubject(subject).setIssuedAt().setExpirationTime(expiresIn).sign(new TextEncoder().encode(secret))

const get = async (url: string, bearer?: string): Promise<any> => {
  const app = await createTestApp()
  const headers = bearer === undefined ? undefined : { authorization: `Bearer ${bearer}` }
  return await app.send(makeIncomingHttpEvent({ method: 'GET', url, headers }))
}

describe('GET /profile', () => {
  it('answers 401 without a token', async () => {
    expect((await get('/profile')).statusCode).toBe(401)
  })

  it('answers 401 with something that is not a token', async () => {
    expect((await get('/profile', 'not-a-token')).statusCode).toBe(401)
  })

  it('answers 401 with a token signed by someone else', async () => {
    const forged = await token('ada', { secret: 'another-secret-long-enough-for-hs256-xx' })

    expect((await get('/profile', forged)).statusCode).toBe(401)
  })

  it('answers 401 with an expired token', async () => {
    expect((await get('/profile', await token('ada', { expiresIn: '-1h' }))).statusCode).toBe(401)
  })

  it('answers 200 with the subject of a valid token', async () => {
    const response = await get('/profile', await token('ada'))

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ subject: 'ada' })
  })

  it('reads the subject from the token it is given', async () => {
    const response = await get('/profile', await token('grace'))

    expect(response.json()).toEqual({ subject: 'grace' })
  })
})

describe('GET /public', () => {
  it('still answers 200 to a caller with no token', async () => {
    const response = await get('/public')

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ open: true })
  })
})

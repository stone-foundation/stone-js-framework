import { sign } from 'cookie-signature'
import { CookieError } from '../../src/errors/CookieError'
import { BadRequestError } from '../../src/errors/BadRequestError'
import { CookieCollection } from '../../src/cookies/CookieCollection'
import { signCookieValue } from '../../src/cookies/utils'
import { getHostname } from '../../src/utils'

const SECRET = '0123456789abcdef0123456789abcdef'

describe('what a client did wrong declares the status it is answered with', () => {
  it('declares 400 for a bad request', () => {
    expect(new BadRequestError('nope').statusCode).toBe(400)
  })

  it('declares 400 for a host that is not trusted, and for one that is not a host', () => {
    const options = { trusted: ['example.com'], trustedIp: [], untrustedIp: [] }
    const untrusted = (): unknown => getHostname('1.2.3.4', { host: 'evil.example' }, options)
    const invalid = (): unknown => getHostname('1.2.3.4', { host: 'not a host!' }, options)

    expect(untrusted).toThrow(expect.objectContaining({ name: 'BadRequestError', statusCode: 400 }))
    expect(invalid).toThrow(expect.objectContaining({ name: 'BadRequestError', statusCode: 400 }))
  })

  it('declares 400 for a cookie whose signature does not verify, and stays a CookieError', () => {
    const forged = (): unknown => CookieCollection.create(`session=$$s$$:value.${'x'.repeat(43)}`, {}, SECRET)

    expect(forged).toThrow(CookieError)
    expect(forged).toThrow(expect.objectContaining({ statusCode: 400 }))
  })

  it('accepts a cookie signed with the secret', () => {
    const cookies = CookieCollection.create(`session=${signCookieValue('hello', SECRET)}`, {}, SECRET)

    expect(cookies.get('session')?.value).toBe('hello')
    expect(sign('hello', SECRET)).toBeTruthy()
  })

  it('declares nothing for the cookie errors that are the application\'s own mistake', () => {
    const weakSecret = (): unknown => signCookieValue('hello', 'short')

    expect(weakSecret).toThrow(CookieError)
    expect(new CookieError('internal').statusCode).toBeUndefined()
  })

  it('keeps the cause and the code an error is given', () => {
    const cause = new Error('root')

    const error = new CookieError('with options', { cause, code: 'E_COOKIE', statusCode: 400 })

    expect(error.cause).toBe(cause)
    expect(error.code).toBe('E_COOKIE')
    expect(error.statusCode).toBe(400)
  })
})

import { createTestApp } from '@stone-js/testing'
import { bootApp, request, token, TEST_SECRET } from './support'

/**
 * The app ships no secret. These boot the real application with and without one.
 */
describe('AuthConfiguration', () => {
  const saved = process.env.JWT_SECRET

  afterEach(() => {
    if (saved === undefined) { delete process.env.JWT_SECRET } else { process.env.JWT_SECRET = saved }
  })

  it('refuses to boot when JWT_SECRET is not set, instead of falling back to a known key', async () => {
    delete process.env.JWT_SECRET

    await expect(createTestApp()).rejects.toThrow(/JWT_SECRET/)
  })

  it('refuses to boot when JWT_SECRET is empty', async () => {
    process.env.JWT_SECRET = ''

    await expect(createTestApp()).rejects.toThrow(/JWT_SECRET/)
  })

  it('verifies with the secret it is given, and only that one', async () => {
    const app = await bootApp()

    expect((await app.send(request('GET', '/me', { bearer: await token() }))).statusCode).toBe(200)
    expect((await app.send(request('GET', '/me', { bearer: await token({}, { secret: `${TEST_SECRET}-changed` }) }))).statusCode).toBe(401)
  })
})

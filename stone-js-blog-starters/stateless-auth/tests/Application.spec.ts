import { OutgoingHttpResponse } from '@stone-js/http-core'
import { bootApp, request, token } from './support'

/**
 * The whole application, booted in memory and asked real questions.
 *
 * Nothing is mocked: `createTestApp()` discovers `app/**` and every event goes through the kernel
 * production runs, including the `@Auth()` middleware that verifies the Bearer token. If these pass,
 * the guards guard; if one fails, the app is broken, whatever the types say.
 */
describe('stateless auth', () => {
  let app: Awaited<ReturnType<typeof bootApp>>

  beforeAll(async () => { app = await bootApp() })

  describe('GET /me (auth: true)', () => {
    it('rejects an anonymous caller with 401', async () => {
      const response = await app.send(request('GET', '/me'))

      expect(response.statusCode).toBe(401)
      expect(response.json()).toEqual({ error: 'Authentication required.', code: 'AUTHENTICATION_FAILED' })
    })

    it('answers a valid token with the principal, as JSON', async () => {
      const response = await app.send<OutgoingHttpResponse>(request('GET', '/me', { bearer: await token() }))

      expect(response.statusCode).toBe(200)
      expect(String(response.headers.get('content-type'))).toContain('application/json')
      expect(response.json()).toMatchObject({ sub: 'ana', iss: 'https://issuer.example', aud: 'tasks-api', scope: 'tasks:read tasks:write' })
    })

    it('does not let the caller choose who they are', async () => {
      const bearer = await token()

      // The principal is read with getUser(), from the verified token. event.get('user') would read
      // the query string and the body, which the caller writes.
      const query = await app.send(request('GET', '/me?user=evil&sub=evil', { bearer }))
      expect(query.json()).toMatchObject({ sub: 'ana' })

      const anonymous = await app.send(request('GET', '/me?user=evil'))
      expect(anonymous.statusCode).toBe(401)
    })
  })

  describe('GET /tasks (requireAuth)', () => {
    it('rejects an anonymous caller with 401', async () => {
      const response = await app.send(request('GET', '/tasks'))

      expect(response.statusCode).toBe(401)
    })

    it('lets a caller with any valid token in, and names them', async () => {
      const response = await app.send(request('GET', '/tasks', { bearer: await token({ scope: 'tasks:read' }) }))

      expect(response.statusCode).toBe(200)
      expect(response.json()).toEqual({ owner: 'ana', tasks: [] })
    })
  })

  describe('POST /tasks (requireScopes)', () => {
    it('rejects an anonymous caller with 401', async () => {
      const response = await app.send(request('POST', '/tasks', { body: { title: 'x' } }))

      expect(response.statusCode).toBe(401)
    })

    it('rejects a token without tasks:write with 403', async () => {
      const response = await app.send(request('POST', '/tasks', { bearer: await token({ scope: 'tasks:read' }), body: { title: 'x' } }))

      expect(response.statusCode).toBe(403)
      expect(response.json()).toEqual({ error: 'Missing required scope(s): tasks:write.', code: 'INSUFFICIENT_SCOPE' })
    })

    it('creates with tasks:write, whether the scope is a string or an array', async () => {
      for (const scope of ['tasks:write', 'tasks:read tasks:write', ['tasks:read', 'tasks:write']]) {
        const response = await app.send(request('POST', '/tasks', { bearer: await token({ scope }), body: { title: 'Ship it' } }))

        expect(response.statusCode).toBe(201)
        expect(response.json()).toEqual({ created: 'Ship it', by: 'ana' })
      }
    })

    it('names the caller from the token, not from the request', async () => {
      const bearer = await token()

      const response = await app.send(request('POST', '/tasks?user=admin', { bearer, body: { title: 'x', user: 'admin', sub: 'admin' } }))

      expect(response.statusCode).toBe(201)
      expect(response.json()).toEqual({ created: 'x', by: 'ana' })
    })
  })

  describe('a token the boundary must refuse (401, on every route)', () => {
    const refused: Array<[string, () => Promise<string>]> = [
      ['garbage', async () => 'nope'],
      ['signed with another secret', async () => await token({}, { secret: 'another-secret-another-secret-another-secret!' })],
      ['expired', async () => await token({}, { expiresIn: Math.floor(Date.now() / 1000) - 3600 })],
      ['from another issuer', async () => await token({}, { issuer: 'https://other.example' })],
      ['meant for another audience', async () => await token({}, { audience: 'billing-api' })],
      ['signed with an algorithm the app did not accept', async () => await token({}, { alg: 'HS512' })]
    ]

    it.each(refused)('%s', async (label, make) => {
      const bearer = await make()

      for (const url of ['/me', '/tasks']) {
        const response = await app.send(request('GET', url, { bearer }))
        expect(response.statusCode, `${url} with a token that is ${label}`).toBe(401)
      }
    })

    it('an unsigned token (alg none)', async () => {
      const part = (value: object): string => Buffer.from(JSON.stringify(value)).toString('base64url')
      const unsigned = `${part({ alg: 'none', typ: 'JWT' })}.${part({ sub: 'root', iss: 'https://issuer.example', aud: 'tasks-api', scope: 'tasks:write', exp: Math.floor(Date.now() / 1000) + 3600 })}.`

      const response = await app.send(request('GET', '/me', { bearer: unsigned }))

      expect(response.statusCode).toBe(401)
    })
  })

  it('does not read the token from the query string', async () => {
    const response = await app.send(request('GET', `/me?Authorization=Bearer%20${await token()}`))

    expect(response.statusCode).toBe(401)
  })

  it('keeps nothing between two requests: a token is checked every time', async () => {
    const bearer = await token()

    expect((await app.send(request('GET', '/me', { bearer }))).statusCode).toBe(200)
    expect((await app.send(request('GET', '/me'))).statusCode).toBe(401)
    expect((await app.send(request('GET', '/me', { bearer }))).statusCode).toBe(200)
  })
})

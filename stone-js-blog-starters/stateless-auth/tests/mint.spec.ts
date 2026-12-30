import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { bootApp, request, TEST_SECRET } from './support'

const script = fileURLToPath(new URL('../scripts/mint.mjs', import.meta.url))

const mint = (args: string[]): string =>
  execFileSync(process.execPath, [script, ...args], { env: { PATH: process.env.PATH, JWT_SECRET: TEST_SECRET }, encoding: 'utf8' }).trim()

/**
 * `npm run token` is what the README tells the reader to type, so it must produce a token the app
 * accepts. The issuer and audience live in two places (the script and AuthConfiguration); this is
 * the test that keeps them in step.
 */
describe('scripts/mint.mjs', () => {
  it('mints a token the running app accepts, with the scopes it was asked for', async () => {
    const app = await bootApp()
    const bearer = mint(['bob', 'tasks:write'])

    const me = await app.send(request('GET', '/me', { bearer }))
    expect(me.statusCode).toBe(200)
    expect(me.json()).toMatchObject({ sub: 'bob', scope: 'tasks:write' })

    const created = await app.send(request('POST', '/tasks', { bearer, body: { title: 'x' } }))
    expect(created.statusCode).toBe(201)
    expect(created.json()).toEqual({ created: 'x', by: 'bob' })
  })

  it('mints a read-write token for ana by default', async () => {
    const app = await bootApp()

    const response = await app.send(request('GET', '/me', { bearer: mint([]) }))

    expect(response.json()).toMatchObject({ sub: 'ana', scope: 'tasks:read tasks:write' })
  })

  it('refuses to mint without a secret, and says why', () => {
    expect(() => execFileSync(process.execPath, [script], { env: { PATH: process.env.PATH }, encoding: 'utf8', stdio: 'pipe' })).toThrow(/JWT_SECRET is not set/)
  })
})

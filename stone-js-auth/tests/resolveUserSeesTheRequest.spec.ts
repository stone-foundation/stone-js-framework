import { URL } from 'node:url'
import { HttpMethods, IncomingHttpEvent } from '@stone-js/http-core'
import { Authenticator } from '../src/Authenticator'
import { AuthenticateMiddleware } from '../src/middleware/AuthenticateMiddleware'

const SECRET = 'a-shared-secret-long-enough-for-hs256-signing-0123456789'

describe('resolveUser', () => {
  it('is given the request the token arrived on, not the claims alone', async () => {
    // Turning a token subject into the application's user often depends on the request: the channel
    // the caller came through, their address, their language, all needed to provision a first
    // account. With the claims alone, an application had to run a second middleware before this one
    // and verify the same token a second time to learn them.
    const authenticator = Authenticator.create({ secret: SECRET })
    const token = await authenticator.sign({ sub: 'user-1' })
    const resolveUser = async (claims: any, event?: any): Promise<unknown> => ({
      id: claims.sub,
      channel: event?.getHeader?.('x-channel')
    })
    const middleware = new AuthenticateMiddleware({
      authenticator,
      blueprint: { get: (key: string, fallback?: unknown) => key === 'stone.auth' ? { resolveUser } : fallback } as any
    })
    const event: any = IncomingHttpEvent.create({
      url: new URL('http://localhost/tasks'),
      method: HttpMethods.GET,
      headers: { Authorization: `Bearer ${token}`, 'x-channel': 'back-office' }
    } as any)

    await middleware.handle(event, (async () => 'ok') as any)

    expect(event.getUser()).toEqual({ id: 'user-1', channel: 'back-office' })
  })

  it('still serves a resolver that only reads the claims', async () => {
    const authenticator = Authenticator.create({ secret: SECRET })
    const token = await authenticator.sign({ sub: 'user-2', role: 'admin' })
    const middleware = new AuthenticateMiddleware({
      authenticator,
      blueprint: { get: (key: string, fallback?: unknown) => key === 'stone.auth' ? { resolveUser: (claims: any) => ({ id: claims.sub, role: claims.role }) } : fallback } as any
    })
    const event: any = IncomingHttpEvent.create({
      url: new URL('http://localhost/tasks'),
      method: HttpMethods.GET,
      headers: { Authorization: `Bearer ${token}` }
    } as any)

    await middleware.handle(event, (async () => 'ok') as any)

    expect(event.getUser()).toEqual({ id: 'user-2', role: 'admin' })
  })

  it('runs the README example: the first account is provisioned from the claims and the request, and found again afterwards', async () => {
    // The shape the README teaches, with an application-owned store in place of `users`.
    const accounts = new Map<string, { id: string, language: string | undefined }>()
    const users = {
      findOrCreateBySubject: async (subject: string, defaults: { language?: string }) => {
        const found = accounts.get(subject) ?? { id: `account-${accounts.size + 1}`, language: defaults.language }
        accounts.set(subject, found)
        return found
      }
    }
    const authenticator = Authenticator.create({ secret: SECRET })
    const token = await authenticator.sign({ sub: 'user-3' })
    const middleware = new AuthenticateMiddleware({
      authenticator,
      blueprint: {
        get: (key: string, fallback?: unknown) => key === 'stone.auth'
          ? { resolveUser: async (claims: any, event: any) => await users.findOrCreateBySubject(claims.sub, { language: event.getHeader('accept-language') }) }
          : fallback
      } as any
    })
    const request = (language: string): any => IncomingHttpEvent.create({
      url: new URL('http://localhost/tasks'),
      method: HttpMethods.GET,
      headers: { Authorization: `Bearer ${token}`, 'accept-language': language }
    } as any)

    const first = request('fr')
    await middleware.handle(first, (async () => 'ok') as any)
    const second = request('en')
    await middleware.handle(second, (async () => 'ok') as any)

    expect(first.getUser()).toEqual({ id: 'account-1', language: 'fr' })
    expect(second.getUser()).toEqual({ id: 'account-1', language: 'fr' })
  })
})

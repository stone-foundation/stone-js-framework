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
})

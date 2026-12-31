import { createHttpResponse, jsonHttpResponse } from '@stone-js/http-core'
import { RunningApp, send, serveHandler } from './helpers/serveApp'

const SECRET = 'a-secret-that-is-at-least-thirty-two-chars-long'

describe('a cookie read from the request, when a secret is configured, on a real server', () => {
  let app: RunningApp | undefined

  afterEach(async () => {
    await app?.stop()
    app = undefined
  })

  /** An application that sets `sid` on `/login` and reports the `sid` and `theme` it reads on `/whoami`. */
  const serve = async (secret: string | undefined): Promise<string> => {
    app = await serveHandler((event: any) => {
      if (event.pathname === '/login') { return createHttpResponse('ok').setCookie('sid', 'user-42') }

      return jsonHttpResponse({
        sid: event.getCookie('sid')?.value ?? null,
        theme: event.getCookie('theme')?.value ?? null,
        has: event.hasCookie('sid')
      })
    }, {
      configure: (blueprint) => { secret !== undefined && blueprint.set('stone.http.cookie.secret', secret) }
    })

    return app.url
  }

  /** What the server reads, for a request that sends `cookie`. */
  const whoami = async (url: string, cookie: string): Promise<{ status: number, body: any }> => {
    const response = await send(`${url}/whoami`, { headers: { cookie } })

    return { status: response.status, body: response.body.length > 0 ? JSON.parse(response.body.toString()) : undefined }
  }

  it('is read when the server signed it, which is the way the server sets every cookie', async () => {
    const url = await serve(SECRET)
    const issued = (await send(`${url}/login`)).headers['set-cookie']?.[0].split(';')[0] ?? ''

    expect(issued).toMatch(/^sid=/)
    expect((await whoami(url, issued)).body).toMatchObject({ sid: 'user-42', has: true })
  })

  it('is not read when it is not signed: a value the client wrote is not a value the server set', async () => {
    // Measured before the fix: `Cookie: sid=user-1` was read as `user-1` even though a secret was
    // configured and the server signs every cookie it sets. An application that reads an identifier
    // from a signed cookie could be handed any identifier by whoever typed it.
    const url = await serve(SECRET)

    expect((await whoami(url, 'sid=user-1')).body).toEqual({ sid: null, theme: null, has: false })
  })

  it('is not read when its signature is the one of another value, and the request is refused as tampered', async () => {
    const url = await serve(SECRET)
    const issued = (await send(`${url}/login`)).headers['set-cookie']?.[0].split(';')[0] ?? ''
    const forged = issued.slice(0, -3) + (issued.endsWith('AAA') ? 'BBB' : 'AAA')

    expect((await whoami(url, forged)).status).toBe(400)
  })

  it('does not stop the other cookies of the request from being read as the ones they are', async () => {
    const url = await serve(SECRET)
    const issued = (await send(`${url}/login`)).headers['set-cookie']?.[0].split(';')[0] ?? ''

    // `theme` is not signed, so it is not read: only `sid` is, and it is still read.
    expect((await whoami(url, `theme=dark; ${issued}`)).body).toEqual({ sid: 'user-42', theme: null, has: true })
  })

  it('reads a cookie that is not signed when no secret is configured, as it always did', async () => {
    const url = await serve(undefined)

    expect((await whoami(url, 'sid=user-1; theme=dark')).body).toEqual({ sid: 'user-1', theme: 'dark', has: true })
  })

  it('reads a cookie that is not signed when the secret is too short to sign with, which nothing was signed with', async () => {
    const url = await serve('too-short')

    expect((await whoami(url, 'sid=user-1')).body).toMatchObject({ sid: 'user-1' })
  })
})

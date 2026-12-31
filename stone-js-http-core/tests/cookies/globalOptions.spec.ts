import { Config } from '@stone-js/config'
import { IBlueprint, IContainer } from '@stone-js/core'
import { CookieOptions, CookieSameSite, HttpMethods } from '../../src/declarations'
import { IncomingHttpEvent } from '../../src/IncomingHttpEvent'
import { CookieCollection } from '../../src/cookies/CookieCollection'
import { OutgoingHttpResponse } from '../../src/OutgoingHttpResponse'

/**
 * What an application-wide `stone.http.cookie.options` does to the cookies a response sets, read
 * where it is read: on the `Set-Cookie` headers of a response the way the kernel prepares it.
 */
describe('stone.http.cookie.options', () => {
  const event = IncomingHttpEvent.create({
    ip: '127.0.0.1',
    source: {} as any,
    method: HttpMethods.GET,
    url: new URL('http://api.example.com/'),
    headers: {}
  })

  /**
   * The response is prepared with a real blueprint. The only thing it asks of the container while it
   * prepares itself is that blueprint.
   */
  const prepared = async (global: CookieOptions | undefined, build: (response: OutgoingHttpResponse) => void): Promise<string[]> => {
    const blueprint = Config.create(global === undefined ? {} : { stone: { http: { cookie: { options: global } } } }) as unknown as IBlueprint
    const container = { make: () => blueprint } as unknown as IContainer
    const response = OutgoingHttpResponse.create({ statusCode: 200, content: 'ok' })

    build(response)
    await response.prepare(event, container)

    return response.headers.getSetCookie()
  }

  const GLOBAL: CookieOptions = { httpOnly: true, path: '/', sameSite: CookieSameSite.Strict, maxAge: 3600 }

  it('is beaten by the option the call gave', async () => {
    const [cookie] = await prepared(GLOBAL, (response) => {
      response.setCookie('theme', 'dark', { httpOnly: false, path: '/app', sameSite: CookieSameSite.Lax, maxAge: 60 })
    })

    expect(cookie).toBe('theme=dark; Max-Age=60; Path=/app; SameSite=Lax')
  })

  it('fills in what the call did not give', async () => {
    const [themed, plain] = await prepared(GLOBAL, (response) => {
      response.setCookie('theme', 'dark', { path: '/app' }).setCookie('plain', 'v')
    })

    expect(themed).toBe('theme=dark; Max-Age=3600; Path=/app; HttpOnly; SameSite=Strict')
    expect(plain).toBe('plain=v; Max-Age=3600; Path=/; HttpOnly; SameSite=Strict')
  })

  it('does not let an undefined option switch a default off', async () => {
    const [cookie] = await prepared({ ...GLOBAL, secure: true }, (response) => {
      response.setCookie('session', 'abc', { secure: undefined, httpOnly: undefined })
    })

    expect(cookie).toContain('HttpOnly')
    expect(cookie).toContain('Secure')
  })

  it('lets a call turn a default off with false', async () => {
    const [cookie] = await prepared({ ...GLOBAL, secure: true }, (response) => {
      response.setCookie('session', 'abc', { secure: false, httpOnly: false })
    })

    expect(cookie).not.toContain('HttpOnly')
    expect(cookie).not.toContain('Secure')
  })

  it('leaves a cookie with only what the call gave when there is no default', async () => {
    expect(await prepared(undefined, (response) => { response.setCookie('theme', 'dark', { path: '/app' }) }))
      .toEqual(['theme=dark; Path=/app'])
    expect(await prepared({}, (response) => { response.setCookie('theme', 'dark') }))
      .toEqual(['theme=dark'])
  })

  it('does not stop a cleared cookie from expiring', async () => {
    const [cookie] = await prepared(GLOBAL, (response) => {
      response.setCookie('session', 'abc').clearCookie('session')
    })

    expect(cookie).toBe('session=; Max-Age=-1; Path=/; HttpOnly; SameSite=Strict')
  })

  it('applies to each cookie separately', async () => {
    const [first, second] = await prepared(GLOBAL, (response) => {
      response.setCookie('first', '1', { maxAge: 10 }).setCookie('second', '2', { path: '/two' })
    })

    expect(first).toBe('first=1; Max-Age=10; Path=/; HttpOnly; SameSite=Strict')
    expect(second).toBe('second=2; Max-Age=3600; Path=/two; HttpOnly; SameSite=Strict')
  })
})

describe('CookieCollection.setOptions', () => {
  it('fills in the options a cookie lacks and keeps the ones it has', () => {
    const collection = CookieCollection.create()
    collection.add('first', '1', { path: '/own' })
    collection.add('second', '2')

    collection.setOptions({ path: '/', secure: true })

    expect(collection.get('first')?.options).toEqual({ path: '/own', secure: true })
    expect(collection.get('second')?.options).toEqual({ path: '/', secure: true })
  })

  it('is what later cookies are added with, under what their own call gives', () => {
    const collection = CookieCollection.create()

    collection.setOptions({ path: '/', httpOnly: true })
    collection.add('late', 'v', { httpOnly: false })

    expect(collection.get('late')?.options).toEqual({ path: '/', httpOnly: false })
  })
})

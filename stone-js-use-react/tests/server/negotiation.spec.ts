// @vitest-environment node
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { jsonErrorMessage, wantsJson } from '../../src/server/negotiation'

/**
 * The one rule both error paths share: the server's response hook and the adapter's error handler.
 * Real events, so what is tested is the negotiation the framework does, not a double of it.
 */

const BROWSER = 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8'

const request = (headers: Record<string, string>): ReturnType<typeof makeIncomingHttpEvent> => {
  return makeIncomingHttpEvent({ method: 'POST', headers })
}

describe('wantsJson', () => {
  it('says yes to an Accept header that prefers JSON', () => {
    expect(wantsJson(request({ accept: 'application/json' }))).toBe(true)
    expect(wantsJson(request({ accept: 'text/html;q=0.5, application/json' }))).toBe(true)
    expect(wantsJson(request({ accept: 'application/json, text/plain, */*' }))).toBe(true)
  })

  it('says no to an Accept header that prefers HTML, whatever the body is', () => {
    expect(wantsJson(request({ accept: BROWSER }))).toBe(false)
    expect(wantsJson(request({ accept: 'text/html', 'content-type': 'application/json' }))).toBe(false)
    expect(wantsJson(request({ accept: 'text/html', 'x-requested-with': 'XMLHttpRequest' }))).toBe(false)
  })

  it('looks at what the client sends when it states no preference', () => {
    expect(wantsJson(request({ 'content-type': 'application/json' }))).toBe(true)
    expect(wantsJson(request({ accept: '*/*', 'content-type': 'application/json; charset=utf-8' }))).toBe(true)
    expect(wantsJson(request({ 'x-requested-with': 'XMLHttpRequest' }))).toBe(true)
  })

  it('says no to a client that states nothing at all', () => {
    expect(wantsJson(request({}))).toBe(false)
    expect(wantsJson(request({ accept: '*/*' }))).toBe(false)
    expect(wantsJson(request({ 'content-type': 'application/x-www-form-urlencoded' }))).toBe(false)
  })
})

describe('jsonErrorMessage', () => {
  it('gives a client error its own message', () => {
    expect(jsonErrorMessage(new Error('That title is already taken.'), 409)).toBe('That title is already taken.')
  })

  it('gives a server error nothing but the status text, because a message can name a host', () => {
    expect(jsonErrorMessage(new Error('connect ECONNREFUSED db-primary.internal:5432'), 500)).toBe('Internal Server Error')
    expect(jsonErrorMessage(new Error('connect ECONNREFUSED db-primary.internal:5432'), 503)).toBe('Internal Server Error')
  })

  it('prefers the status text an error declares', () => {
    expect(jsonErrorMessage({ message: 'short and stout', statusMessage: "I'm a Teapot" }, 418)).toBe("I'm a Teapot")
  })

  it('says "Internal Server Error" when there is nothing else to say', () => {
    expect(jsonErrorMessage({ message: '' }, 400)).toBe('Internal Server Error')
    expect(jsonErrorMessage({}, 400)).toBe('Internal Server Error')
  })
})

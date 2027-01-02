import { BadRequestError } from '../src/errors/BadRequestError'
import { resolveHttpMethodOverride, resolveRequestUrl } from '../src/utils'

const NO_PROXY = { trusted: [], trustedIp: [], untrustedIp: [] }
const PEER = '203.0.113.7'

const urlOf = (target: string | undefined, headers: Record<string, string | undefined> = { host: 'api.example.com' }, more: Record<string, unknown> = {}): URL =>
  resolveRequestUrl({ ip: PEER, headers, target, encrypted: false, ...more } as any, NO_PROXY)

describe('resolveRequestUrl', () => {
  it('is the host of the Host header, with its scheme, its port, its path and its query', () => {
    expect(urlOf('/a/b?c=1').href).toBe('http://api.example.com/a/b?c=1')
    expect(urlOf('/a', { host: 'api.example.com:8080' }).host).toBe('api.example.com:8080')
    expect(urlOf('/a', { host: '[::1]:8080' }).host).toBe('[::1]:8080')
    expect(urlOf('/a', { host: 'API.Example.COM' }).host).toBe('api.example.com')
    expect(resolveRequestUrl({ ip: PEER, headers: { host: 'api.example.com' }, target: '/a', encrypted: true }, NO_PROXY).protocol).toBe('https:')
  })

  it('is the root of the host when the request has no target', () => {
    expect(urlOf(undefined).href).toBe('http://api.example.com/')
    expect(urlOf('').href).toBe('http://api.example.com/')
  })

  it('reads the scheme and the host from a trusted proxy, and not from any other peer', () => {
    const headers = { host: 'internal', 'x-forwarded-host': 'api.example.com:8443', 'x-forwarded-proto': 'https' }
    const trusting = { trusted: [], trustedIp: ['10.0.0.1'], untrustedIp: [] }

    const viaProxy = resolveRequestUrl({ ip: '10.0.0.1', headers, target: '/a', encrypted: false }, trusting)
    const direct = resolveRequestUrl({ ip: PEER, headers, target: '/a', encrypted: false }, trusting)

    expect(viaProxy.href).toBe('https://api.example.com:8443/a')
    expect(direct.href).toBe('http://internal/a')
  })

  it.each(['//evil.example/x', '/\\evil.example/x', '\\\\evil.example/x', '///evil.example/x', 'http://evil.example/x', 'https://api.example.com/x', 'http://api.example.com:81/x', 'ftp://api.example.com/x', 'javascript:alert(1)', 'http://user:pw@api.example.com/x', 'http://user@api.example.com/x'])('refuses the target %j, which names another origin or credentials', (target) => {
    expect(() => urlOf(target)).toThrow(BadRequestError)
    expect(() => urlOf(target)).toThrow(/Invalid request target/)
  })

  it('refuses a target that is not a URL at all', () => {
    expect(() => urlOf('http://[::1')).toThrow(/Invalid request target/)
  })

  it('names at most the first 200 characters of a refused target in the error', () => {
    const error = (() => { try { urlOf(`//evil.example/${'a'.repeat(1000)}`) } catch (e) { return e as Error } })()

    expect(error?.message.length).toBeLessThan(400)
  })

  it('serves an absolute form that names the origin of the request as the path it is', () => {
    expect(urlOf('http://api.example.com/x?y=1').href).toBe('http://api.example.com/x?y=1')
    expect(urlOf('/x//y/http://z').pathname).toBe('/x//y/http://z')
  })

  it('refuses a request that names no host', () => {
    expect(() => urlOf('/a', {})).toThrow(BadRequestError)
    expect(() => urlOf('/a', {})).toThrow(/names no Host/)
  })

  it('takes the host from the fallback of the platform when the request names none, and checks it like a Host header', () => {
    expect(urlOf('/a', {}, { fallbackHost: '127.0.0.1:3000' }).href).toBe('http://127.0.0.1:3000/a')
    expect(urlOf('/a', {}, { fallbackHost: '[::1]:3000' }).host).toBe('[::1]:3000')
    expect(() => urlOf('/a', {}, { fallbackHost: 'ex ample' })).toThrow(BadRequestError)
    // A Host header that is there is never replaced by the fallback.
    expect(urlOf('/a', { host: 'api.example.com' }, { fallbackHost: '127.0.0.1:3000' }).host).toBe('api.example.com')
  })

  it('refuses a host that is not in the list of trusted hosts, fallback included', () => {
    const trusting = { trusted: ['api.example.com'], trustedIp: [], untrustedIp: [] }

    expect(resolveRequestUrl({ ip: PEER, headers: { host: 'api.example.com' }, target: '/a', encrypted: false }, trusting).host).toBe('api.example.com')
    expect(() => resolveRequestUrl({ ip: PEER, headers: { host: 'evil.example' }, target: '/a', encrypted: false }, trusting)).toThrow(BadRequestError)
    expect(() => resolveRequestUrl({ ip: PEER, headers: {}, target: '/a', encrypted: false, fallbackHost: '127.0.0.1:3000' }, trusting)).toThrow(BadRequestError)
  })

  it.each(['api.example.com:99999', '[::1]:70000'])('refuses the port of %j, which no URL can carry', (host) => {
    expect(() => urlOf('/a', { host })).toThrow(/Invalid Host port/)
  })

  it('refuses a scheme a trusted proxy wrote that no URL can start with, instead of failing with a TypeError', () => {
    const trusting = { trusted: [], trustedIp: ['10.0.0.1'], untrustedIp: [] }
    const headers = { host: 'api.example.com', 'x-forwarded-proto': 'ht tp' }

    expect(() => resolveRequestUrl({ ip: '10.0.0.1', headers, target: '/a', encrypted: false }, trusting)).toThrow(/Invalid Host/)
  })

  it('refuses a Host that is not a host, as getHostname does', () => {
    for (const host of ['ex ample', 'evil.com/path', 'user@evil.com', 'evil.com[::1]']) {
      expect(() => urlOf('/a', { host }), host).toThrow(BadRequestError)
    }
  })
})

describe('resolveHttpMethodOverride', () => {
  const ask = (more: Record<string, unknown>): string | undefined =>
    resolveHttpMethodOverride({ allowed: true, method: 'POST', headers: {}, ...more } as any)

  it('turns a POST into the PUT, PATCH or DELETE its body asks for, in any case', () => {
    expect(ask({ bodyOverride: 'DELETE' })).toBe('DELETE')
    expect(ask({ bodyOverride: 'put' })).toBe('PUT')
    expect(ask({ bodyOverride: 'Patch' })).toBe('PATCH')
  })

  it('turns a POST into the method of the X-HTTP-Method-Override header, which wins over the body', () => {
    expect(ask({ headers: { 'x-http-method-override': 'PUT' } })).toBe('PUT')
    expect(ask({ headers: { 'x-http-method-override': ['patch', 'delete'] } })).toBe('PATCH')
    expect(ask({ headers: { 'x-http-method-override': 'PUT' }, bodyOverride: 'DELETE' })).toBe('PUT')
  })

  it('reads the first value of a header that comes more than once, and the body when that is empty', () => {
    expect(ask({ headers: { 'x-http-method-override': ['delete'] } })).toBe('DELETE')
    expect(ask({ headers: { 'x-http-method-override': ['GET', 'DELETE'] }, bodyOverride: 'PUT' })).toBeUndefined()
    expect(ask({ headers: { 'x-http-method-override': [] }, bodyOverride: 'PATCH' })).toBe('PATCH')
    expect(ask({ headers: { 'x-http-method-override': undefined }, bodyOverride: 'put' })).toBe('PUT')
  })

  it('does not fall back to the body when the header is present but not a target', () => {
    expect(ask({ headers: { 'x-http-method-override': '' }, bodyOverride: 'DELETE' })).toBeUndefined()
    expect(ask({ headers: { 'x-http-method-override': 'GET' }, bodyOverride: 'DELETE' })).toBeUndefined()
  })

  it('never takes anything but text for a method', () => {
    for (const bodyOverride of [{ nested: true }, 42, true, 0n, Symbol('DELETE'), null, undefined]) {
      expect(ask({ bodyOverride }), String(typeof bodyOverride)).toBeUndefined()
    }
    // Several `$method$` fields in a form make an array: there is no one method to read.
    expect(ask({ bodyOverride: ['PUT', 'DELETE'] })).toBeUndefined()
  })

  it('does not read a list of one, nor an object that can write itself as text, as the method it holds', () => {
    // A `$method$` that is not text is not a method. It used to be turned into text first, so a JSON
    // body of `{ "$method$": ["DELETE"] }` was read as DELETE by accident of the conversion.
    expect(ask({ bodyOverride: ['DELETE'] })).toBeUndefined()
    expect(ask({ bodyOverride: { toString: () => 'DELETE' } })).toBeUndefined()
  })

  it('keeps the method of the request when nothing is asked, or what is asked is not a target', () => {
    expect(ask({})).toBeUndefined()
    expect(ask({ bodyOverride: '' })).toBeUndefined()
    expect(ask({ bodyOverride: { nested: true } })).toBeUndefined()
    expect(ask({ bodyOverride: 42 })).toBeUndefined()

    for (const target of ['GET', 'HEAD', 'OPTIONS', 'CONNECT', 'TRACE', 'POST', 'FOO']) {
      expect(ask({ bodyOverride: target }), target).toBeUndefined()
      expect(ask({ headers: { 'x-http-method-override': target } }), target).toBeUndefined()
    }
  })

  it('never overrides a request that was not sent as a POST', () => {
    for (const method of ['GET', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS', undefined]) {
      expect(ask({ method, bodyOverride: 'DELETE' }), String(method)).toBeUndefined()
    }
    expect(ask({ method: 'post', bodyOverride: 'DELETE' })).toBe('DELETE')
  })

  it('does nothing when the application turned the override off', () => {
    expect(ask({ allowed: false, bodyOverride: 'DELETE', headers: { 'x-http-method-override': 'PUT' } })).toBeUndefined()
  })
})

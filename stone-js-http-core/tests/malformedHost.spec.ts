import { BadRequestError } from '../src/errors/BadRequestError'
import { getHostname } from '../src/utils'

const NO_PROXY = { trusted: [], trustedIp: [], untrustedIp: [] }

describe('a Host that is not a host', () => {
  it('is refused with an error that declares its status, the one an adapter reads to answer 400', () => {
    for (const host of ['ex ample', '[', 'a b:80', '', 'evil.com/path', 'user@evil.com', 'example.com:abc']) {
      const refuse = (): unknown => getHostname('127.0.0.1', { host }, NO_PROXY)

      expect(refuse, `Host: ${JSON.stringify(host)}`).toThrow(BadRequestError)

      try {
        refuse()
      } catch (error: any) {
        expect(error.statusCode).toBe(400)
      }
    }
  })

  it('leaves a valid host alone, in any case, with a port, or as an IPv6 literal', () => {
    expect(getHostname('127.0.0.1', { host: 'LOCALHOST:3000' }, NO_PROXY)).toBe('localhost')
    expect(getHostname('127.0.0.1', { host: '[::1]:8080' }, NO_PROXY)).toBe('[::1]')
    expect(getHostname('127.0.0.1', { host: 'Sub.Example.COM' }, NO_PROXY)).toBe('sub.example.com')
  })

  it('is refused when junk surrounds a bracketed IPv6 literal, instead of being rewritten into the literal', () => {
    // `evil.com[::1]` used to be read as `[::1]`: the bracket was searched for anywhere in the value, and
    // what stood around it was thrown away.
    for (const host of ['evil.com[::1]', '[::1]/x', '[::1]:abc', '[::1]x', 'a[::1]:80']) {
      expect(() => getHostname('127.0.0.1', { host }, NO_PROXY), `Host: ${JSON.stringify(host)}`).toThrow(BadRequestError)
    }
  })

  it('keeps an IPv6 literal with or without a port, and surrounding spaces', () => {
    expect(getHostname('127.0.0.1', { host: '[::1]' }, NO_PROXY)).toBe('[::1]')
    expect(getHostname('127.0.0.1', { host: '[2001:DB8::1]:443' }, NO_PROXY)).toBe('[2001:DB8::1]')
    expect(getHostname('127.0.0.1', { host: '  [::1]:8080 ' }, NO_PROXY)).toBe('[::1]')
  })
})

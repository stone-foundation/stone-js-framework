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
})

import { httpCoreBlueprint } from '../../src/options/HttpConfig'

/**
 * Keys of `stone.http` the blueprint used to declare and that no adapter ever read.
 *
 * `hosts.trustedPattern` and `hosts.onlySubdomain` looked like a check on the host of a request that was
 * never made, `cache`, `subdomain.offset` and `files.extensions` configured nothing, and
 * `body.defaultType` was read by the body middleware and decided nothing (the type of a body is the one
 * its `Content-Type` says). A key a blueprint declares is a promise, so what cannot be kept is not declared.
 */
describe('the keys of stone.http the blueprint does not declare', () => {
  const { http } = httpCoreBlueprint.stone

  it('declares no host pattern, no subdomain offset and no cache', () => {
    expect(http.hosts).toEqual({ trusted: [] })
    expect(http).not.toHaveProperty('subdomain')
    expect(http).not.toHaveProperty('cache')
  })

  it('declares no default type for a body, and no list of accepted file extensions', () => {
    expect(http.body).toEqual({ limit: '100kb', defaultCharset: 'utf-8' })
    expect(http.files).not.toHaveProperty('extensions')
  })

  it('keeps declaring what an adapter reads, the method override included, as an opt-in', () => {
    expect(http.allowMethodOverride).toBe(false)
    expect(http.proxies).toEqual({ trustedIp: [], untrustedIp: [] })
    expect(http.limits).toEqual({ maxHeaders: 100, maxCookies: 50 })
  })
})

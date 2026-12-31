import { Route } from '../src/Route'
import { RouteNotFoundError } from '../src/errors/RouteNotFoundError'
import { hostMatcher, methodMatcher, protocolMatcher, uriMatcher } from '../src/matchers'

/**
 * Domain routes, compiled and bound by the real `Route` with the real regexes (nothing mocked, unlike
 * Route.spec.ts).
 *
 * The event is built from a URL the way an HTTP event does it: `host` is `url.host`, `getUri(false)`
 * is the decoded path, and `getUri(true)` is the FULL URL, scheme included. An event answering
 * `acme.example.com/dashboard` to `getUri(true)` is what hid the defect from the old tests, so this
 * one refuses to. The end-to-end proof, with the real `IncomingHttpEvent` and the full kernel, is in
 * `@stone-js/testing` (tests/domainRoutes.spec.ts): the router does not depend on `http-core`.
 */
const eventAt = (href: string, protocol = new URL(href).protocol.replace(':', '')): any => {
  const url = new URL(href)
  const decodedPathname = decodeURIComponent(url.pathname)
  return {
    url,
    host: url.host,
    pathname: url.pathname,
    decodedPathname,
    method: 'GET',
    isSecure: protocol === 'https',
    query: url.searchParams,
    getUri: (withDomain = false) => withDomain ? new URL(decodedPathname, url).href : decodedPathname
  }
}

const routeFor = (options: Record<string, unknown>): Route => Route
  .create({ method: 'GET', path: '/dashboard/:id', handler: () => ({}) as any, ...options } as any)
  .setMatchers([methodMatcher, protocolMatcher, uriMatcher, hostMatcher] as any)

describe('the event the tests use', () => {
  it('answers getUri(true) with the full URL, as an HTTP event does', () => {
    expect(eventAt('https://acme.example.com/dashboard/42').getUri(true)).toBe('https://acme.example.com/dashboard/42')
    expect(eventAt('https://acme.example.com/dashboard/42').getUri(false)).toBe('/dashboard/42')
  })
})

describe('Route with a domain', () => {
  it('binds the host parameter and the path parameter, whatever the scheme', async () => {
    const route = routeFor({ domain: '{tenant}.example.com' })

    for (const href of ['https://acme.example.com/dashboard/42', 'http://acme.example.com/dashboard/42']) {
      const event = eventAt(href)
      expect(route.matches(event, true)).toBe(true)
      await route.bind(event)
      expect(route.params).toEqual({ tenant: 'acme', id: '42' })
    }
  })

  it('binds a host parameter when the path has none', async () => {
    const route = routeFor({ path: '/whoami', domain: '{tenant}.example.com' })

    await route.bind(eventAt('https://acme.example.com/whoami'))

    expect(route.params).toEqual({ tenant: 'acme' })
  })

  it('binds several parameters, an optional path parameter and a default', async () => {
    const route = routeFor({ path: '/p/:section/:id?', domain: '{tenant}.example.com', defaults: { lang: 'en' } })

    await route.bind(eventAt('https://acme.example.com/p/news/9'))
    expect(route.params).toEqual({ tenant: 'acme', section: 'news', id: '9', lang: 'en' })

    await route.bind(eventAt('https://globex.example.com/p/news'))
    expect(route.params).toEqual({ tenant: 'globex', section: 'news', id: undefined, lang: 'en' })
  })

  it('binds a domain with no parameter, and the path parameter', async () => {
    const route = routeFor({ domain: 'example.com' })

    await route.bind(eventAt('https://example.com/dashboard/42'))

    expect(route.params).toEqual({ id: '42' })
  })

  it('binds the decoded path, as a route without a domain does', async () => {
    const withDomain = routeFor({ path: '/files/:name', domain: '{tenant}.example.com' })
    const without = routeFor({ path: '/files/:name' })

    await withDomain.bind(eventAt('https://acme.example.com/files/Jos%C3%A9%20Caf%C3%A9'))
    await without.bind(eventAt('https://acme.example.com/files/Jos%C3%A9%20Caf%C3%A9'))

    expect(without.params).toEqual({ name: 'José Café' })
    expect(withDomain.params).toEqual({ tenant: 'acme', name: 'José Café' })
  })

  it('binds the host of a request that has a port, and matches the route', async () => {
    const route = routeFor({ domain: '{tenant}.localhost' })
    const event = eventAt('http://acme.localhost:3000/dashboard/42')

    expect(route.matches(event, true)).toBe(true)
    await route.bind(event)
    expect(route.params).toEqual({ tenant: 'acme', id: '42' })
  })

  it('holds the request to the port the route names', async () => {
    const route = routeFor({ domain: '{tenant}.localhost:3000' })

    expect(route.matches(eventAt('http://acme.localhost:3000/dashboard/42'), true)).toBe(true)
    expect(route.matches(eventAt('http://acme.localhost:4000/dashboard/42'), true)).toBe(false)
    expect(route.matches(eventAt('http://acme.localhost/dashboard/42'), true)).toBe(false)
    await route.bind(eventAt('http://acme.localhost:3000/dashboard/42'))
    expect(route.params).toEqual({ tenant: 'acme', id: '42' })
  })

  it('matches a host written in capitals, which the URL lowercases', async () => {
    const route = routeFor({ domain: '{tenant}.example.com' })
    const event = eventAt('https://ACME.Example.COM/dashboard/42')

    expect(route.matches(event, true)).toBe(true)
    await route.bind(event)
    expect(route.params).toEqual({ tenant: 'acme', id: '42' })
  })

  it('does not match a look-alike host, nor another domain', () => {
    const route = routeFor({ domain: '{tenant}.example.com' })
    const admin = routeFor({ domain: 'admin.example.com' })

    expect(route.matches(eventAt('https://acme-example.com/dashboard/42'), true)).toBe(false)
    expect(route.matches(eventAt('https://acmeXexample.com/dashboard/42'), true)).toBe(false)
    expect(route.matches(eventAt('https://acme.example.org/dashboard/42'), true)).toBe(false)
    expect(route.matches(eventAt('https://acme.example.com.evil.test/dashboard/42'), true)).toBe(false)
    expect(admin.matches(eventAt('https://admin-example.com/dashboard/42'), true)).toBe(false)
    expect(admin.matches(eventAt('https://admin.example.com/dashboard/42'), true)).toBe(true)
  })

  it('leaves the scheme to the protocol policy', () => {
    const route = routeFor({ domain: '{tenant}.example.com', protocolPolicy: 'force-https' })

    expect(route.matches(eventAt('https://acme.example.com/dashboard/42'), true)).toBe(true)
    expect(route.matches(eventAt('http://acme.example.com/dashboard/42'), true)).toBe(false)
  })

  it('does not bind a path that could not be decoded, as for a route without a domain', async () => {
    const route = routeFor({ domain: '{tenant}.example.com' })
    const event = { ...eventAt('https://acme.example.com/dashboard/42'), getUri: () => undefined }

    await expect(route.bind(event)).rejects.toThrow(RouteNotFoundError)
  })

  it('leaves a route without a domain alone', async () => {
    const route = routeFor({})

    await route.bind(eventAt('https://anything.test:8080/dashboard/42'))

    expect(route.params).toEqual({ id: '42' })
  })
})

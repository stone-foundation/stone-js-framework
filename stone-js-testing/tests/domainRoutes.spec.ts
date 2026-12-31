import { defineStoneApp } from '@stone-js/core'
import { defineRoutes, routerBlueprint } from '@stone-js/router'
import { IncomingHttpEvent, httpCoreBlueprint, jsonHttpResponse } from '@stone-js/http-core'
import { createTestApp } from '../src/createTestApp'

/**
 * A route declared with a domain, sent a REAL `IncomingHttpEvent` through the full kernel.
 *
 * Why not a fake event: the router's own tests hand it `{ host, getUri }` objects, and a fake
 * `getUri(true)` that answers `acme.example.com/dashboard` is exactly what let the defect through. The
 * real event answers `https://acme.example.com/dashboard`, and that is what an adapter sends.
 */

/** What every handler answers, so one assertion shows which route ran and what it was given. */
const answer = (name: string) => (event: IncomingHttpEvent): any => jsonHttpResponse({
  route: name,
  tenant: event.getParam('tenant'),
  id: event.getParam('id'),
  name: event.getParam('name')
}, 200)

const routes = [
  // Parameters in the host AND in the path.
  { path: '/dashboard/:id', method: 'GET', domain: '{tenant}.example.com', handler: answer('tenant-dashboard') },
  // A literal host, more specific than the pattern above for the same path.
  { path: '/dashboard/:id', method: 'GET', domain: 'admin.example.com', handler: answer('admin-dashboard') },
  // A domain parameter and nothing in the path.
  { path: '/whoami', method: 'GET', domain: '{tenant}.example.com', handler: answer('whoami') },
  // A domain with no parameter at all.
  { path: '/status', method: 'GET', domain: 'example.com', handler: answer('status') },
  // A domain and a scheme.
  { path: '/secure/:id', method: 'GET', domain: '{tenant}.example.com', protocolPolicy: 'force-https', handler: answer('secure') },
  // A path parameter that is not ASCII: decoded the same with or without a domain.
  { path: '/files/:name', method: 'GET', domain: '{tenant}.example.com', handler: answer('tenant-file') },
  { path: '/plain-files/:name', method: 'GET', handler: answer('plain-file') },
  // Development: any port. And a port the route insists on.
  { path: '/ping', method: 'GET', domain: '{tenant}.localhost', handler: answer('dev-ping') },
  { path: '/pinned', method: 'GET', domain: 'pinned.localhost:3000', handler: answer('pinned') },
  // No domain at all: unaffected, whatever the host.
  { path: '/plain/:id', method: 'GET', handler: answer('plain') }
]

let app: Awaited<ReturnType<typeof createTestApp>>

beforeAll(async () => {
  const Application = defineStoneApp({ name: 'DomainRoutesApp' }, [httpCoreBlueprint, routerBlueprint])
  app = await createTestApp({ modules: [Application, defineRoutes(routes as any)], envFile: false })
})

const send = async (url: string): Promise<{ status: number, body: any }> => {
  const parsed = new URL(url)
  const event = IncomingHttpEvent.create({
    ip: '127.0.0.1',
    url: parsed,
    // What an adapter reports: the scheme the request came in on.
    protocol: parsed.protocol.replace(':', ''),
    source: { rawEvent: {}, platform: 'test', rawContext: {} },
    queryString: parsed.search.startsWith('?') ? parsed.search.slice(1) : parsed.search
  })
  const response: any = await app.send(event)
  return { status: response.statusCode, body: response.json?.() }
}

describe('a route with a domain, on a real HTTP event', () => {
  it('binds the host parameter and the path parameter together, over https', async () => {
    const { status, body } = await send('https://acme.example.com/dashboard/42')

    expect(status).toBe(200)
    expect(body).toMatchObject({ route: 'tenant-dashboard', tenant: 'acme', id: '42' })
  })

  it('binds them the same over http', async () => {
    const { status, body } = await send('http://acme.example.com/dashboard/42')

    expect(status).toBe(200)
    expect(body).toMatchObject({ route: 'tenant-dashboard', tenant: 'acme', id: '42' })
  })

  it('binds a host parameter when the path has none', async () => {
    const { status, body } = await send('https://acme.example.com/whoami')

    expect(status).toBe(200)
    expect(body).toMatchObject({ route: 'whoami', tenant: 'acme' })
  })

  it('takes the literal host over the pattern for the same path', async () => {
    const { status, body } = await send('https://admin.example.com/dashboard/1')

    expect(status).toBe(200)
    expect(body.route).toBe('admin-dashboard')
    expect(body.tenant).toBeUndefined()
  })

  it('matches a host written in capitals, which the URL lowercases', async () => {
    const { status, body } = await send('https://ACME.EXAMPLE.COM/dashboard/42')

    expect(status).toBe(200)
    expect(body).toMatchObject({ route: 'tenant-dashboard', tenant: 'acme', id: '42' })
  })

  it('accepts a trailing slash', async () => {
    const { status, body } = await send('https://acme.example.com/dashboard/42/')

    expect(status).toBe(200)
    expect(body).toMatchObject({ tenant: 'acme', id: '42' })
  })

  it('matches a domain with no parameter', async () => {
    const { status, body } = await send('https://example.com/status')

    expect(status).toBe(200)
    expect(body.route).toBe('status')
  })

  it('does not match the host of another domain', async () => {
    expect((await send('https://acme.example.org/dashboard/42')).status).toBe(404)
    expect((await send('https://example.com/dashboard/42')).status).toBe(404)
    expect((await send('https://acme.beta.example.com/dashboard/42')).status).toBe(404)
  })

  it('does not take a look-alike host for the domain: the dots are dots', async () => {
    // `.` used to match any character: these hosts are registrable by anyone.
    expect((await send('https://acme-example.com/dashboard/42')).status).toBe(404)
    expect((await send('https://acmeXexample.com/dashboard/42')).status).toBe(404)
    // The literal host above all: `admin-example.com` must not reach the admin routes.
    const lookalike = await send('https://admin-example.com/dashboard/1')
    expect(lookalike.status).toBe(404)
    expect((await send('https://example-com/status')).status).toBe(404)
  })

  it('keeps the scheme out of it: a route that forces https answers https only', async () => {
    const secure = await send('https://acme.example.com/secure/7')
    const insecure = await send('http://acme.example.com/secure/7')

    expect(secure.status).toBe(200)
    expect(secure.body).toMatchObject({ route: 'secure', tenant: 'acme', id: '7' })
    expect(insecure.status).toBe(404)
  })

  it('binds a path parameter to the decoded value, as a route without a domain does', async () => {
    const withDomain = await send('https://acme.example.com/files/Jos%C3%A9%20Caf%C3%A9')
    const without = await send('https://acme.example.com/plain-files/Jos%C3%A9%20Caf%C3%A9')

    expect(without.body.name).toBe('José Café')
    expect(withDomain.status).toBe(200)
    expect(withDomain.body).toMatchObject({ tenant: 'acme', name: 'José Café' })
  })

  it('serves a host with a port, in development, without naming the port in the route', async () => {
    const { status, body } = await send('http://acme.localhost:3000/ping')

    expect(status).toBe(200)
    expect(body).toMatchObject({ route: 'dev-ping', tenant: 'acme' })
    expect((await send('http://acme.localhost:5173/ping')).body.tenant).toBe('acme')
    expect((await send('http://acme.localhost/ping')).body.tenant).toBe('acme')
  })

  it('serves a host with the default port written out, which the URL drops', async () => {
    const { status, body } = await send('https://acme.example.com:443/dashboard/42')

    expect(status).toBe(200)
    expect(body).toMatchObject({ tenant: 'acme', id: '42' })
  })

  it('holds a route to its port when the route names one', async () => {
    expect((await send('http://pinned.localhost:3000/pinned')).status).toBe(200)
    expect((await send('http://pinned.localhost:4000/pinned')).status).toBe(404)
    expect((await send('http://pinned.localhost/pinned')).status).toBe(404)
  })

  it('does not take a port for part of the host name', async () => {
    expect((await send('http://acme.localhost.evil.test:3000/ping')).status).toBe(404)
  })

  it('leaves a route without a domain alone, whatever the host', async () => {
    const a = await send('https://acme.example.com/plain/1')
    const b = await send('http://anything.test:8080/plain/2')

    expect(a.body).toMatchObject({ route: 'plain', id: '1' })
    expect(b.body).toMatchObject({ route: 'plain', id: '2' })
  })
})

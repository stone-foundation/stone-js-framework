import { IncomingHttpEvent } from '@stone-js/http-core'
import { Router } from '../src/Router'
import { Get } from '../src/decorators/Get'
import { RouteDefinition } from '../src/declarations'
import { EventHandler } from '../src/decorators/EventHandler'
import { routerBlueprint } from '../src/options/RouterBlueprint'
import { RouteNotFoundError } from '../src/errors/RouteNotFoundError'
import { RouteDefinitionsMiddleware } from '../src/middleware/BlueprintMiddleware'

/**
 * Host constraints against REAL events.
 *
 * Every event here is an `IncomingHttpEvent` built the way the Node adapter builds one: a `URL`
 * made of the scheme, the host (with its port when it is not the default one) and the path, and a
 * `protocol` that is the scheme. The router's earlier tests gave its matching a hand-made event
 * whose `getUri(true)` answered `localhost/path`, a shape no real event has, so a host constraint
 * could be broken for every real request without any of them noticing.
 */

const GET = 'GET'

/** An incoming HTTP event shaped by its URL, like the one an adapter hands the router. */
const httpEvent = (url: string, method: string = GET): IncomingHttpEvent => {
  const parsed = new URL(url)
  return IncomingHttpEvent.create({
    url: parsed,
    ip: '127.0.0.1',
    method: method as any,
    protocol: parsed.protocol.replace(':', ''),
    queryString: parsed.search.replace(/^\?/, ''),
    source: { rawEvent: {}, platform: 'test', rawContext: {} } as any
  })
}

const NOT_FOUND = 'not found'

/** What the router resolves a request to: the route's path and its parameters, or a 404. */
const resolve = async (router: Router, url: string): Promise<unknown> => {
  try {
    const route = await router.getBoundRoute(httpEvent(url))
    return { path: route.getOption('path'), params: route.getDefinedParams() }
  } catch (error) {
    if (error instanceof RouteNotFoundError) { return NOT_FOUND }
    throw error
  }
}

const handler = (): any => ({})

const routerOf = (definitions: RouteDefinition[], options: Record<string, unknown> = {}): Router =>
  Router.create({ ...routerBlueprint.stone.router, ...options, definitions } as any)

/** The definitions the declarative paradigm produces for decorated classes, then a router over them. */
const routerOfClasses = async (...modules: Function[]): Promise<Router> => {
  const definitions: any[] = []
  const blueprint = { add: (key: string, values: any[]) => { key === 'stone.router.definitions' && definitions.push(...values) } }
  await RouteDefinitionsMiddleware({ modules, blueprint } as any, async (context: any) => context.blueprint)
  return routerOf(definitions)
}

describe('a route constrained to a host', () => {
  describe('literal host', () => {
    const router = routerOf([{ path: '/x', domain: 'admin.example.com', handler }])

    it.each([
      ['http', 'http://admin.example.com/x'],
      ['https', 'https://admin.example.com/x'],
      ['a non-default port', 'http://admin.example.com:3000/x'],
      ['https on a non-default port', 'https://admin.example.com:8443/x'],
      ['any letter case, since a host name has none', 'http://ADMIN.Example.COM/x']
    ])('answers on its host over %s', async (_label, url) => {
      expect(await resolve(router, url)).toEqual({ path: '/x', params: {} })
    })

    it.each([
      ['another host', 'http://other.example.com/x'],
      ['another host with a port', 'http://other.example.com:3000/x'],
      ['the bare domain', 'http://example.com/x'],
      ['a deeper host', 'http://a.admin.example.com/x'],
      ['a host that merely ends like it', 'http://notadmin.example.com/x']
    ])('does not answer on %s', async (_label, url) => {
      expect(await resolve(router, url)).toBe(NOT_FOUND)
    })
  })

  describe('host parameter', () => {
    const router = routerOf([{ path: '/t', domain: '{tenant}.example.com', handler }])

    it.each([
      ['http', 'http://acme.example.com/t'],
      ['https', 'https://acme.example.com/t'],
      ['a non-default port', 'http://acme.example.com:3000/t'],
      ['https on a non-default port', 'https://acme.example.com:8443/t']
    ])('captures the sub-domain over %s', async (_label, url) => {
      expect(await resolve(router, url)).toEqual({ path: '/t', params: { tenant: 'acme' } })
    })

    it('captures it lower-cased, as the host reaches the router', async () => {
      expect(await resolve(router, 'http://ACME.Example.com/t')).toEqual({ path: '/t', params: { tenant: 'acme' } })
    })

    it.each([
      ['another domain', 'http://acme.other.com/t'],
      ['the bare domain, which has no sub-domain to capture', 'http://example.com/t'],
      ['two labels, since a label holds no dot', 'http://a.b.example.com/t']
    ])('does not answer on %s', async (_label, url) => {
      expect(await resolve(router, url)).toBe(NOT_FOUND)
    })

    it('lets the handler read the tenant off the event, which is what the documentation teaches', async () => {
      const read = routerOf([{ path: '/t', domain: '{tenant}.example.com', handler: (event: any) => ({ tenant: event.get('tenant') }) }])

      expect(await read.dispatch(httpEvent('http://acme.example.com/t'))).toEqual({ tenant: 'acme' })
    })

    it('honours a rule on the host parameter', async () => {
      const ruled = routerOf([{ path: '/t', domain: '{tenant}.example.com', rules: { tenant: /[a-z]+/ }, handler }])

      expect(await resolve(ruled, 'http://acme.example.com/t')).toEqual({ path: '/t', params: { tenant: 'acme' } })
      expect(await resolve(ruled, 'http://acme2.example.com/t')).toBe(NOT_FOUND)
    })
  })

  describe('host and path parameters together', () => {
    const router = routerOf([{ path: '/orgs/:id/files/:name', domain: '{tenant}.example.com', handler }])

    it('captures both', async () => {
      expect(await resolve(router, 'http://acme.example.com/orgs/7/files/report')).toEqual({
        path: '/orgs/:id/files/:name',
        params: { tenant: 'acme', id: '7', name: 'report' }
      })
    })

    it('decodes the path parameters as it does on a route without a host', async () => {
      const bare = routerOf([{ path: '/files/:name', handler }])

      expect(await resolve(bare, 'http://acme.example.com/files/a%20b')).toEqual({ path: '/files/:name', params: { name: 'a b' } })
      expect(await resolve(
        routerOf([{ path: '/files/:name', domain: '{tenant}.example.com', handler }]),
        'http://acme.example.com/files/a%20b'
      )).toEqual({ path: '/files/:name', params: { tenant: 'acme', name: 'a b' } })
    })

    it('does not let a query string or a fragment into a parameter', async () => {
      expect(await resolve(router, 'http://acme.example.com/orgs/7/files/report?x=1#top')).toEqual({
        path: '/orgs/:id/files/:name',
        params: { tenant: 'acme', id: '7', name: 'report' }
      })
    })
  })

  describe('host that names its own port', () => {
    const router = routerOf([{ path: '/x', domain: '{tenant}.localhost:3000', handler }])

    it('matches that port and no other', async () => {
      expect(await resolve(router, 'http://acme.localhost:3000/x')).toEqual({ path: '/x', params: { tenant: 'acme' } })
      expect(await resolve(router, 'http://acme.localhost:4000/x')).toBe(NOT_FOUND)
      expect(await resolve(router, 'http://acme.localhost/x')).toBe(NOT_FOUND)
    })
  })

  it('keeps routes without a host answering on any host', async () => {
    const router = routerOf([{ path: '/x', handler }])

    expect(await resolve(router, 'http://anything.example.com:3000/x')).toEqual({ path: '/x', params: {} })
  })

  it('still reads the root path of a host parameter route', async () => {
    const router = routerOf([{ path: '/', domain: '{tenant}.example.com', handler }])

    expect(await resolve(router, 'http://acme.example.com/')).toEqual({ path: '/', params: { tenant: 'acme' } })
  })
})

describe('a group that declares a host', () => {
  it('restricts every child to it, imperatively', async () => {
    const router = routerOf([{ path: '/g', domain: 'admin.example.com', children: [{ path: '/y', handler }, { path: '/z', handler }] }])

    expect(await resolve(router, 'http://admin.example.com/g/y')).toEqual({ path: '/g/y', params: {} })
    expect(await resolve(router, 'http://admin.example.com/g/z')).toEqual({ path: '/g/z', params: {} })
    expect(await resolve(router, 'http://other.example.com/g/y')).toBe(NOT_FOUND)
    expect(await resolve(router, 'http://other.example.com/g/z')).toBe(NOT_FOUND)
  })

  it('lets its children read the host parameter', async () => {
    const router = routerOf([{ path: '/g', domain: '{tenant}.example.com', children: [{ path: '/:id', handler }] }])

    expect(await resolve(router, 'http://acme.example.com/g/5')).toEqual({ path: '/g/:id', params: { tenant: 'acme', id: '5' } })
    expect(await resolve(router, 'http://example.com/g/5')).toBe(NOT_FOUND)
  })

  it('carries the host down to a grandchild', async () => {
    const router = routerOf([{
      path: '/a',
      domain: 'admin.example.com',
      children: [{ path: '/b', children: [{ path: '/c', handler }] }]
    }])

    expect(await resolve(router, 'http://admin.example.com/a/b/c')).toEqual({ path: '/a/b/c', params: {} })
    expect(await resolve(router, 'http://other.example.com/a/b/c')).toBe(NOT_FOUND)
  })

  it('lets a child declare its own host, which then wins over the group, as every other option does', async () => {
    const router = routerOf([{
      path: '/g',
      domain: 'admin.example.com',
      children: [{ path: '/own', domain: 'ops.example.com', handler }, { path: '/inherited', handler }]
    }])

    expect(await resolve(router, 'http://ops.example.com/g/own')).toEqual({ path: '/g/own', params: {} })
    expect(await resolve(router, 'http://admin.example.com/g/own')).toBe(NOT_FOUND)
    expect(await resolve(router, 'http://admin.example.com/g/inherited')).toEqual({ path: '/g/inherited', params: {} })
  })

  it('keeps the protocol a group declares on every child', () => {
    // `protocol` is declared on the route and carried as an option, exactly as `domain` is.
    const router = routerOf([{ path: '/g', protocol: 'https', children: [{ path: '/y', handler }] }])

    expect(router.getRoutes().getRoutes().map((route) => route.getOption('protocol'))).toEqual(['https', 'https'])
  })

  it('leaves a route that declares neither a host nor a protocol without one', () => {
    const router = routerOf([{ path: '/g', children: [{ path: '/y', handler }] }])

    for (const route of router.getRoutes().getRoutes()) {
      expect(route.getOption('domain')).toBeUndefined()
      expect(route.getOption('protocol')).toBeUndefined()
    }
  })

  describe('declaratively', () => {
    it('restricts a controller to its host: @EventHandler(path, { domain })', async () => {
      @EventHandler('/a', { domain: 'admin.example.com' })
      class AdminController {
        // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
        @Get('/x')
        x (): any { return {} }
      }

      const router = await routerOfClasses(AdminController)

      expect(await resolve(router, 'http://admin.example.com/a/x')).toEqual({ path: '/a/x', params: {} })
      expect(await resolve(router, 'http://other.example.com/a/x')).toBe(NOT_FOUND)
    })

    it('captures the host parameter of a controller, as the multi-tenant article teaches', async () => {
      @EventHandler('/', { domain: '{tenant}.example.com', rules: { tenant: /[a-z0-9-]+/ } })
      class TenantController {
        // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
        @Get('/dashboard')
        dashboard (): any { return {} }
      }

      const router = await routerOfClasses(TenantController)

      expect(await resolve(router, 'http://acme.example.com/dashboard')).toEqual({ path: '/dashboard', params: { tenant: 'acme' } })
      expect(await resolve(router, 'http://acme.example.com:3000/dashboard')).toEqual({ path: '/dashboard', params: { tenant: 'acme' } })
      expect(await resolve(router, 'http://Acme_Corp.example.com/dashboard')).toBe(NOT_FOUND)
      expect(await resolve(router, 'http://example.com/dashboard')).toBe(NOT_FOUND)
    })

    it('lets a method narrow a controller to its own host', async () => {
      @EventHandler('/a', { domain: 'admin.example.com' })
      class Mixed {
        // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
        @Get('/own', { domain: 'ops.example.com' })
        own (): any { return {} }

        // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
        @Get('/inherited')
        inherited (): any { return {} }
      }

      const router = await routerOfClasses(Mixed)

      expect(await resolve(router, 'http://ops.example.com/a/own')).toEqual({ path: '/a/own', params: {} })
      expect(await resolve(router, 'http://admin.example.com/a/own')).toBe(NOT_FOUND)
      expect(await resolve(router, 'http://admin.example.com/a/inherited')).toEqual({ path: '/a/inherited', params: {} })
      expect(await resolve(router, 'http://ops.example.com/a/inherited')).toBe(NOT_FOUND)
    })
  })
})

describe('the scheme', () => {
  // `protocolPolicy` is what restricts a route to a scheme: it is read by the matcher, against what
  // the event says it was received over.
  const router = routerOf([
    { path: '/secure', method: 'POST', protocolPolicy: 'force-https', handler },
    { path: '/plain', method: 'POST', protocolPolicy: 'force-http', handler }
  ])

  it('answers a force-https route over https only', async () => {
    const answer = async (url: string): Promise<unknown> => {
      try { return (await router.findRoute(httpEvent(url, 'POST'))).getOption('path') } catch (error) {
        if (error instanceof RouteNotFoundError) { return NOT_FOUND }
        throw error
      }
    }

    expect(await answer('https://acme.example.com/secure')).toBe('/secure')
    expect(await answer('http://acme.example.com/secure')).toBe(NOT_FOUND)
    expect(await answer('http://acme.example.com/plain')).toBe('/plain')
    expect(await answer('https://acme.example.com/plain')).toBe(NOT_FOUND)
  })

  it('is what a whole group is held to when the group declares it', async () => {
    const group = routerOf([{ path: '/g', protocolPolicy: 'force-https', children: [{ path: '/y', handler }] }])

    expect(await resolve(group, 'https://acme.example.com/g/y')).toEqual({ path: '/g/y', params: {} })
    expect(await resolve(group, 'http://acme.example.com/g/y')).toBe(NOT_FOUND)
  })
})

import { OpenApiHandler, DEFAULT_SPEC_PATH } from '../src/OpenApiHandler'

const blueprintOf = (openapi: Record<string, unknown>): any => ({
  get: (key: string, fallback?: unknown) => key === 'stone.openapi' ? openapi : fallback
})

const eventOf = (url?: string): any => (url === undefined ? {} : { url: new URL(url) })

/** A container holding a router, which is now the normal case: deriving is the default. */
const containerOf = (...routes: any[]): any => ({
  has: (key: string) => key === 'router',
  make: () => ({ getRoutes: () => ({ getRoutes: () => routes }) })
})

const routeOf = (path: string, method: string, options: Record<string, unknown> = {}): any => ({
  path,
  method,
  getOption: (key: string, fallback?: unknown) => options[key] ?? fallback
})

describe('OpenApiHandler: the origin it advertises', () => {
  // The Node adapter builds `event.url` from the hostname alone, so it carries no port, while the
  // `Host` header carries the one the caller used.
  const advertised = (url: string, host?: unknown): string => {
    const handler = new OpenApiHandler({ container: containerOf(), blueprint: blueprintOf({}) })
    return (handler.spec({ url: new URL(url), headers: host === undefined ? {} : { host } } as any).servers as any)[0].url
  }

  const table: Array<[string, string, unknown, string]> = [
    ['the port the Host header names', 'http://localhost/openapi.json', 'localhost:8080', 'http://localhost:8080'],
    ['the port, whatever the case of the host', 'http://localhost/openapi.json', 'LocalHost:8080', 'http://localhost:8080'],
    ['an IPv6 literal with its port', 'http://[::1]/openapi.json', '[::1]:3000', 'http://[::1]:3000'],
    ['https on a port of its own', 'https://api.test/openapi.json', 'api.test:8443', 'https://api.test:8443'],
    ['no port when the header names none', 'http://localhost/openapi.json', 'localhost', 'http://localhost'],
    ['no port when there is no Host header', 'http://localhost/openapi.json', undefined, 'http://localhost'],
    ['the default port of the scheme as no port at all', 'http://localhost/openapi.json', 'localhost:80', 'http://localhost'],
    ['the port the url already carries', 'http://localhost:9000/openapi.json', 'localhost:8080', 'http://localhost:9000'],
    ['no port from a header naming another host', 'http://localhost/openapi.json', 'evil.test:6666', 'http://localhost'],
    ['no port that is not a number', 'http://localhost/openapi.json', 'localhost:abc', 'http://localhost'],
    ['no port that cannot exist', 'http://localhost/openapi.json', 'localhost:99999', 'http://localhost'],
    ['no port from a header that is not text', 'http://localhost/openapi.json', ['localhost:8080'], 'http://localhost']
  ]

  it.each(table)('advertises %s', (_name, url, host, expected) => {
    expect(advertised(url, host)).toBe(expected)
  })

  it('also reads a plain string url, and an event with no headers at all', () => {
    const handler = new OpenApiHandler({ container: containerOf(), blueprint: blueprintOf({}) })

    expect((handler.spec({ url: 'http://localhost:7000/openapi.json' } as any).servers as any)[0].url).toBe('http://localhost:7000')
  })
})

describe('OpenApiHandler', () => {
  describe('spec', () => {
    it('advertises the host that answered, not a build-time value', () => {
      // The same artefact runs behind a local port, a load balancer and an API Gateway stage: a URL
      // frozen at build time is wrong for at least two of them.
      const handler = new OpenApiHandler({ container: containerOf(), blueprint: blueprintOf({ info: { title: 'Tasks', version: '2.0.0' } }) })

      const local = handler.spec(eventOf('http://localhost:8080/openapi.json'))
      const prod = handler.spec(eventOf('https://api.example.com/v1/openapi.json?x=1'))

      expect(local.servers).toEqual([{ url: 'http://localhost:8080' }])
      expect(prod.servers).toEqual([{ url: 'https://api.example.com' }])
      expect(prod.info).toEqual({ title: 'Tasks', version: '2.0.0' })
    })

    it('lets configuration override the servers', () => {
      const handler = new OpenApiHandler({
        container: containerOf(),
        blueprint: blueprintOf({ servers: [{ url: 'https://cdn.example.com', description: 'edge' }] })
      })

      expect(handler.spec(eventOf('http://localhost:8080/openapi.json')).servers)
        .toEqual([{ url: 'https://cdn.example.com', description: 'edge' }])
    })

    it('describes the configured routes', () => {
      const handler = new OpenApiHandler({
        container: containerOf(),
        blueprint: blueprintOf({
          routes: [{ path: '/tasks', method: 'get', openapi: { summary: 'List tasks' } }]
        })
      })

      const document = handler.spec(eventOf('http://localhost/openapi.json'))

      expect((document.paths['/tasks'] as any)?.get?.summary).toBe('List tasks')
    })

    it('serves a pre-built document untouched when the app assembles its own', () => {
      const document: any = { openapi: '3.1.0', info: { title: 'Mine', version: '9' }, paths: {} }
      const handler = new OpenApiHandler({ container: containerOf(), blueprint: blueprintOf({ document }) })

      expect(handler.spec(eventOf('http://localhost/openapi.json'))).toBe(document)
    })

    it('falls back to `/` when the event carries no usable url', () => {
      const handler = new OpenApiHandler({ container: containerOf(), blueprint: blueprintOf({}) })

      expect(handler.spec(eventOf()).servers).toEqual([{ url: '/' }])
      expect(handler.spec({ url: 'not-a-url' } as any).servers).toEqual([{ url: '/' }])
    })
  })

  describe('docs', () => {
    it('renders an explorer pointing at the spec path', () => {
      const handler = new OpenApiHandler({
        container: containerOf(),
        blueprint: blueprintOf({ route: '/v1/openapi.json', info: { title: 'Tasks', version: '1' } })
      })

      const html = handler.docs(eventOf('http://localhost/docs'))

      expect(html).toContain('"/v1/openapi.json"')
      expect(html).toContain('Tasks')
    })

    it('uses the default spec path when none is configured', () => {
      const handler = new OpenApiHandler({ container: containerOf(), blueprint: blueprintOf({}) })

      expect(handler.docs(eventOf('http://localhost/docs'))).toContain(JSON.stringify(DEFAULT_SPEC_PATH))
    })
  })
})

describe('OpenApiHandler: deriving from the router', () => {
  it('derives every path from the routing table, so nothing is restated', () => {
    // The point of the whole chain: a route already says what it is, so the document is a view of
    // the application rather than a second description of it.
    const NameSchema = { validate: () => ({ success: true as const, value: {} }) }
    const handler = new OpenApiHandler({
      container: containerOf(
        routeOf('/users', 'GET', { name: 'users.list' }),
        routeOf('/users', 'POST', { validation: NameSchema, auth: true })
      ),
      blueprint: blueprintOf({ info: { title: 'Tasks', version: '1.0.0' } })
    })

    const document: any = handler.spec(eventOf('http://localhost/openapi.json'))

    expect(Object.keys(document.paths)).toEqual(['/users'])
    expect(document.paths['/users'].get.operationId).toBe('users.list')
    expect(document.paths['/users'].post.security).toEqual([{ bearerAuth: [] }])
  })

  it('refuses to publish a contract with no router, and says what to do', () => {
    // No router means no routes, which means there is no contract. An empty document would be a lie.
    const handler = new OpenApiHandler({
      container: { has: () => false } as any,
      blueprint: blueprintOf({})
    })

    expect(() => handler.spec(eventOf('http://localhost/openapi.json')))
      .toThrow(/without a router.*@Routing\(\)/s)
  })

  it('refuses just as clearly when nothing bound a container at all', () => {
    const handler = new OpenApiHandler({ blueprint: blueprintOf({}) } as any)

    expect(() => handler.spec(eventOf('http://localhost/openapi.json'))).toThrow(/without a router/)
  })

  it('can be told to stop deriving, for a hand-written document', () => {
    const handler = new OpenApiHandler({
      container: { has: () => false } as any,
      blueprint: blueprintOf({ deriveFromRouter: false, routes: [{ path: '/x', method: 'GET', openapi: { summary: 'x' } }] })
    })

    const document: any = handler.spec(eventOf('http://localhost/openapi.json'))

    expect(document.paths['/x'].get.summary).toBe('x')
  })
})

describe('OpenApiHandler: schema classes at request time', () => {
  it('builds a schema class through the container, so its rules get their services', () => {
    // At request time the container is already up, so the served contract is as complete as the one
    // the console command exports.
    class NeedsI18n {
      private readonly label: string
      constructor ({ i18n }: any) { this.label = i18n.t('validation.name') }
      rules (): any { return { body: { validate: () => ({ success: true as const, value: this.label }) } } }
    }

    const container: any = {
      has: (key: string) => key === 'router',
      make: () => ({ getRoutes: () => ({ getRoutes: () => [routeOf('/users', 'POST', { validation: 'createUser' })] }) }),
      resolve: (Class: any) => new Class({ i18n: { t: () => 'translated' } })
    }
    const blueprint: any = {
      get: (key: string, fallback?: unknown) => {
        if (key === 'stone.openapi') return {}
        if (key === 'stone.validation.schemas') return { createUser: NeedsI18n }
        return fallback
      }
    }

    const document: any = new OpenApiHandler({ container, blueprint }).spec(eventOf('http://localhost/openapi.json'))

    expect(document.paths['/users'].post.requestBody).toBeDefined()
  })
})


describe('where the explorer looks for the document', () => {
  const handlerWith = (config: Record<string, unknown>, router?: unknown): any => {
    const blueprint: any = { get: (key: string, fallback?: unknown) => (key === 'stone.openapi' ? config : fallback) }
    const container: any = {
      has: () => router !== undefined,
      make: () => router,
      resolve: (target: any) => target
    }
    return new OpenApiHandler({ blueprint, container })
  }

  const routerAt = (url: string): any => ({
    getRoutes: () => ({ getRoutes: () => [] }),
    generate: ({ name }: { name: string }) => (name === 'openapi.spec' ? url : '')
  })

  it('asks the router, because a prefix moves the document', () => {
    // The defect: the page printed the declared path, so behind `/v1` it asked for `/openapi.json`
    // and got a 404. Writing the prefix into the path made the router apply its own on top and the
    // document moved to `/v1/v1/openapi.json`.
    const html = handlerWith({}, routerAt('/v1/openapi.json')).docs({} as any)

    expect(html).toContain('/v1/openapi.json')
    expect(html).not.toContain('"/openapi.json"')
  })

  it('serves the explorer with the digest of the files it loads', () => {
    // What the page serves to every visitor, from the handler that answers `/docs`.
    const html = handlerWith({}).docs({} as any)

    expect(html).toMatch(/<script src="https:\/\/unpkg\.com\/swagger-ui-dist@5\.\d+\.\d+\/swagger-ui-bundle\.js" integrity="sha384-[^"]+" crossorigin="anonymous">/)
  })

  it('lets a document hosted elsewhere be stated outright', () => {
    const html = handlerWith({ swaggerUi: { specUrl: 'https://cdn.example.test/api.json' } }, routerAt('/v1/openapi.json')).docs({} as any)

    expect(html).toContain('https://cdn.example.test/api.json')
  })

  it('names the default path when the document is not served here and no router can say where it is', () => {
    // The application refuses to start in this case (see OpenApiRoutesMiddleware); the handler still
    // answers with a string, never an undefined URL, when it is built on its own.
    const html = handlerWith({ route: { json: false } }).docs({} as any)

    expect(html).toContain(JSON.stringify(DEFAULT_SPEC_PATH))
  })

  it('falls back to the declared path when no router can answer', () => {
    const html = handlerWith({ route: { json: { path: '/contract.json', auth: true } } }).docs({} as any)

    expect(html).toContain('/contract.json')
  })
})

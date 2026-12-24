import { moduleName, sanitize, createIntrospectionTools } from '../src/introspection'

class Handler {}
const tool = (tools: any[], name: string): any => tools.find((t) => t.name === name)

describe('moduleName', () => {
  it('names strings, functions, meta-modules, and falls back', () => {
    expect(moduleName('x')).toBe('x')
    expect(moduleName(Handler)).toBe('Handler')
    expect(moduleName({ module: Handler })).toBe('Handler')
    expect(moduleName({ name: 'Named' })).toBe('Named')
    expect(moduleName(undefined)).toBe('unknown')
    expect(moduleName(42)).toBe('unknown')
    expect(moduleName(() => {})).toBe('anonymous')
  })

  it('reads a name back from what a serialisation left, so the file and the blueprint agree', () => {
    expect(moduleName('[Function: Audit]')).toBe('Audit')
    expect(moduleName('[AuditPipe]')).toBe('AuditPipe')
    expect(moduleName('[circular: stone.x]')).toBe('[circular: stone.x]')
    expect(moduleName('auth')).toBe('auth')
  })

  it('names an instance by its class, and a bare record as unknown', () => {
    expect(moduleName(new Handler())).toBe('Handler')
    expect(moduleName(new (class {})())).toBe('Object')
    expect(moduleName({})).toBe('unknown')
    expect(moduleName(Object.create(null))).toBe('unknown')
  })
})

describe('sanitize', () => {
  it('redacts secret-looking keys and labels functions/regexps', () => {
    const out: any = sanitize({ token: 'abc', nested: { password: 'p', ok: 1 }, fn: () => {}, re: /a/, list: [1, 2] })
    expect(out.token).toBe('[redacted]')
    expect(out.nested.password).toBe('[redacted]')
    expect(out.nested.ok).toBe(1)
    expect(out.fn).toContain('[Function:')
    expect(out.re).toBe('/a/')
    expect(out.list).toEqual([1, 2])
  })

  it('passes primitives and null through, and writes what JSON cannot hold as text', () => {
    expect(sanitize('s')).toBe('s')
    expect(sanitize(null)).toBe(null)
    expect(sanitize(undefined)).toBe(undefined)
    expect(sanitize(3)).toBe(3)
    expect(sanitize(false)).toBe(false)
    expect(sanitize(10n)).toBe('10n')
    expect(sanitize(Symbol('s'))).toBe('Symbol(s)')
    expect(sanitize(new Date('2026-01-02T03:04:05Z'))).toBe('2026-01-02T03:04:05.000Z')
    expect(sanitize(new Date('nope'))).toBe('Invalid Date')
    expect(sanitize(class Named {})).toBe('[Function: Named]')
    expect(() => JSON.stringify(sanitize({ big: 10n, symbol: Symbol('s') }))).not.toThrow()
  })

  it('labels an instance of a class instead of walking what is inside it', () => {
    // A schema, a client with a socket, a logger: their internals are implementation, not configuration.
    class Client { secretless = { deep: { deeper: 1 } } }
    expect(sanitize({ client: new Client(), map: new Map([[1, 2]]), both: [new Client()] })).toEqual({
      client: '[Client]',
      map: '[Map]',
      both: ['[Client]']
    })
    expect(sanitize(Object.create(null, { a: { value: 1, enumerable: true } }))).toEqual({ a: 1 })
  })

  it('follows a value as deep as it goes: there is no fixed cut at six levels', () => {
    const value = { a: { b: { c: { d: { e: { f: { g: { h: { i: 'deep' } } } } } } } } }
    expect(sanitize(value)).toEqual(value)
  })

  it('stops at a value that refers back to one it is inside, and says so', () => {
    const truncated: any[] = []
    const loop: any = { name: 'loop', list: [] }
    loop.self = loop
    loop.list.push(loop)

    const out: any = sanitize(loop, { path: 'stone.loop', truncated })

    expect(out.self).toBe('[circular: stone.loop]')
    expect(out.list).toEqual(['[circular: stone.loop]'])
    expect(truncated).toEqual(expect.arrayContaining([
      { path: 'stone.loop.list[0]', reason: 'circular', detail: 'stone.loop' },
      { path: 'stone.loop.self', reason: 'circular', detail: 'stone.loop' }
    ]))
    expect(truncated).toHaveLength(2)
  })

  it('names the root of what refers to itself when it has no path', () => {
    const loop: any = {}
    loop.self = loop

    expect(sanitize(loop)).toEqual({ self: '[circular: (root)]' })
  })

  it('does not call a value circular only because it appears twice', () => {
    const shared = { x: 1 }
    expect(sanitize({ a: shared, b: shared, list: [shared, shared] })).toEqual({ a: { x: 1 }, b: { x: 1 }, list: [{ x: 1 }, { x: 1 }] })
  })

  it('stops at the depth it is given, with a marker and a report', () => {
    const truncated: any[] = []

    expect(sanitize({ a: { b: { c: 1 } } }, { maxDepth: 2, truncated })).toEqual({ a: { b: '[truncated: nesting deeper than 2]' } })
    expect(truncated).toEqual([{ path: 'a.b', reason: 'depth', detail: 'nesting deeper than 2' }])
  })

  it('stops after the values it is given, in an array and in an object, and says how many were left out', () => {
    const truncated: any[] = []

    const list: any = sanitize({ items: [1, 2, 3, 4, 5] }, { maxNodes: 4, truncated })
    expect(list.items).toEqual([1, 2, '[truncated: 3 more items]'])

    const record: any = sanitize({ a: 1, b: 2, c: 3, d: 4 }, { maxNodes: 3, truncated })
    expect(record).toEqual({ a: 1, b: 2, '[truncated]': '2 more entries' })

    expect(truncated).toEqual(expect.arrayContaining([
      { path: 'items', reason: 'size', detail: '2 of 5 items kept' },
      { path: '', reason: 'size', detail: '2 of 4 entries kept' }
    ]))
  })

  it('gives every entry its own budget when asked, so a big one cannot starve the others', () => {
    const big = Array.from({ length: 100 }, (_, i) => i)
    const out: any = sanitize({ big, routes: [{ path: '/a' }, { path: '/b' }] }, { maxNodes: 10, budgetPerEntry: true })

    expect(out.big.at(-1)).toMatch(/^\[truncated: /)
    expect(out.routes).toEqual([{ path: '/a' }, { path: '/b' }])
  })

  it('shortens a long string and says how much was left out', () => {
    const truncated: any[] = []
    const out: any = sanitize({ text: 'abcdefghij' }, { maxString: 4, path: 'stone', truncated })

    expect(out.text).toBe('abcd…[truncated: 6 more characters]')
    expect(truncated).toEqual([{ path: 'stone.text', reason: 'string', detail: '10 characters, 4 kept' }])
  })
})

describe('createIntrospectionTools', () => {
  const blueprint: any = {
    get: (key: string, fb: unknown) => {
      const store: Record<string, unknown> = {
        'stone.name': 'demo',
        'stone.env': 'dev',
        'stone.adapter.platform': 'node_http',
        'stone.router.definitions': [
          { path: '/', name: 'home', methods: ['GET'], handler: Handler, middleware: [Handler], children: [{ path: '/x', method: 'POST' }] }
        ],
        'stone.adapter.commands': [{ options: { name: 'mcp', alias: 'm', desc: 'x' } }],
        'stone.adapters': [{ platform: 'node_http', default: true }],
        'stone.providers': [Handler],
        'stone.kernel': { eventHandler: Handler, middleware: [Handler], errorHandlers: { RouterError: {} } },
        'stone.keyRouting.definitions': [{ key: 'user.created', module: Handler }],
        stone: { name: 'demo', secretKey: 'shh' }
      }
      return key in store ? store[key] : fb
    }
  }
  const tools = createIntrospectionTools(blueprint)

  it('stone_app summarizes name/env/platform and counts', () => {
    const r: any = tool(tools, 'stone_app').handler({})
    expect(r.name).toBe('demo')
    expect(r.platform).toBe('node_http')
    expect(r.counts.routes).toBe(1)
    expect(r.counts.commands).toBe(1)
  })

  it('stone_routes lists a route per method and path with handler and middleware names', () => {
    const r: any = tool(tools, 'stone_routes').handler({})
    expect(r).toEqual([{ method: 'POST', path: '/x', name: 'home', handler: 'Handler', middleware: ['Handler'] }])
  })

  it('stone_commands / adapters / providers / kernel / key_routes', () => {
    expect(tool(tools, 'stone_commands').handler({})[0].name).toBe('mcp')
    expect(tool(tools, 'stone_adapters').handler({}).active).toBe('node_http')
    expect(tool(tools, 'stone_providers').handler({})).toEqual(['Handler'])
    const k: any = tool(tools, 'stone_kernel').handler({})
    expect(k.eventHandler).toBe('Handler')
    expect(k.errorHandlers).toEqual(['RouterError'])
    expect(tool(tools, 'stone_key_routes').handler({})[0].key).toBe('user.created')
  })

  it('stone_config lists top-level keys, reads a key, and redacts secrets', () => {
    expect(tool(tools, 'stone_config').handler({})).toContain('name')
    expect(tool(tools, 'stone_config').handler({ key: 'stone.name' })).toBe('demo')
    expect((tool(tools, 'stone_config').handler({ key: 'stone' }) as any).secretKey).toBe('[redacted]')
  })
})

describe('stone_routes over hand-written definitions', () => {
  /** The routes the tool lists for a router configuration, with nothing published. */
  const routesOf = (definitions: unknown[], router: Record<string, unknown> = {}): any[] => {
    const store: Record<string, unknown> = { 'stone.router.definitions': definitions, ...Object.fromEntries(Object.entries(router).map(([k, v]) => [`stone.router.${k}`, v])) }
    const blueprint: any = { get: (key: string, fallback: unknown) => key in store ? store[key] : fallback }
    return tool(createIntrospectionTools(blueprint, '/nowhere/published'), 'stone_routes').handler({})
  }

  it('answers GET for a route that declares no method, and one entry per method it declares', () => {
    expect(routesOf([{ path: '/a', handler: Handler }, { path: '/b', method: 'PUT', methods: ['PATCH', 'DELETE'], handler: Handler }]).map((r) => `${r.method} ${r.path}`))
      .toEqual(['GET /a', 'PUT /b', 'PATCH /b', 'DELETE /b'])
  })

  it('names the handler the way `stone router list` does: Class@action, a function, or a redirect', () => {
    function health (): void {}

    const routes = routesOf([
      { path: '/a', handler: { module: Handler, isClass: true, action: 'show' } },
      { path: '/b', handler: { module: Handler, isClass: true } },
      { path: '/c', handler: { module: Handler, action: 'show' } },
      { path: '/d', handler: health },
      { path: '/e', handler: { module: health, isFactory: true } },
      { path: '/f', redirect: '/a' },
      { path: '/g' }
    ])

    expect(routes.map((r) => r.handler)).toEqual(['Handler@show', 'Handler@handle', 'Handler@show', 'health', 'health', 'redirect', undefined])
  })

  it('joins a group\'s path, name and middleware with its routes\', parent first, and merges the handler', () => {
    const [route]: any[] = routesOf([{
      path: '/tasks',
      name: 'tasks',
      middleware: ['auth'],
      handler: { module: Handler, isClass: true, action: 'handle' },
      children: [{ path: '/:id/', name: 'show', middleware: [Handler], excludeMiddleware: ['audit'], handler: { action: 'show' }, rules: { id: /\d+/ } }]
    }])

    expect(route).toEqual({
      method: 'GET',
      path: '/tasks/:id',
      name: 'tasks.show',
      handler: 'Handler@show',
      middleware: ['auth', 'Handler'],
      excludeMiddleware: ['audit'],
      options: { rules: { id: '/\\d+/' } }
    })
  })

  it('folds groups inside groups, and a path given as a list into one entry per path', () => {
    const routes = routesOf([{
      path: ['/v1', '/v2'],
      children: [{ path: '/users', defaults: { page: 1 }, children: [{ path: '/me', defaults: { page: 2 }, handler: Handler }] }],
      defaults: { page: 0 }
    }])

    expect(routes.map((r) => r.path)).toEqual(['/v1/users/me', '/v2/users/me'])
    expect(routes[0].options).toEqual({ defaults: { page: 2 } })
  })

  it('applies the router prefix, unless the route escapes it or replaces it', () => {
    const routes = routesOf([
      { path: '/a', handler: Handler },
      { path: '/health', prefix: false, handler: Handler },
      { path: '/b', prefix: '/internal', handler: Handler }
    ], { prefix: '/api/' })

    expect(routes.map((r) => r.path)).toEqual(['/api/a', '/health', '/internal/b'])
  })

  it('accumulates the options a module declared composable, and lets a route replace the others', () => {
    const [route] = routesOf([{
      path: '/admin',
      gate: 'staff',
      scope: 'group',
      children: [{ path: '/users', gate: 'admin', scope: 'route', handler: Handler }]
    }], { composableProps: ['gate'] })

    expect(route.options).toEqual({ gate: ['staff', 'admin'], scope: 'route' })
  })

  it('keeps a lone composable option as it is', () => {
    const [route] = routesOf([{ path: '/admin', gate: 'staff', children: [{ path: '/users', handler: Handler }] }], { composableProps: ['gate'] })

    expect(route.options).toEqual({ gate: 'staff' })
  })

  it('redacts an option whose name looks like a secret, on a route as anywhere else', () => {
    const [route] = routesOf([{ path: '/a', handler: Handler, authz: 'staff', apiKey: 'k', guard: 'jwt' }])

    expect(route.options).toEqual({ authz: '[redacted]', apiKey: '[redacted]', guard: 'jwt' })
  })

  it('lets a function handler stand alone instead of merging it with its group\'s', () => {
    function inline (): void {}
    const [route] = routesOf([{ path: '/g', handler: { module: Handler, isClass: true }, children: [{ path: '/x', handler: inline }] }])

    expect(route.handler).toBe('inline')
  })

  it('skips a definition without a path, as the router does, and ignores what is not a definition', () => {
    expect(routesOf([{ handler: Handler }, { path: '', handler: Handler }, null, 3, { path: '/ok', handler: Handler }])).toEqual([
      { method: 'GET', path: '/ok', handler: 'Handler' }
    ])
  })

  it('says so when a group contains itself, instead of looping or dropping it silently', () => {
    const group: any = { path: '/loop', children: [] }
    group.children.push({ path: '/in', handler: Handler }, group)

    const routes = routesOf([group])

    expect(routes).toEqual([
      { method: 'GET', path: '/loop/in', handler: 'Handler' },
      { path: '/loop', note: 'a route group contains itself: the routes inside it are not listed' }
    ])
    expect(tool(createIntrospectionTools({ get: (_k: string, fb: unknown) => fb } as any, '/nowhere'), 'stone_app').handler({}).counts.routes).toBe(0)
  })

  it('says so when groups are nested past the limit', () => {
    let group: any = { path: '/leaf', handler: Handler }
    for (let i = 0; i < 70; i++) { group = { path: '/g', children: [group] } }

    const routes = routesOf([group])

    expect(routes).toHaveLength(1)
    expect(routes[0].note).toMatch(/nested deeper than 64/)
  })

  it('passes on the marker a serialisation left where a definition should be', () => {
    expect(routesOf([{ path: '/tasks', children: ['[circular: stone.router.definitions[0]]'] }])).toEqual([
      { path: '/tasks', note: '[circular: stone.router.definitions[0]]' }
    ])
  })

  it('counts routes, not groups or notes', () => {
    const store: Record<string, unknown> = { 'stone.router.definitions': [{ path: '/g', children: [{ path: '/a', handler: Handler }, { path: '/b', handler: Handler }] }, 'x'] }
    const blueprint: any = { get: (key: string, fallback: unknown) => key in store ? store[key] : fallback }

    expect(tool(createIntrospectionTools(blueprint, '/nowhere'), 'stone_app').handler({}).counts.routes).toBe(2)
  })
})

describe('stone_kernel and stone_key_routes over partial configuration', () => {
  const toolsFor = (store: Record<string, unknown>): any[] => createIntrospectionTools({ get: (key: string, fallback: unknown) => key in store ? store[key] : fallback } as any, '/nowhere')

  it('answer with what is there, and nothing for what is not', () => {
    const tools = toolsFor({ 'stone.keyRouting.definitions': [{ key: 'order.shipped', action: 'handle' }] })

    expect(tool(tools, 'stone_kernel').handler({})).toEqual({})
    expect(tool(tools, 'stone_key_routes').handler({})).toEqual([{ key: 'order.shipped', action: 'handle' }])
  })
})

describe('stone_routes over a published file', () => {
  it('reads a function handler the way it was written to the file, so a group\'s handler is not merged into it', () => {
    const [route]: any[] = tool(createIntrospectionTools({ get: (_k: string, fb: unknown) => fb } as any, '/nowhere'), 'stone_routes')
      .handler({})
    expect(route).toBeUndefined()

    const store: Record<string, unknown> = {
      'stone.router.definitions': [{ path: '/g', handler: { module: '[Function: Group]', isClass: true }, children: [{ path: '/x', handler: '[Function: inline]' }] }]
    }
    const [read]: any[] = tool(createIntrospectionTools({ get: (k: string, fb: unknown) => k in store ? store[k] : fb } as any, '/nowhere'), 'stone_routes').handler({})

    expect(read.handler).toBe('inline')
  })
})

import { StoneApp, defineStoneApp, stoneApp } from '@stone-js/core'
import { nodeHttpAdapterBlueprint } from '@stone-js/node-http-adapter'
import { defineRoutes, routerBlueprint } from '@stone-js/router'
import { check } from '../../src/check/checker'
import { readProject } from '../../src/check/project'
import { bootForCheck } from '../../src/check/boot'
import type { CheckProject, CheckSnapshot, Finding } from '../../src/check/declarations'
import { boot, declarative, imperative } from './support/apps'
import { makeProject, removeProjects } from './support/project'

/** A project with nothing in it, so that only the application is judged. */
const bare: CheckProject = { root: '/nowhere', decoratedFiles: [], reflectMetadataFiles: [], testConfigs: [] }

/** A project that declares what a real one does. */
const withPackage = (dependencies: Record<string, string> = {}, scripts: Record<string, string> = { test: 'stone test' }): CheckProject => ({
  ...bare,
  packageJson: { dependencies, scripts }
})

const codes = (findings: Finding[]): string[] => findings.map((finding) => finding.code)

afterEach(removeProjects)

describe.each([['declarative', declarative], ['imperative', imperative]])('what the rules find in a %s application', (_flavour, apps) => {
  it('finds nothing in an application that is in order', async () => {
    const snapshot = await boot(apps().passing)

    expect(snapshot.complete).toBe(true)
    expect(snapshot.failure).toBeUndefined()
    expect(check(snapshot, bare)).toEqual([])
    expect(check(snapshot, withPackage({ '@stone-js/node-http-adapter': '^0.8.20' }))).toEqual([])
  })

  it('finds that no adapter is registered, and names the one to add', async () => {
    const findings = check(await boot(apps().noAdapter), bare)

    expect(findings).toEqual([{
      code: 'STONE_CHECK_NO_ADAPTER',
      severity: 'error',
      message: expect.stringContaining('registers no adapter'),
      fix: expect.stringContaining('@NodeHttp()'),
      docs: '/docs/foundations/adapters',
      where: 'stone.adapters'
    }])
  })

  it('finds that several adapters are registered and none is the default', async () => {
    const findings = check(await boot(apps().noDefaultAdapter), bare)

    expect(findings).toHaveLength(1)
    expect(findings[0]).toMatchObject({
      code: 'STONE_CHECK_NO_DEFAULT_ADAPTER',
      severity: 'error',
      fix: 'Mark exactly one adapter as the default, for example `@NodeHttp({ default: true })`.',
      where: 'stone.adapters'
    })
    expect(findings[0].message).toMatch(/^2 adapters are registered \((node_console and broker|broker and node_console)\) and none is the default/)
  })

  it('finds a misspelt setting, at the top and one level down, and says what was meant', async () => {
    const findings = check(await boot(apps().misspeltKeys), bare)

    expect(findings.map(({ code, severity, where, fix }) => ({ code, severity, where, fix }))).toEqual([
      { code: 'STONE_CHECK_UNKNOWN_KEY', severity: 'warning', where: 'stone.kernal', fix: 'Rename `stone.kernal` to `stone.kernel`.' },
      { code: 'STONE_CHECK_UNKNOWN_KEY', severity: 'warning', where: 'stone.loger', fix: 'Rename `stone.loger` to `stone.logger`.' }
    ])
    expect(findings[0].message).toContain('Did you mean `stone.kernel`?')
  })

  it('finds a route option no module reads, and says which one was meant and on which route', async () => {
    const findings = check(await boot(apps().routeOptionTypo), bare)

    expect(findings).toHaveLength(1)
    expect(findings[0]).toMatchObject({
      code: 'STONE_CHECK_ROUTE_OPTION_TYPO',
      severity: 'warning',
      fix: 'Rename the route option `validate` to `validation`.',
      docs: '/docs/routing/definitions'
    })
    expect(findings[0].where).toMatch(/^GET \/notes/)
  })

  it('finds a route definition with no path, which the router drops without a word', async () => {
    const findings = check(await boot(apps().routeWithoutPath), bare)

    expect(findings).toHaveLength(1)
    expect(findings[0]).toMatchObject({
      code: 'STONE_CHECK_ROUTE_WITHOUT_PATH',
      severity: 'error',
      fix: 'Give every route and every group a `path`, or remove the definition that was meant to be one.'
    })
    expect(findings[0].where).toBe('stone.router.definitions[0] (orphans)')
  })

  it('finds the duplicate route that the router refuses at boot, with the router\'s own words', async () => {
    const snapshot = await boot(apps().duplicateRoute)
    const findings = check(snapshot, bare)

    expect(snapshot.complete).toBe(true)
    expect(findings).toHaveLength(1)
    expect(findings[0]).toMatchObject({
      code: 'STONE_CHECK_DUPLICATE_ROUTE',
      severity: 'error',
      docs: '/docs/routing/definitions'
    })
    expect(findings[0].message).toContain('Duplicate route detected for GET /same')
    expect(findings[0].where).toMatch(/^GET \/same/)
  })

  it('finds that the application has no main event handler, and says what the other checks skipped', async () => {
    const snapshot = await boot(apps().noEventHandler)
    const findings = check(snapshot, bare)

    expect(snapshot.complete).toBe(false)
    expect(findings.map(({ code, severity }) => ({ code, severity }))).toEqual([
      { code: 'STONE_CHECK_NO_EVENT_HANDLER', severity: 'error' },
      { code: 'STONE_CHECK_INCOMPLETE', severity: 'info' }
    ])
    expect(findings[0]).toMatchObject({
      where: 'stone.kernel.eventHandler',
      docs: '/docs/essentials/event-handlers',
      fix: expect.stringContaining('`handle` method under `@StoneApp()`')
    })
  })

  it('finds a module that is installed and never turned on, and says how to turn it on', async () => {
    const snapshot = await boot(apps().passing)
    const findings = check(snapshot, withPackage({ '@stone-js/validation': '^0.8.20', '@stone-js/node-http-adapter': '^0.8.20' }))

    expect(findings).toEqual([{
      code: 'STONE_CHECK_MODULE_NOT_ACTIVATED',
      severity: 'warning',
      message: expect.stringContaining('`@stone-js/validation` is in your dependencies but the application never turns it on'),
      fix: 'Add `@Validation()` from `@stone-js/validation` to the application class, or `validationBlueprint` to your blueprint.',
      docs: '/docs/extensions/validation',
      where: 'package.json (@stone-js/validation)'
    }])
  })

  it('does not say so about a module that the application does turn on', async () => {
    const snapshot = await boot(apps().validating)

    expect(check(snapshot, withPackage({ '@stone-js/validation': '^0.8.20' }))).toEqual([])
  })

  it('finds an adapter that is installed and not registered', async () => {
    const findings = check(await boot(apps().passing), withPackage({ '@stone-js/node-cli-adapter': '^0.8.20' }))

    expect(codes(findings)).toEqual(['STONE_CHECK_MODULE_NOT_ACTIVATED'])
    expect(findings[0].fix).toContain('`@NodeConsole()`')
  })
})

describe('what the rules find when the application cannot be assembled', () => {
  it('finds a legacy decorator, and says which transformer to configure', async () => {
    // What a transformer that emits the legacy form does: it calls the decorator with the class alone.
    const snapshot = await bootForCheck({
      stoneApp: stoneApp as any,
      modules: () => {
        (StoneApp({ name: 'Legacy' }) as any)(class Legacy {})
        return []
      }
    })
    const findings = check(snapshot, bare)

    expect(snapshot.complete).toBe(false)
    expect(snapshot.context).toBeUndefined()
    expect(findings).toHaveLength(2)
    expect(findings[0]).toMatchObject({
      code: 'STONE_CHECK_LEGACY_DECORATORS',
      severity: 'error',
      docs: '/docs/start/troubleshooting',
      where: 'Legacy'
    })
    expect(findings[0].fix).toContain('`experimentalDecorators: true`')
    expect(findings[0].fix).toContain('"2023-11"')
    expect(findings[1].code).toBe('STONE_CHECK_INCOMPLETE')
  })

  it('reports any other failure as itself, with the error\'s own message and where it came from', async () => {
    const snapshot = await bootForCheck({ stoneApp: stoneApp as any, modules: () => { throw new TypeError('Cannot read properties of undefined') } })
    const findings = check(snapshot, bare)

    expect(findings[0]).toEqual({
      code: 'STONE_CHECK_BOOT_FAILED',
      severity: 'error',
      message: 'The application could not be assembled: Cannot read properties of undefined',
      fix: 'Fix the error the message names, then run `stone check` again.',
      docs: '/docs/start/troubleshooting',
      where: 'TypeError'
    })
  })

  it('takes the docs pointer and the place from an error that carries them, even one it has no rule for', async () => {
    const error = Object.assign(new Error('The cache driver is not configured.'), {
      code: 'SOME_OTHER_CODE',
      metadata: { docs: '/docs/extensions/cache', where: 'stone.cache.driver' }
    })
    const findings = check(await bootForCheck({ stoneApp: stoneApp as any, modules: () => { throw error } }), bare)

    expect(findings[0]).toMatchObject({ code: 'STONE_CHECK_BOOT_FAILED', docs: '/docs/extensions/cache', where: 'stone.cache.driver' })
  })

  it('keeps what was assembled when the failure came after the blueprint was built', async () => {
    const snapshot = await bootForCheck({
      stoneApp: stoneApp as any,
      modules: declarative().passing,
      configure: () => { throw new Error('a configure function failed') }
    })

    expect(snapshot.complete).toBe(false)
    expect(snapshot.context?.stone).toBeDefined()
    expect(snapshot.failure?.message).toBe('a configure function failed')
  })

  it('writes a failure that is not an Error as text, and keeps no metadata it does not have', async () => {
    const snapshot = await bootForCheck({ stoneApp: stoneApp as any, modules: () => { throw 'plain text' } }) // eslint-disable-line no-throw-literal

    expect(snapshot.failure).toEqual({ name: 'Error', message: 'plain text' })
  })

  it('keeps the metadata of an error as the plain data it would be in a file: what JSON cannot hold is dropped or written as JSON writes it', async () => {
    const error = Object.assign(new Error('boom'), {
      metadata: { docs: '/docs/x', skipped: undefined, run: () => 1, when: new Date(0), nested: { gone: undefined, list: [1, undefined, 'a'] } }
    })

    const snapshot = await bootForCheck({ stoneApp: stoneApp as any, modules: () => { throw error } })

    expect(snapshot.failure?.metadata).toEqual({ docs: '/docs/x', when: '1970-01-01T00:00:00.000Z', nested: { list: [1, null, 'a'] } })
    expect(Object.keys(snapshot.failure?.metadata ?? {})).toEqual(['docs', 'when', 'nested'])
  })

  describe('when the metadata of the error cannot be written as JSON', () => {
    const failing = async (metadata: unknown): Promise<CheckSnapshot> =>
      await bootForCheck({ stoneApp: stoneApp as any, modules: () => { throw Object.assign(new Error('boom'), { metadata }) } })

    it('still answers, and keeps the entries that can be written, when one refers to itself', async () => {
      const looped: Record<string, unknown> = { kind: 'loop' }
      looped.self = looped

      const snapshot = await failing({ docs: '/docs/x', where: 'stone.x', cause: looped, nested: { keep: [1, 2] } })

      expect(snapshot.complete).toBe(false)
      expect(snapshot.failure).toEqual({ name: 'Error', message: 'boom', metadata: { docs: '/docs/x', where: 'stone.x', nested: { keep: [1, 2] } } })
      expect(check(snapshot, bare)[0]).toMatchObject({ code: 'STONE_CHECK_BOOT_FAILED', docs: '/docs/x', where: 'stone.x' })
    })

    it('still answers when the metadata is itself the thing that refers to itself', async () => {
      const metadata: Record<string, unknown> = { docs: '/docs/y' }
      metadata.metadata = metadata

      expect((await failing(metadata)).failure?.metadata).toEqual({ docs: '/docs/y' })
    })

    it('still answers, and keeps the other entries, when one is a BigInt', async () => {
      const snapshot = await failing({ docs: '/docs/z', where: 'stone.z', size: 10n })

      expect(snapshot.failure?.metadata).toEqual({ docs: '/docs/z', where: 'stone.z' })
    })

    it('still answers, and keeps the other entries, when reading one throws', async () => {
      const metadata = { docs: '/docs/g' }
      Object.defineProperty(metadata, 'broken', { enumerable: true, get: () => { throw new Error('a getter that throws') } })

      expect((await failing(metadata)).failure?.metadata).toEqual({ docs: '/docs/g' })
    })

    it('keeps nothing of metadata that has nothing JSON can hold, and still says it had some', async () => {
      const looped: Record<string, unknown> = {}
      looped.self = looped

      expect((await failing({ looped, big: 1n, run: () => 1 })).failure?.metadata).toEqual({})
    })
  })

  describe('when what was thrown cannot be read', () => {
    const NO_TEXT = 'a thrown value with no text form'
    const thrown = async (value: unknown): Promise<CheckSnapshot> => await bootForCheck({ stoneApp: stoneApp as any, modules: () => { throw value } })
    /** An object whose property throws when it is read. */
    const withGetter = (key: string, rest: Record<string, unknown> = {}): Record<string, unknown> =>
      Object.defineProperty({ ...rest }, key, { enumerable: true, get: () => { throw new Error(`reading ${key} throws`) } })

    it.each([
      ['an object with no prototype', () => Object.create(null)],
      ['an object whose toString throws', () => ({ toString: () => { throw new Error('toString throws') } })],
      ['an object whose Symbol.toPrimitive throws', () => ({ [Symbol.toPrimitive]: () => { throw new Error('toPrimitive throws') } })],
      ['an object whose toString and valueOf give no primitive', () => ({ toString: () => ({}), valueOf: () => ({}) })]
    ])('still answers, with a message that says there is no text, for %s', async (_label, make) => {
      const snapshot = await thrown(make())

      expect(snapshot.complete).toBe(false)
      expect(snapshot.failure).toEqual({ name: 'Error', message: NO_TEXT })
      expect(check(snapshot, bare)[0]).toMatchObject({ code: 'STONE_CHECK_BOOT_FAILED', message: `The application could not be assembled: ${NO_TEXT}`, where: 'Error' })
    })

    it.each([
      ['null', null, 'null'],
      ['undefined', undefined, 'undefined'],
      ['a number', 42, '42'],
      ['a symbol', Symbol('s'), 'Symbol(s)']
    ])('still answers when what was thrown is %s, which has no properties to read', async (_label, value, message) => {
      expect((await thrown(value)).failure).toEqual({ name: 'Error', message })
    })

    it('keeps the rest of the error when the name throws when read', async () => {
      const error = withGetter('name', { message: 'boom', code: 'STONE_NO_EVENT_HANDLER', metadata: { docs: '/docs/n' } })

      expect((await thrown(error)).failure).toEqual({ name: 'Error', message: 'boom', code: 'STONE_NO_EVENT_HANDLER', metadata: { docs: '/docs/n' } })
    })

    it('keeps the rest of the error when the message throws when read, and writes what String() gives of it', async () => {
      const error = withGetter('message', { name: 'RouterError', code: 'STONE_X' })

      expect((await thrown(error)).failure).toEqual({ name: 'RouterError', message: '[object Object]', code: 'STONE_X' })
    })

    it('says there is no text when the message throws on an Error, whose own text reads it again', async () => {
      const error = Object.defineProperty(new TypeError('boom'), 'message', { get: () => { throw new Error('reading message throws') } })

      expect((await thrown(error)).failure).toEqual({ name: 'TypeError', message: NO_TEXT })
    })

    it('keeps the rest of the error when the code throws when read', async () => {
      const error = withGetter('code', { name: 'RouterError', message: 'boom', metadata: { where: '/w' } })

      expect((await thrown(error)).failure).toEqual({ name: 'RouterError', message: 'boom', metadata: { where: '/w' } })
    })

    it('keeps the rest of the error when the metadata throws when read, and has no metadata', async () => {
      const error = withGetter('metadata', { name: 'RouterError', message: 'boom', code: 'STONE_X' })

      expect((await thrown(error)).failure).toEqual({ name: 'RouterError', message: 'boom', code: 'STONE_X' })
    })

    it.each(['docs', 'where'])('keeps the other entry of the metadata when %s throws when read, and the finding falls back for the one that is missing', async (key) => {
      const other = key === 'docs' ? 'where' : 'docs'
      const metadata = withGetter(key, { [other]: other === 'docs' ? '/docs/kept' : 'stone.kept' })

      const snapshot = await thrown(Object.assign(new Error('boom'), { metadata }))
      const finding = check(snapshot, bare)[0]

      expect(snapshot.failure?.metadata).toEqual({ [other]: other === 'docs' ? '/docs/kept' : 'stone.kept' })
      expect(finding.docs).toBe(key === 'docs' ? '/docs/start/troubleshooting' : '/docs/kept')
      expect(finding.where).toBe(key === 'where' ? 'Error' : 'stone.kept')
    })

    it('still answers when every property of what was thrown throws, as a proxy can make them', async () => {
      const everything = new Proxy({}, { get: () => { throw new Error('every read throws') } })

      expect((await thrown(everything)).failure).toEqual({ name: 'Error', message: NO_TEXT })
    })
  })

  it('does not start an adapter, however the application is declared', async () => {
    const listened: string[] = []
    const snapshot = await bootForCheck({
      stoneApp: stoneApp as any,
      modules: [...declarative().passing, { stone: { lifecycleHooks: { onStart: [() => { listened.push('started') }] } } }]
    })

    expect(snapshot.complete).toBe(true)
    expect(listened).toEqual([])
  })

  it('accepts the modules as a list or as a function that loads them', async () => {
    const asList = await bootForCheck({ stoneApp: stoneApp as any, modules: declarative().passing })
    const asFunction = await bootForCheck({ stoneApp: stoneApp as any, modules: async () => declarative().passing })

    expect(asFunction.context).toEqual(asList.context)
  })

  it('leaves the list of modules it was given as it found it, so that the same application can be checked again', async () => {
    const fixture = declarative().passing
    const modules = [...fixture]

    await bootForCheck({ stoneApp: stoneApp as any, modules, configure: () => {} })

    expect(modules).toEqual(fixture)
  })

  it('lets the caller add configuration the way the generated entry does', async () => {
    const snapshot = await bootForCheck({
      stoneApp: stoneApp as any,
      modules: declarative().passing,
      configure: (blueprint) => { blueprint.set('stone.fromPlugin', true) }
    })

    expect((snapshot.context?.stone as any).fromPlugin).toBe(true)
  })
})

describe('what the rules do with the unusual', () => {
  const snapshotOf = (stone: Record<string, unknown>): CheckSnapshot => ({ complete: true, context: { platform: 'node_http', stone } as any })

  it('lists the first three places, and counts the rest, so that a finding stays readable', async () => {
    const routes = Array.from({ length: 5 }, (_, index) => [() => 'x', { path: `/r${String(index)}`, method: 'GET', validate: {} }])
    const snapshot = await boot([
      defineStoneApp({ name: 'Many' }, [routerBlueprint, nodeHttpAdapterBlueprint]),
      defineRoutes(routes as any),
      { stone: { kernel: { eventHandler: () => 'x' } } }
    ])
    const findings = check(snapshot, bare)

    expect(findings).toHaveLength(1)
    expect(findings[0].where).toBe('GET /r0, GET /r1, GET /r2 and 2 more')
  })

  it('finds a misspelt key one level down, in a namespace the framework owns', async () => {
    const snapshot = await boot([
      defineStoneApp({ name: 'Prefix' }, [routerBlueprint, nodeHttpAdapterBlueprint]),
      defineRoutes([[() => 'x', { path: '/a', method: 'GET' }]]),
      { stone: { router: { prefx: '/api' } } }
    ])

    expect(check(snapshot, bare).map(({ code, where, fix }) => ({ code, where, fix }))).toEqual([
      { code: 'STONE_CHECK_UNKNOWN_KEY', where: 'stone.router.prefx', fix: 'Rename `stone.router.prefx` to `stone.router.prefix`.' }
    ])
  })

  it('does not call a route option of the application\'s own a typo', async () => {
    const snapshot = await boot([
      defineStoneApp({ name: 'Billing' }, [routerBlueprint, nodeHttpAdapterBlueprint]),
      defineRoutes([[() => 'x', { path: '/invoices', method: 'GET', billing: { plan: 'pro' }, tenant: true } as any]])
    ])

    expect(check(snapshot, bare)).toEqual([])
  })

  it('names a definition with no path by its place alone when it has no name', async () => {
    const snapshot = await boot([
      defineStoneApp({ name: 'Anonymous' }, [routerBlueprint, nodeHttpAdapterBlueprint]),
      defineRoutes([{ children: [{ path: '/lost', method: 'GET', handler: { module: () => 'x' } }] } as any])
    ])

    expect(check(snapshot, bare)[0].where).toBe('stone.router.definitions[0]')
  })

  it('looks for a missing path in the children too, and in a list of paths', () => {
    const findings = check(snapshotOf({
      adapters: [{ platform: 'a', default: true }],
      router: {
        definitions: [
          { path: ['/a', '/b'], children: [{ path: '/ok' }, { name: 'inner' }] },
          { path: ['', undefined] },
          'not a definition',
          null
        ]
      }
    }), bare)

    expect(findings).toHaveLength(1)
    expect(findings[0].where).toBe('stone.router.definitions[0].children[1] (inner), stone.router.definitions[1]')
  })

  it('names an adapter that declares no platform, rather than skipping it', () => {
    const findings = check(snapshotOf({ adapters: [{ default: false }, { platform: 'broker' }, 'not an adapter'], adapter: {} }), bare)

    expect(findings[0].code).toBe('STONE_CHECK_NO_DEFAULT_ADAPTER')
    expect(findings[0].message).toContain('(an adapter with no platform and broker)')
  })

  it.each([
    ['a name', 'node', 'node'],
    ['a number', 7, '7'],
    ['a boolean', true, 'true'],
    ['nothing', null, 'an adapter with no platform'],
    ['an object, which has no name to give', { name: 'node' }, 'an adapter with no platform'],
    ['a list', ['node'], 'an adapter with no platform'],
    ['a function', () => 'node', 'an adapter with no platform'],
    ['a symbol', Symbol('node'), 'an adapter with no platform']
  ])('names an adapter whose platform is %s as %j', (_label, platform, named) => {
    const findings = check(snapshotOf({ adapters: [{ platform }, { platform: 'broker' }], adapter: {} }), bare)

    expect(findings[0].message).toContain(`(${named} and broker)`)
  })

  it('reads an adapters value that is not a list as no adapters', () => {
    expect(check(snapshotOf({ adapters: 'none' }), bare).map((finding) => finding.code)).toEqual(['STONE_CHECK_NO_ADAPTER'])
  })

  it('does not look inside a namespace that is not an object, or inside a list', () => {
    expect(check(snapshotOf({ adapters: [{ platform: 'a', default: true }], kernel: 'off', logger: ['level'], router: null }), bare)).toEqual([])
  })

  it('reports a boot failure with no code, and a failure whose metadata says nothing useful', () => {
    const findings = check({ complete: false, failure: { name: 'RangeError', message: 'out of range', metadata: { docs: '', where: 7 } } }, bare)

    expect(findings[0]).toMatchObject({ code: 'STONE_CHECK_BOOT_FAILED', docs: '/docs/start/troubleshooting', where: 'RangeError' })
  })

  it.each(['constructor', 'toString', 'valueOf', 'hasOwnProperty', '__proto__'])('does not take the error code %j, a member every object has, for one it knows', (code) => {
    const findings = check({ complete: true, failure: { name: 'Error', message: 'boom', code } }, bare)

    expect(findings).toEqual([{
      code: 'STONE_CHECK_BOOT_FAILED',
      severity: 'error',
      message: 'The application could not be assembled: boom',
      fix: 'Fix the error the message names, then run `stone check` again.',
      docs: '/docs/start/troubleshooting',
      where: 'Error'
    }])
  })

  it.each([
    ['STONE_ROUTER_DUPLICATE_ROUTE', 'STONE_CHECK_DUPLICATE_ROUTE'],
    ['STONE_ROUTER_NO_HANDLER', 'STONE_CHECK_ROUTE_WITHOUT_HANDLER'],
    ['STONE_NO_EVENT_HANDLER', 'STONE_CHECK_NO_EVENT_HANDLER'],
    ['STONE_LEGACY_DECORATORS', 'STONE_CHECK_LEGACY_DECORATORS']
  ])('still knows the error code %s', (code, finding) => {
    expect(check({ complete: true, failure: { name: 'Error', message: 'boom', code } }, bare)[0].code).toBe(finding)
  })

  it('names the route a handler is missing from when the router says which, and falls back when it does not', () => {
    const named = check({ complete: true, failure: { name: 'RouterError', message: 'no handler', code: 'STONE_ROUTER_NO_HANDLER', metadata: { where: '/orphan' } } }, bare)
    const unnamed = check({ complete: true, failure: { name: 'RouterError', message: 'no handler', code: 'STONE_ROUTER_NO_HANDLER' } }, bare)

    expect(named[0]).toMatchObject({ code: 'STONE_CHECK_ROUTE_WITHOUT_HANDLER', where: '/orphan', fix: 'Give the route /orphan a handler (a controller action or a function), or a `redirect` target.' })
    expect(unnamed[0].fix).toBe('Give the route that has none a handler (a controller action or a function), or a `redirect` target.')
  })

  it('does not claim more than it knows when there is no configuration at all', () => {
    expect(check({ complete: false }, bare)).toEqual([])
    expect(check({ complete: true }, bare)).toEqual([])
  })
})

describe('what the rules find in the project', () => {
  const decorated = '@StoneApp({ name: "x" })\nexport class Application {}\n'
  const decorators = { 'app/Application.ts': decorated }
  const flagged = { 'tsconfig.json': { compilerOptions: { experimentalDecorators: true } } }
  const manifest = (scripts: Record<string, string>, extra: Record<string, unknown> = {}): Record<string, Record<string, unknown>> => ({
    'package.json': { scripts, ...extra }
  })
  const findingsFor = async (files: Record<string, string | Record<string, unknown>>): Promise<Finding[]> =>
    check(await boot(declarative().passing), readProject(makeProject(files)))

  it('finds nothing wrong in a project that follows the convention', async () => {
    const findings = await findingsFor({ ...decorators, ...flagged, ...manifest({ test: 'stone test' }) })

    expect(findings).toEqual([])
  })

  it('finds decorators with no experimentalDecorators in tsconfig, and names the file and the flag', async () => {
    const findings = await findingsFor({ ...decorators, 'tsconfig.json': { compilerOptions: { strict: true } }, ...manifest({ test: 'stone test' }) })

    expect(findings).toEqual([{
      code: 'STONE_CHECK_TSCONFIG_DECORATORS',
      severity: 'error',
      message: expect.stringContaining('app/Application.ts uses decorators, but tsconfig.json does not set `experimentalDecorators: true`'),
      fix: expect.stringContaining('Set `"experimentalDecorators": true` in `compilerOptions`'),
      docs: '/docs/start/troubleshooting',
      where: 'tsconfig.json compilerOptions.experimentalDecorators'
    }])
  })

  it('does not find it when the flag is set by a tsconfig that this one extends', async () => {
    const findings = await findingsFor({
      ...decorators,
      'base.json': flagged['tsconfig.json'],
      'tsconfig.json': { extends: './base.json' },
      ...manifest({ test: 'stone test' })
    })

    expect(findings).toEqual([])
  })

  it('does not guess when the flag may come from a base it cannot read', async () => {
    const findings = await findingsFor({ ...decorators, 'tsconfig.json': { extends: '@tsconfig/node20/tsconfig.json' }, ...manifest({ test: 'stone test' }) })

    expect(findings).toEqual([])
  })

  it('does not find it in a project that uses no decorators, or has no tsconfig', async () => {
    expect(await findingsFor({ 'app/a.ts': 'export const a = 1\n', 'tsconfig.json': {}, ...manifest({ test: 'stone test' }) })).toEqual([])
    expect(await findingsFor({ ...decorators, ...manifest({ test: 'stone test' }) })).toEqual([])
  })

  it('finds Vitest run directly on decorated code, and says to run the tests with stone test', async () => {
    const findings = await findingsFor({ ...decorators, ...flagged, ...manifest({ test: 'vitest run' }) })

    expect(findings).toEqual([{
      code: 'STONE_CHECK_TEST_RUNNER_DECORATORS',
      severity: 'error',
      message: expect.stringContaining('runs Vitest directly'),
      fix: 'Run the tests with `stone test`, or add `esbuild: decoratorSemantics` from `@stone-js/testing/vitest` to your Vitest config.',
      docs: '/docs/start/troubleshooting',
      where: 'package.json scripts.test'
    }])
  })

  it('does not find it when the Vitest config deals with decorators, or the tests run through stone test', async () => {
    const config = { 'vitest.config.ts': "import { decoratorSemantics } from '@stone-js/testing/vitest'\nexport default { esbuild: decoratorSemantics }\n" }

    expect(await findingsFor({ ...decorators, ...flagged, ...config, ...manifest({ test: 'vitest run' }) })).toEqual([])
    expect(await findingsFor({ ...decorators, ...flagged, ...manifest({ test: 'stone test --coverage' }) })).toEqual([])
  })

  it('still finds it when the Vitest config exists and does not deal with decorators', async () => {
    const findings = await findingsFor({ ...decorators, ...flagged, 'vitest.config.ts': 'export default {}\n', ...manifest({ test: 'vitest' }) })

    expect(codes(findings)).toEqual(['STONE_CHECK_TEST_RUNNER_DECORATORS'])
  })

  it('finds reflect-metadata in the dependencies, and says what to remove', async () => {
    const findings = await findingsFor({ ...decorators, ...flagged, ...manifest({ test: 'stone test' }, { dependencies: { 'reflect-metadata': '^0.2.0' } }) })

    expect(findings).toEqual([{
      code: 'STONE_CHECK_REFLECT_METADATA',
      severity: 'warning',
      message: expect.stringContaining('Stone.js never reads'),
      fix: expect.stringContaining('Remove `reflect-metadata` from your dependencies'),
      docs: '/docs/start/troubleshooting',
      where: 'package.json (reflect-metadata)'
    }])
  })

  it('finds an import of reflect-metadata even when it is not declared, and names the files', async () => {
    const findings = await findingsFor({
      ...decorators,
      ...flagged,
      'app/main.ts': "import 'reflect-metadata'\n",
      'app/other.ts': "import 'reflect-metadata'\n",
      ...manifest({ test: 'stone test' })
    })

    expect(findings).toHaveLength(1)
    expect(findings[0]).toMatchObject({ code: 'STONE_CHECK_REFLECT_METADATA', where: 'app/main.ts, app/other.ts' })
  })

  it('finds a project with no test script, a blank one, and the placeholder npm writes', async () => {
    for (const scripts of [{}, { test: '  ' }, { test: 'echo "Error: no test specified" && exit 1' }] as Array<Record<string, string>>) {
      const findings = await findingsFor({ ...manifest(scripts) })

      expect(findings).toEqual([{
        code: 'STONE_CHECK_NO_TEST_SCRIPT',
        severity: 'warning',
        message: expect.stringContaining('no `test` script'),
        fix: expect.stringContaining('Add `"test": "stone test"`'),
        docs: '/docs/extensions/testing',
        where: 'package.json scripts.test'
      }])
    }
  })

  it('says nothing about tests in a directory that has no package.json at all', async () => {
    expect(await findingsFor({})).toEqual([])
  })

  it('lists the findings errors first, then warnings, then infos, each group by code and place', async () => {
    const snapshot = await boot(declarative().misspeltKeys)
    const findings = check(snapshot, readProject(makeProject({
      ...decorators,
      'tsconfig.json': {},
      ...manifest({}, { dependencies: { 'reflect-metadata': '1' } })
    })))

    expect(findings.map(({ severity, code }) => `${severity} ${code}`)).toEqual([
      'error STONE_CHECK_TSCONFIG_DECORATORS',
      'warning STONE_CHECK_NO_TEST_SCRIPT',
      'warning STONE_CHECK_REFLECT_METADATA',
      'warning STONE_CHECK_UNKNOWN_KEY',
      'warning STONE_CHECK_UNKNOWN_KEY'
    ])
    expect(findings.slice(-2).map((finding) => finding.where)).toEqual(['stone.kernal', 'stone.loger'])
  })

  it('gives every finding the five fields a program matches on', async () => {
    const snapshot: CheckSnapshot = await boot(declarative().noAdapter)

    for (const finding of check(snapshot, readProject(makeProject({ ...manifest({}) })))) {
      expect(Object.keys(finding).sort()).toEqual(['code', 'docs', 'fix', 'message', 'severity', 'where'])
      expect(finding.code).toMatch(/^STONE_CHECK_[A-Z_]+$/)
      expect(finding.docs).toMatch(/^\/docs\//)
      expect(finding.fix).not.toMatch(/\n/)
      expect(`${finding.message}${finding.fix}`).not.toMatch(/[\u2013\u2014]/)
    }
  })
})

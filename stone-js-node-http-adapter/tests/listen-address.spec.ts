// @vitest-environment node
import net from 'node:net'
import tls from 'node:tls'
import { join } from 'node:path'
import { Config, cloneValue } from '@stone-js/config'
import { execFileSync } from 'node:child_process'
import { networkInterfaces, tmpdir } from 'node:os'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { NodeHttp } from '../src/decorators/NodeHttp'
import { NodeHttpAdapter } from '../src/NodeHttpAdapter'
import { nodeHttpAdapterBlueprint } from '../src/options/NodeHttpAdapterBlueprint'
import { BlueprintBuilder, MetadataSymbol, StoneApp, addBlueprint, defineStoneApp, getBlueprint } from '@stone-js/core'

/**
 * These tests open real sockets. The address an application declares is only worth anything if the
 * server answers there, and a mocked `listen` cannot say whether it does.
 *
 * Port 0 is used throughout so a suite never collides with whatever else runs on the machine: the
 * operating system picks a free port, and the adapter has to report which one it picked.
 */

const hasIpv6Loopback = Object.values(networkInterfaces()).some((interfaces) =>
  (interfaces ?? []).some((net) => net.family === 'IPv6' && net.address === '::1')
)

/** The process-wide listeners a run installs, which a test has to take back out. */
const EVENTS = ['SIGINT', 'SIGTERM', 'uncaughtException', 'unhandledRejection'] as const

/**
 * Applies class decorators the way the language does: bottom-up, every one of them given the same
 * `metadata` object, which the class carries once it is defined. This is what a transpiler emits for
 * `@A() @B() class X {}`, written out so a plain test runner does not need a decorator transform.
 */
function decorate (Class: any, ...decorators: Function[]): void {
  const metadata: Record<PropertyKey, unknown> = {}
  for (const decorator of [...decorators].reverse()) {
    decorator(Class, { kind: 'class', name: Class.name, metadata })
  }
  Class[MetadataSymbol] = metadata
}

/**
 * Another adapter stacked on the application, as `@Browser()` does for a website: it declares itself
 * with its own `url`-less configuration and is not the default. It stands in for the browser adapter
 * so this package does not depend on a sibling it has no other use for.
 */
const stackedAdapter = (Class: any, context: any): void => {
  addBlueprint(Class, context, {
    stone: { adapters: [{ platform: 'browser', alias: 'browser', default: false, current: false, middleware: [] }] }
  })
}

/** A logger that keeps what the adapter says, banner and warnings included. */
function recordingLogger (): { lines: string[], warnings: string[], resolver: () => any } {
  const lines: string[] = []
  const warnings: string[] = []
  const logger = {
    info: (line: string) => lines.push(line),
    warn: (line: string) => warnings.push(line),
    error: vi.fn(),
    debug: vi.fn()
  }
  return { lines, warnings, resolver: () => logger }
}

/**
 * What the entry a build generates does to the blueprint once it is prepared: it asks for the
 * announcement unless the application already said something. `stone build --ssg` depends on it to
 * learn where to crawl.
 */
const generatedEntry = (blueprint: any): void => { blueprint.setIf('stone.adapter.printUrls', true) }

/** A self-signed certificate for `localhost`, made by the `openssl` that CI and developer machines have. */
function selfSigned (): { key: string, cert: string, pfx: Buffer | undefined, dispose: () => void } | undefined {
  const dir = mkdtempSync(join(tmpdir(), 'stone-tls-'))
  try {
    execFileSync('openssl', [
      'req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-days', '1',
      '-subj', '/CN=localhost', '-keyout', join(dir, 'key.pem'), '-out', join(dir, 'cert.pem')
    ], { stdio: 'ignore' })
    let pfx: Buffer | undefined
    try {
      execFileSync('openssl', [
        'pkcs12', '-export', '-inkey', join(dir, 'key.pem'), '-in', join(dir, 'cert.pem'), '-out', join(dir, 'bundle.pfx'), '-passout', 'pass:stone'
      ], { stdio: 'ignore' })
      pfx = readFileSync(join(dir, 'bundle.pfx'))
    } catch {}
    return {
      key: readFileSync(join(dir, 'key.pem'), 'utf-8'),
      cert: readFileSync(join(dir, 'cert.pem'), 'utf-8'),
      pfx,
      dispose: () => rmSync(dir, { recursive: true, force: true })
    }
  } catch {
    rmSync(dir, { recursive: true, force: true })
    return undefined
  }
}

const credentials = selfSigned()

afterAll(() => credentials?.dispose())

describe('the address the server really listens on', () => {
  const listeners = new Map<string, Function[]>()
  let server: any

  beforeEach(() => {
    for (const event of EVENTS) { listeners.set(event, process.listeners(event as any)) }
  })

  afterEach(async () => {
    if (server?.listening === true) { await new Promise((resolve) => server.close(resolve)) }
    server = undefined
    for (const event of EVENTS) {
      for (const listener of process.listeners(event as any)) {
        if (!(listeners.get(event) ?? []).includes(listener)) { process.removeListener(event, listener as any) }
      }
    }
  })

  /** What an application gets: the blueprint its decorators build, then the adapter that reads it. */
  async function start (
    url: string | undefined,
    stacked = false,
    extra: Record<string, unknown> = {},
    afterBuild?: (blueprint: any) => void
  ): Promise<{ lines: string[], warnings: string[], blueprint: any }> {
    class Application { handle (): string { return 'ok' } }
    // An option given as `undefined` is an option the application did not declare.
    const options = Object.fromEntries(Object.entries({ default: true, url, printUrls: true, ...extra }).filter(([, value]) => value !== undefined))
    decorate(
      Application,
      ...(stacked ? [stackedAdapter] : []),
      NodeHttp(options as any),
      StoneApp({ name: 'Application' })
    )

    const blueprint = Config.create() as any
    blueprint.set(getBlueprint(Application, { stone: {} }))
    await BlueprintBuilder.create(blueprint).build([Application])

    afterBuild?.(blueprint)

    const { lines, warnings, resolver } = recordingLogger()
    blueprint.set('stone.logger.resolver', resolver)

    server = await NodeHttpAdapter.create(blueprint).run()
    return { lines, warnings, blueprint }
  }

  it('binds the address the application declared, and not the default', async () => {
    // `@NodeHttp({ default: true, url: 'http://127.0.0.1:...' })`: the default is `localhost`, which
    // resolves to `::1` first on a good many machines, so a server that listened on the default would
    // not answer an IPv4 client that was told 127.0.0.1.
    await start('http://127.0.0.1:0')

    expect(server.address()).toMatchObject({ address: '127.0.0.1', family: 'IPv4' })
  })

  it('keeps the declared address when another adapter is stacked on the application', async () => {
    // The website's case: `@Browser() @NodeHttp({ default: true, url }) @StoneApp()`. Two adapters, and
    // the one the application marked as the default is the one whose `url` has to become
    // `stone.adapter.url`, which is where the adapter reads it.
    const { blueprint } = await start('http://127.0.0.1:0', true)

    expect(blueprint.get('stone.adapters')).toHaveLength(2)
    expect(blueprint.get('stone.adapter.platform')).toBe('node_http')
    expect(blueprint.get('stone.adapter.url')).toBe('http://127.0.0.1:0')
    expect(server.address()).toMatchObject({ address: '127.0.0.1' })
  })

  it('announces the port it was given when the operating system chose it', async () => {
    // A declared port of 0 means "any free port", which is how a build or a test avoids collisions.
    // The announcement is also what a build reads to know where to crawl, so printing `:0` is not a
    // cosmetic slip: it is an address nobody can connect to.
    const { lines } = await start('http://127.0.0.1:0')
    const { port } = server.address()

    expect(port).toBeGreaterThan(0)
    expect(lines.join('\n')).toContain(`http://127.0.0.1:${port}/`)
    expect(lines.join('\n')).not.toContain('127.0.0.1:0/')
  })

  it.skipIf(!hasIpv6Loopback)('binds an IPv6 literal, brackets and all', async () => {
    // A URL writes an IPv6 address in brackets, and `server.listen` wants it without. The brackets
    // went through, `getaddrinfo` was asked to resolve a host called `[::1]`, and the application
    // died at start with ENOTFOUND for an address it had written correctly.
    const { lines } = await start('http://[::1]:0')
    const { port } = server.address()

    expect(server.address()).toMatchObject({ address: '::1', family: 'IPv6' })
    expect(lines.join('\n')).toContain(`http://[::1]:${port}/`)
  })

  it('announces an address that answers when it is bound to every IPv4 interface', async () => {
    // `0.0.0.0` answers IPv4 only, and `localhost` is `::1` first on a good many machines. The line
    // said `localhost`, so a person, or a build crawling the server, followed it to an address that
    // refused them while the server was running. What answers is `127.0.0.1`, and that is what it says.
    const { lines } = await start('http://0.0.0.0:0')
    const { port } = server.address()
    const announced = /Local:\s+(\S+)/.exec(lines.join('\n'))?.[1] as string

    expect(announced).toBe(`http://127.0.0.1:${port}/`)
    await expect(new Promise<void>((resolve, reject) => {
      // No second chance on the other address family, as on a machine that is IPv6 first.
      const socket = net.connect({ host: new URL(announced).hostname, port, autoSelectFamily: false }, () => { socket.destroy(); resolve() })
      socket.on('error', reject)
    })).resolves.toBeUndefined()
  })

  it('announces the scheme the server speaks, not the one the URL was written with', async () => {
    // The announcement is what a build reads to know where to crawl. A URL written `https:` with
    // `isSsl` unset is a plain HTTP server, and `http:` with `isSsl` set is a TLS one: following the
    // declared scheme sends the client to a server that cannot understand it.
    const plain = await start('https://127.0.0.1:0')
    expect(/Local:\s+(\S+)/.exec(plain.lines.join('\n'))?.[1]).toBe(`http://127.0.0.1:${server.address().port}/`)
    await new Promise((resolve) => server.close(resolve))

    const secure = await start('http://127.0.0.1:0', false, { isSsl: true })
    expect(/Local:\s+(\S+)/.exec(secure.lines.join('\n'))?.[1]).toBe(`https://127.0.0.1:${server.address().port}/`)
  })

  it.skipIf(!hasIpv6Loopback)('treats the IPv6 wildcard as every interface', async () => {
    const { lines } = await start('http://[::]:0')
    const { port } = server.address()

    expect(server.address()).toMatchObject({ address: '::' })
    // Every interface: the line a person can follow is the local one, not `[::]`.
    expect(lines.join('\n')).toContain(`http://localhost:${port}/`)
    expect(lines.join('\n')).not.toContain('[::]')
  })
  describe('printUrls', () => {
    it('says nothing when the application declared printUrls: false', async () => {
      // The build generates an entry that asks for the announcement (the SSG crawl reads it), but only
      // when nobody said anything: an application that declared `printUrls: false` said "silent".
      const { lines } = await start('http://127.0.0.1:0', false, { printUrls: false }, generatedEntry)

      expect(lines).toEqual([])
    })

    it('says where it listens when the application declared nothing and a build asked', async () => {
      const { lines } = await start('http://127.0.0.1:0', false, { printUrls: undefined }, generatedEntry)

      expect(lines.join('\n')).toContain(`http://127.0.0.1:${server.address().port}/`)
    })

    it('says nothing when nobody asked', async () => {
      const { lines } = await start('http://127.0.0.1:0', false, { printUrls: undefined })

      expect(lines).toEqual([])
    })

    it('says where it listens when a tool asked for it, whatever the application declared', async () => {
      // `stone build --ssg` has to learn the address of an application that is silent on purpose.
      // The request travels in the environment of the process the tool started, so it is the tool's
      // run that is loud and the application's own declaration stays what it was everywhere else.
      // The line goes to the standard output itself: the log level of an application is its own
      // business (the default hides everything but errors), and a tool cannot be made to depend on it.
      const written: string[] = []
      const write = vi.spyOn(process.stdout, 'write').mockImplementation((chunk: any) => { written.push(String(chunk)); return true })
      vi.stubEnv('STONE_PRINT_URLS', 'true')
      try {
        const { lines } = await start('http://127.0.0.1:0', false, { printUrls: false }, generatedEntry)

        expect(written.join('')).toContain(`Local:    http://127.0.0.1:${server.address().port}/`)
        expect(lines).toEqual([])
      } finally {
        write.mockRestore()
        vi.unstubAllEnvs()
      }
    })

    it('says it once when the application asked for the announcement as well as the tool', async () => {
      const written: string[] = []
      const write = vi.spyOn(process.stdout, 'write').mockImplementation((chunk: any) => { written.push(String(chunk)); return true })
      vi.stubEnv('STONE_PRINT_URLS', '1')
      try {
        const { lines } = await start('http://127.0.0.1:0', false, { printUrls: true })

        expect(written.join('').match(/Local:/g)).toHaveLength(1)
        expect(lines).toEqual([])
      } finally {
        write.mockRestore()
        vi.unstubAllEnvs()
      }
    })

    it('does not take any other value of the variable for a request', async () => {
      vi.stubEnv('STONE_PRINT_URLS', 'false')
      try {
        const { lines } = await start('http://127.0.0.1:0', false, { printUrls: false })

        expect(lines).toEqual([])
      } finally {
        vi.unstubAllEnvs()
      }
    })
  })

  describe('the scheme of the declared URL and the protocol the server speaks', () => {
    const tlsOptions = (): Record<string, unknown> => ({ server: { key: credentials?.key, cert: credentials?.cert } })

    /**
     * Whether the server completes a TLS handshake, which a plain HTTP server cannot do. The client trusts the very
     * certificate the server was given and asks for the name it is made for, so the whole chain is verified: nothing
     * about certificate validation is switched off to answer the question.
     */
    async function speaksTls (port: number): Promise<boolean> {
      return await new Promise((resolve) => {
        const socket = tls.connect({ host: '127.0.0.1', servername: 'localhost', port, ca: credentials?.cert }, () => { socket.destroy(); resolve(true) })
        socket.on('error', () => { socket.destroy(); resolve(false) })
      })
    }

    it.skipIf(credentials === undefined)('serves TLS when the URL says https and the certificate is there', async () => {
      // `url: 'https://...'` with a key and a certificate in `server` and no `isSsl`: the intent is not
      // in doubt, and the server used to answer plain HTTP anyway, with the certificate ignored. A
      // client following the URL got a protocol error from a server that looked perfectly healthy.
      const { lines, warnings } = await start('https://127.0.0.1:0', false, tlsOptions())
      const { port } = server.address()

      expect(await speaksTls(port)).toBe(true)
      expect(/Local:\s+(\S+)/.exec(lines.join('\n'))?.[1]).toBe(`https://127.0.0.1:${port}/`)
      expect(warnings).toEqual([])
    })

    it.skipIf(credentials?.pfx === undefined)('serves TLS when the URL says https and a PFX bundle is there', async () => {
      // The other way of handing TLS material over.
      const { warnings } = await start('https://127.0.0.1:0', false, { server: { pfx: credentials?.pfx, passphrase: 'stone' } })

      expect(await speaksTls(server.address().port)).toBe(true)
      expect(warnings).toEqual([])
    })

    it.skipIf(credentials === undefined)('serves what isSsl says, whatever the scheme of the URL', async () => {
      await start('http://127.0.0.1:0', false, { isSsl: true, ...tlsOptions() })

      expect(await speaksTls(server.address().port)).toBe(true)
    })

    it('serves plain HTTP, and says so once, when the URL says https and there is no certificate', async () => {
      // Not an error: the public address may well be written behind a proxy that terminates TLS, and
      // that application works today. But a person who wrote `https` and got HTTP deserves to be told,
      // at start, what to write to get what they asked for.
      const { lines, warnings } = await start('https://127.0.0.1:0')
      const { port } = server.address()

      expect(await speaksTls(port)).toBe(false)
      expect(/Local:\s+(\S+)/.exec(lines.join('\n'))?.[1]).toBe(`http://127.0.0.1:${port}/`)
      expect(warnings).toHaveLength(1)
      expect(warnings[0]).toContain('https://127.0.0.1:0')
      expect(warnings[0]).toContain('plain HTTP')
      expect(warnings[0]).toContain('isSsl: true')
      expect(warnings[0]).toContain('key')
      expect(warnings[0]).toContain('cert')
    })

    it.skipIf(credentials === undefined)('serves plain HTTP, and says so, when isSsl is false whatever the certificate', async () => {
      // `isSsl: false` is an instruction, and it wins over what the URL and the options suggest. It
      // contradicts the scheme of the URL, so it is the one case that is worth a different sentence.
      const { warnings } = await start('https://127.0.0.1:0', false, { isSsl: false, ...tlsOptions() })

      expect(await speaksTls(server.address().port)).toBe(false)
      expect(warnings).toHaveLength(1)
      expect(warnings[0]).toContain('isSsl')
      expect(warnings[0]).toContain('false')
    })

    it('stays silent when the URL says http and the server speaks it', async () => {
      const { warnings } = await start('http://127.0.0.1:0')

      expect(warnings).toEqual([])
    })

    it.skipIf(credentials === undefined)('stays silent when the URL says https and the server speaks it, isSsl or not', async () => {
      const { warnings } = await start('https://127.0.0.1:0', false, { isSsl: true, ...tlsOptions() })

      expect(warnings).toEqual([])
    })
  })
  describe('a declared URL that happens to be the default', () => {
    // What the application said and what the platform says are told apart by whether the application
    // said anything, not by what the words are. `url: 'http://localhost:8080'` is a sentence, and
    // today it is the one sentence the environment is allowed to overrule.
    const DEFAULT = 'http://localhost:8080'

    afterEach(() => { vi.unstubAllEnvs() })

    /**
     * The address the adapter would bind, without binding it: 8080 is not ours to take in a test.
     * Both ways an application is written: a decorator, or the blueprint object and the configuration
     * hook that README shows.
     */
    async function addressFor (url: string | undefined, how: 'decorator' | 'imperative'): Promise<URL> {
      const blueprint = Config.create() as any

      if (how === 'decorator') {
        class Application { handle (): string { return 'ok' } }
        decorate(Application, NodeHttp({ default: true, ...(url === undefined ? {} : { url }) } as any), StoneApp({ name: 'Application' }))
        blueprint.set(getBlueprint(Application, { stone: {} }))
        await BlueprintBuilder.create(blueprint).build([Application])
      } else {
        // A copy: the blueprint object is shared by the whole process, and what a test sets must not leak.
        const app = defineStoneApp(() => 'ok', {}, [cloneValue(nodeHttpAdapterBlueprint) as any])
        blueprint.set(app)
        await BlueprintBuilder.create(blueprint).build([app])
        // What `defineConfig({ afterConfigure })` runs once the blueprint is prepared.
        if (url !== undefined) { blueprint.set('stone.adapter.url', url) }
      }

      return (NodeHttpAdapter.create(blueprint) as any).url
    }

    it.each(['decorator', 'imperative'] as const)('wins over PORT and HOST (%s)', async (how) => {
      vi.stubEnv('PORT', '3000')
      vi.stubEnv('HOST', '10.1.2.3')

      const url = await addressFor(DEFAULT, how)

      expect(url.hostname).toBe('localhost')
      expect(url.port).toBe('8080')
    })

    it.each(['decorator', 'imperative'] as const)('leaves PORT and HOST to apply when nothing is declared (%s)', async (how) => {
      vi.stubEnv('PORT', '3000')

      const url = await addressFor(undefined, how)

      expect(url.port).toBe('3000')
      expect(url.hostname).toBe('0.0.0.0')
    })

    it.each(['decorator', 'imperative'] as const)('is still localhost:8080 when nothing is declared and nothing is set (%s)', async (how) => {
      const url = await addressFor(undefined, how)

      expect(url.href).toBe('http://localhost:8080/')
    })

    it('takes a URL written as undefined for no declaration, so an optional variable can be written inline', async () => {
      // `url: process.env.PUBLIC_URL` is `undefined` where the variable is not set, which is exactly
      // "nothing declared": the platform's PORT still applies there.
      vi.stubEnv('PORT', '3000')
      class Application { handle (): string { return 'ok' } }
      decorate(Application, NodeHttp({ default: true, url: undefined } as any), StoneApp({ name: 'Application' }))
      const blueprint = Config.create() as any
      blueprint.set(getBlueprint(Application, { stone: {} }))
      await BlueprintBuilder.create(blueprint).build([Application])

      const url = (NodeHttpAdapter.create(blueprint) as any).url

      expect(url.port).toBe('3000')
      expect(url.hostname).toBe('0.0.0.0')
    })

    it('really binds the interface the platform assigned when nothing is declared', async () => {
      vi.stubEnv('PORT', '0')

      await start(undefined)

      expect(server.address()).toMatchObject({ address: '0.0.0.0', family: 'IPv4' })
    })

    it('really binds the address that was declared, PORT or not', async () => {
      vi.stubEnv('PORT', '9')

      await start('http://127.0.0.1:0')

      expect(server.address()).toMatchObject({ address: '127.0.0.1' })
      expect(server.address().port).not.toBe(9)
    })
  })
})
